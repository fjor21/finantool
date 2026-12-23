import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import Stripe from 'stripe';
import { createApp } from '../../server.ts';
import {
  ANDROID_FIREBASE_TARGET,
  FirebaseTargetMismatchError,
  resolveFirebaseTargetConfig,
  resolveServerEntitlementsFromUserData,
  WEB_FIREBASE_TARGET,
  type ServerStripeUserProfileFields,
} from './firebaseAdmin.ts';
import {
  buildStripeReturnUrls,
  formatSafeStripeErrorForLog,
  getStripeCustomerFieldForMode,
  getStripeServerConfig,
  getStripeWebhookConfig,
  isLiveStripeKey,
  isStripeExplicitlyDisabled,
  readModeStripeCustomerId,
  resolveCatalogItem,
  resolveSafeAppOrigin,
  StripeConfigError,
  type StripeMode,
  type StripeServerConfig,
} from './stripeClient.ts';
import { resolveAuthoritativeAssistantEntitlements } from './ai/assistantPlan.ts';
import type {
  StripeCheckoutApiClient,
  StripeUserStore,
} from './stripeRoutes.ts';
import type {
  PurchaseRecordWrite,
  StripeWebhookStore,
  WebhookTransactionContext,
} from './stripeWebhook.ts';
import {
  BillingApiError,
  fetchAccountEntitlements,
  fetchCheckoutSessionStatus,
  openStripePortal,
  startStripeCheckout,
} from '../lib/billingApi.ts';
import type { User } from 'firebase/auth';

interface InMemoryUserRecord extends ServerStripeUserProfileFields {
  uid: string;
}

class InMemoryBillingStore implements StripeUserStore, StripeWebhookStore {
  users = new Map<string, InMemoryUserRecord>();
  purchases = new Map<string, Map<string, PurchaseRecordWrite>>();
  processedEvents = new Map<
    string,
    { eventId: string; type: string; created: number; ignoredOutOfOrder: boolean }
  >();

  seedUser(uid: string, initial: Partial<InMemoryUserRecord> = {}) {
    this.users.set(uid, {
      uid,
      plan: 'free',
      subscriptionStatus: 'none',
      hasPurchasedKit: false,
      ...initial,
    });
  }

  async getUserProfile(uid: string): Promise<ServerStripeUserProfileFields | null> {
    return this.users.get(uid) ?? null;
  }

  async saveStripeCustomerIdIfMissing(
    uid: string,
    stripeCustomerId: string,
    email: string | null,
    mode: StripeMode
  ): Promise<string> {
    const existing = this.users.get(uid);
    const existingModeId = readModeStripeCustomerId(existing, mode);
    if (existingModeId) {
      return existingModeId;
    }
    const modeField = getStripeCustomerFieldForMode(mode);
    this.users.set(uid, {
      plan: 'free',
      subscriptionStatus: 'none',
      hasPurchasedKit: false,
      ...(existing ?? {}),
      uid,
      email: existing?.email ?? email ?? '',
      [modeField]: stripeCustomerId,
    });
    return stripeCustomerId;
  }

  async replaceStripeCustomerId(
    uid: string,
    stripeCustomerId: string,
    email: string | null,
    mode: StripeMode
  ): Promise<string> {
    const existing = this.users.get(uid);
    const modeField = getStripeCustomerFieldForMode(mode);
    this.users.set(uid, {
      plan: 'free',
      subscriptionStatus: 'none',
      hasPurchasedKit: false,
      ...(existing ?? {}),
      uid,
      email: existing?.email ?? email ?? '',
      [modeField]: stripeCustomerId,
    });
    return stripeCustomerId;
  }

  async runTransaction<T>(
    fn: (ctx: WebhookTransactionContext) => Promise<T>
  ): Promise<T> {
    const ctx: WebhookTransactionContext = {
      hasProcessedEvent: async (eventId: string) =>
        this.processedEvents.has(eventId),

      findUserByUid: async (uid: string) => {
        const user = this.users.get(uid);
        if (!user) return null;
        return { uid, data: { ...user } };
      },

      findUserByStripeCustomerId: async (customerId: string, mode: StripeMode) => {
        const oppositeMode: StripeMode = mode === 'live' ? 'test' : 'live';
        for (const [uid, user] of this.users.entries()) {
          if (readModeStripeCustomerId(user, mode) === customerId) {
            return { uid, data: { ...user } };
          }
        }
        for (const [uid, user] of this.users.entries()) {
          if (user.stripeCustomerId === customerId) {
            const oppositeId = readModeStripeCustomerId(user, oppositeMode);
            const existingModeId = readModeStripeCustomerId(user, mode);
            if (oppositeId === customerId) continue;
            if (existingModeId && existingModeId !== customerId) continue;
            return { uid, data: { ...user } };
          }
        }
        return null;
      },

      findKitPurchaseByPaymentIntent: async (
        uid: string,
        paymentIntentId: string
      ) => {
        const userPurchases = this.purchases.get(uid);
        if (!userPurchases) return null;
        for (const p of userPurchases.values()) {
          if (p.paymentIntentId === paymentIntentId && p.type === 'kit') {
            return { id: p.id, type: p.type };
          }
        }
        return null;
      },

      updateUserProfile: async (uid, patch) => {
        const existing = this.users.get(uid) ?? {
          uid,
          plan: 'free' as const,
          subscriptionStatus: 'none' as const,
          hasPurchasedKit: false,
        };
        this.users.set(uid, { ...existing, ...patch, uid });
      },

      upsertPurchase: async (uid, record) => {
        let userPurchases = this.purchases.get(uid);
        if (!userPurchases) {
          userPurchases = new Map();
          this.purchases.set(uid, userPurchases);
        }
        const prev = userPurchases.get(record.id);
        userPurchases.set(record.id, { ...(prev ?? {}), ...record });
      },

      markEventProcessed: async (meta) => {
        this.processedEvents.set(meta.eventId, {
          eventId: meta.eventId,
          type: meta.type,
          created: meta.created,
          ignoredOutOfOrder: Boolean(meta.ignoredOutOfOrder),
        });
      },
    };

    return fn(ctx);
  }
}

async function jsonRequest(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: {
    headers?: Record<string, string>;
    body?: unknown;
    rawBody?: string;
  } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  let payload: string | undefined;

  if (options.rawBody !== undefined) {
    payload = options.rawBody;
  } else if (options.body !== undefined) {
    payload = JSON.stringify(options.body);
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: payload,
  });

  const text = await res.text();
  return {
    status: res.status,
    body: JSON.parse(text) as Record<string, unknown>,
  };
}

async function run() {
  // 1. Secret & config protection checks
  assert.equal(isLiveStripeKey('sk_live_51abc'), true);
  assert.equal(isLiveStripeKey('rk_live_51abc'), true);
  assert.equal(isLiveStripeKey('sk_test_51abc'), false);

  assert.throws(
    () =>
      getStripeServerConfig({
        STRIPE_ENABLED: 'true',
        STRIPE_SECRET_KEY: 'sk_live_secret_should_fail',
        APP_URL: 'https://finantool.example.com',
      }),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'STRIPE_LIVE_KEY_REJECTED'
  );

  assert.throws(
    () =>
      getStripeWebhookConfig({
        STRIPE_ENABLED: 'true',
        STRIPE_SECRET_KEY: 'sk_live_secret_should_fail',
        STRIPE_WEBHOOK_SECRET: 'whsec_test_123',
      }),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'STRIPE_LIVE_KEY_REJECTED'
  );

  assert.throws(
    () =>
      getStripeServerConfig({
        STRIPE_ENABLED: 'false',
        STRIPE_SECRET_KEY: 'sk_test_123',
        APP_URL: 'https://finantool.example.com',
      }),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'STRIPE_DISABLED'
  );

  assert.throws(
    () => resolveSafeAppOrigin('http://remote-insecure.example.com'),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'APP_URL_INSECURE'
  );
  assert.throws(
    () => resolveSafeAppOrigin('https://user:pass@finantool.example.com'),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'APP_URL_INVALID'
  );
  assert.equal(
    resolveSafeAppOrigin('https://finantool.example.com/some/path?x=1'),
    'https://finantool.example.com'
  );
  assert.equal(
    resolveSafeAppOrigin('http://127.0.0.1:3000'),
    'http://127.0.0.1:3000'
  );

  const testConfig: StripeServerConfig = getStripeServerConfig({
    STRIPE_ENABLED: 'true',
    STRIPE_SECRET_KEY: 'sk_test_finantool_mock_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_finantool_mock_secret',
    STRIPE_PRICE_ID_PREMIUM: 'price_test_premium_799',
    STRIPE_PRICE_ID_KIT: 'price_test_kit_2900',
    APP_URL: 'https://finantool.example.com',
  });
  assert.equal(
    resolveCatalogItem('premium', testConfig).priceId,
    'price_test_premium_799'
  );
  assert.equal(resolveCatalogItem('premium', testConfig).mode, 'subscription');
  assert.equal(resolveCatalogItem('kit', testConfig).priceId, 'price_test_kit_2900');
  assert.equal(resolveCatalogItem('kit', testConfig).mode, 'payment');

  const returnUrls = buildStripeReturnUrls(testConfig.appOrigin);
  assert.ok(returnUrls.checkoutSuccessUrl.startsWith('https://finantool.example.com/'));
  assert.ok(returnUrls.portalReturnUrl.startsWith('https://finantool.example.com/'));

  // Verify .env.example never exposes Stripe secrets with VITE_
  const envExample = fs.readFileSync(
    path.resolve(process.cwd(), '.env.example'),
    'utf8'
  );
  assert.ok(!envExample.includes('VITE_STRIPE_SECRET_KEY'));
  assert.ok(!envExample.includes('VITE_STRIPE_WEBHOOK_SECRET'));
  assert.ok(envExample.includes('STRIPE_SECRET_KEY='));
  assert.ok(envExample.includes('STRIPE_WEBHOOK_SECRET='));
  assert.ok(envExample.includes('STRIPE_PRICE_ID_PREMIUM='));
  assert.ok(envExample.includes('STRIPE_PRICE_ID_KIT='));
  assert.ok(envExample.includes('STRIPE_ENABLED='));

  // 2. End-to-end HTTP server with mocked Stripe + InMemoryBillingStore
  const store = new InMemoryBillingStore();
  store.seedUser('uid_verified', { email: 'verified@finantool.es' });
  store.seedUser('uid_unverified', { email: 'unverified@finantool.es' });

  let createdCustomersCount = 0;
  const capturedCheckoutParams: Array<Record<string, unknown>> = [];
  const capturedPortalParams: Array<{ customer: string; return_url: string }> = [];
  const mockedSubscriptionsByCustomer = new Map<
    string,
    Array<{ id: string; status: string }>
  >();

  const mockedCheckoutSessions = new Map<
    string,
    {
      id: string;
      status: string | null;
      payment_status: string;
      mode: string | null;
      client_reference_id: string | null;
      metadata?: Record<string, string> | null;
      livemode?: boolean;
    }
  >();

  const mockStripeCheckoutClient: StripeCheckoutApiClient = {
    customers: {
      create: async (params) => {
        createdCustomersCount++;
        return { id: `cus_test_${params.metadata?.firebaseUid}_${createdCustomersCount}` };
      },
    },
    checkout: {
      sessions: {
        create: async (params) => {
          capturedCheckoutParams.push(params);
          const id = `cs_test_${capturedCheckoutParams.length}`;
          mockedCheckoutSessions.set(id, {
            id,
            status: 'complete',
            payment_status: 'paid',
            mode: String(params.mode || 'payment'),
            client_reference_id: String(params.client_reference_id || ''),
            metadata: (params.metadata as Record<string, string>) ?? null,
            livemode: false,
          });
          return {
            id,
            url: `https://checkout.stripe.com/c/pay/${id}`,
          };
        },
        retrieve: async (id) => {
          const found = mockedCheckoutSessions.get(id);
          if (!found) {
            throw new Error(`Session ${id} not found`);
          }
          return found;
        },
      },
    },
    billingPortal: {
      sessions: {
        create: async (params) => {
          capturedPortalParams.push(params);
          return {
            url: `https://billing.stripe.com/p/session/test_${capturedPortalParams.length}`,
          };
        },
      },
    },
    subscriptions: {
      list: async ({ customer }) => ({
        data: mockedSubscriptionsByCustomer.get(customer) ?? [],
      }),
    },
  };

  // Real Stripe SDK helper for real webhook HMAC signing & verification
  const stripeWebhookSdk = new Stripe('sk_test_signature_helper_only');
  const webhookSecret = 'whsec_test_finantool_signature_secret';

  const verifyTokenMock = async (token: string) => {
    if (token === 'token_verified') {
      return {
        uid: 'uid_verified',
        email: 'verified@finantool.es',
        emailVerified: true,
      };
    }
    if (token === 'token_prem_only') {
      return {
        uid: 'uid_prem_only',
        email: 'prem@finantool.es',
        emailVerified: true,
      };
    }
    if (token === 'token_kit_only') {
      return {
        uid: 'uid_kit_only',
        email: 'kit@finantool.es',
        emailVerified: true,
      };
    }
    if (token === 'token_unverified') {
      return {
        uid: 'uid_unverified',
        email: 'unverified@finantool.es',
        emailVerified: false,
      };
    }
    throw new Error('Invalid Firebase ID token');
  };

  const readStoreEntitlements = async (uid: string) =>
    resolveServerEntitlementsFromUserData(
      uid,
      (await store.getUserProfile(uid)) as Record<string, unknown> | undefined
    );

  const { app } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    accountDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: readStoreEntitlements,
    },
    stripeDeps: {
      verifyToken: verifyTokenMock,
      getStripe: () => ({
        stripe: mockStripeCheckoutClient,
        config: testConfig,
      }),
      store,
      readEntitlements: readStoreEntitlements,
    },
    stripeWebhookDeps: {
      getWebhookConfig: () => ({
        stripe: stripeWebhookSdk,
        webhookSecret,
      }),
      store,
    },
    kitDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: readStoreEntitlements,
    },
    comparatorDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: readStoreEntitlements,
    },
    purchasePlanDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: readStoreEntitlements,
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 2a. Regression: /api/health & /api/account/entitlements
    const healthRes = await jsonRequest(baseUrl, 'GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');

    const entNoAuth = await jsonRequest(baseUrl, 'GET', '/api/account/entitlements');
    assert.equal(entNoAuth.status, 401);

    // 2b. Unauthenticated & unverified email rejections
    const checkoutNoAuth = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      { body: { product: 'premium' } }
    );
    assert.equal(checkoutNoAuth.status, 401);

    const checkoutUnverified = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_unverified' },
        body: { product: 'premium' },
      }
    );
    assert.equal(checkoutUnverified.status, 403);
    assert.equal(checkoutUnverified.body.code, 'EMAIL_NOT_VERIFIED');

    const portalUnverified = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-portal-session',
      { headers: { Authorization: 'Bearer token_unverified' } }
    );
    assert.equal(portalUnverified.status, 403);
    assert.equal(portalUnverified.body.code, 'EMAIL_NOT_VERIFIED');

    // 2c. Reject invalid products and client-supplied priceId/uid/amount tampering
    for (const badBody of [
      { product: 'enterprise' },
      { product: 'free' },
      { product: 'premium', priceId: 'price_evil_1cent' },
      { product: 'kit', amount: 1 },
      { product: 'kit', uid: 'uid_other' },
      {},
    ]) {
      const badRes = await jsonRequest(
        baseUrl,
        'POST',
        '/api/stripe/create-checkout-session',
        {
          headers: { Authorization: 'Bearer token_verified' },
          body: badBody,
        }
      );
      assert.equal(badRes.status, 400);
      assert.equal(badRes.body.code, 'INVALID_PRODUCT');
    }

    // Portal before customer exists -> 400
    const portalNoCustomer = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-portal-session',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(portalNoCustomer.status, 400);
    assert.equal(portalNoCustomer.body.code, 'STRIPE_CUSTOMER_NOT_FOUND');

    // 2d. Valid Kit Checkout creates ONE customer & returns URL only
    const kitCheckout = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'kit' },
      }
    );
    assert.equal(kitCheckout.status, 200);
    assert.deepEqual(Object.keys(kitCheckout.body), ['url']);
    assert.equal(createdCustomersCount, 1);
    assert.equal(capturedCheckoutParams[0].mode, 'payment');
    assert.equal(capturedCheckoutParams[0].client_reference_id, 'uid_verified');
    assert.deepEqual(capturedCheckoutParams[0].line_items, [
      { price: 'price_test_kit_2900', quantity: 1 },
    ]);

    // 2e. Valid Premium Checkout reuses same customer (no duplicate Stripe customer!)
    const premCheckout = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'premium' },
      }
    );
    assert.equal(premCheckout.status, 200);
    assert.equal(createdCustomersCount, 1);
    assert.equal(capturedCheckoutParams[1].mode, 'subscription');
    assert.deepEqual(capturedCheckoutParams[1].line_items, [
      { price: 'price_test_premium_799', quantity: 1 },
    ]);

    // Portal rejects client customerId tampering & succeeds cleanly when omitted
    const portalTamper = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-portal-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { customerId: 'cus_attacker' },
      }
    );
    assert.equal(portalTamper.status, 400);
    assert.equal(portalTamper.body.code, 'UNTRUSTED_CUSTOMER_ID');

    const portalOk = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-portal-session',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(portalOk.status, 200);
    assert.deepEqual(Object.keys(portalOk.body), ['url']);
    assert.equal(
      capturedPortalParams[0].customer,
      store.users.get('uid_verified')?.stripeCustomerIdTest
    );

    // 3. Webhook signature checks
    const sendSignedWebhook = async (
      eventPayload: Record<string, unknown>,
      overrideSignature?: string
    ) => {
      const raw = JSON.stringify(eventPayload);
      const sig =
        overrideSignature ??
        stripeWebhookSdk.webhooks.generateTestHeaderString({
          payload: raw,
          secret: webhookSecret,
        });
      return jsonRequest(baseUrl, 'POST', '/api/stripe/webhook', {
        headers: {
          'Content-Type': 'application/json',
          ...(sig ? { 'stripe-signature': sig } : {}),
        },
        rawBody: raw,
      });
    };

    const missingSig = await jsonRequest(baseUrl, 'POST', '/api/stripe/webhook', {
      headers: { 'Content-Type': 'application/json' },
      rawBody: JSON.stringify({ id: 'evt_missing_sig' }),
    });
    assert.equal(missingSig.status, 400);
    assert.equal(missingSig.body.code, 'WEBHOOK_SIGNATURE_MISSING');

    const badSig = await sendSignedWebhook(
      { id: 'evt_bad_sig', type: 'checkout.session.completed' },
      't=1700000000,v1=deadbeef'
    );
    assert.equal(badSig.status, 400);
    assert.equal(badSig.body.code, 'WEBHOOK_SIGNATURE_INVALID');
    assert.ok(!JSON.stringify(badSig.body).includes(webhookSecret));

    // 4. Kit checkout unpaid (async) -> does NOT unlock Kit yet
    const kitUnpaidEvt = {
      id: 'evt_kit_unpaid',
      object: 'event',
      type: 'checkout.session.completed',
      created: 1000,
      data: {
        object: {
          id: 'cs_kit_1',
          object: 'checkout.session',
          mode: 'payment',
          payment_status: 'unpaid',
          customer: store.users.get('uid_verified')?.stripeCustomerIdTest,
          client_reference_id: 'uid_verified',
          payment_intent: 'pi_kit_1',
          amount_total: 2900,
          currency: 'eur',
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    };
    const resKitUnpaid = await sendSignedWebhook(kitUnpaidEvt);
    assert.equal(resKitUnpaid.status, 200);
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, false);

    // Async payment failed -> still no Kit
    const kitAsyncFailed = {
      id: 'evt_kit_async_failed',
      object: 'event',
      type: 'checkout.session.async_payment_failed',
      created: 1005,
      data: {
        object: {
          ...kitUnpaidEvt.data.object,
        },
      },
    };
    await sendSignedWebhook(kitAsyncFailed);
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, false);
    assert.equal(
      store.purchases.get('uid_verified')?.get('cs_kit_1')?.status,
      'failed'
    );

    // Async payment succeeded (explicitly livemode: false) -> unlocks Kit ONLY (NOT Premium!)
    const kitAsyncSucceeded = {
      id: 'evt_kit_async_paid',
      object: 'event',
      type: 'checkout.session.async_payment_succeeded',
      livemode: false,
      created: 1010,
      data: {
        object: {
          ...kitUnpaidEvt.data.object,
          payment_status: 'paid',
        },
      },
    };
    const resKitPaid = await sendSignedWebhook(kitAsyncSucceeded);
    assert.equal(resKitPaid.status, 200);
    assert.equal(resKitPaid.body.duplicate, false);

    // Check entitlements via HTTP endpoint: Kit YES, Premium NO!
    const entAfterKit = await jsonRequest(
      baseUrl,
      'GET',
      '/api/account/entitlements',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(entAfterKit.status, 200);
    assert.equal(entAfterKit.body.plan, 'free');
    assert.equal(entAfterKit.body.hasPurchasedKit, true);
    assert.deepEqual(entAfterKit.body.entitlements, {
      propertyComparator: false,
      csvExport: false,
      scenarioHistory: false,
      homebuyerKit: true,
    });

    // Duplicate Kit checkout blocked with 409!
    const duplicateKitCheckout = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'kit' },
      }
    );
    assert.equal(duplicateKitCheckout.status, 409);
    assert.equal(duplicateKitCheckout.body.code, 'KIT_ALREADY_PURCHASED');

    // Idempotency: replaying evt_kit_async_paid returns duplicate: true
    const replayKitPaid = await sendSignedWebhook(kitAsyncSucceeded);
    assert.equal(replayKitPaid.status, 200);
    assert.equal(replayKitPaid.body.duplicate, true);

    // 5. Subscription lifecycle & strict separation (Premium without Kit on fresh user)
    store.seedUser('uid_prem_only', {
      uid: 'uid_prem_only',
      email: 'prem@finantool.es',
      stripeCustomerId: 'cus_prem_only',
    });

    const subCreatedEvt = {
      id: 'evt_sub_created',
      object: 'event',
      type: 'customer.subscription.created',
      created: 2000,
      data: {
        object: {
          id: 'sub_prem_1',
          object: 'subscription',
          customer: 'cus_prem_only',
          status: 'active',
          cancel_at_period_end: false,
          metadata: { firebaseUid: 'uid_prem_only', product: 'premium' },
          items: { data: [{ current_period_end: 1800000000 }] },
        },
      },
    };
    await sendSignedWebhook(subCreatedEvt);
    const premOnlyEnt = resolveServerEntitlementsFromUserData(
      'uid_prem_only',
      store.users.get('uid_prem_only') as unknown as
        | Record<string, unknown>
        | undefined
    );
    assert.equal(premOnlyEnt.plan, 'premium');
    assert.equal(premOnlyEnt.hasPurchasedKit, false);
    assert.deepEqual(premOnlyEnt.entitlements, {
      propertyComparator: true,
      csvExport: true,
      scenarioHistory: true,
      // Premium NO incluye el Kit
      homebuyerKit: false,
    });

    // Cancel at period end keeps Premium while status === 'active'
    await sendSignedWebhook({
      id: 'evt_sub_cancel_scheduled',
      object: 'event',
      type: 'customer.subscription.updated',
      created: 2010,
      data: {
        object: {
          ...subCreatedEvt.data.object,
          cancel_at_period_end: true,
          status: 'active',
        },
      },
    });
    assert.equal(store.users.get('uid_prem_only')?.plan, 'premium');
    assert.equal(store.users.get('uid_prem_only')?.cancelAtPeriodEnd, true);

    // invoice.payment_failed revokes Premium -> past_due / free
    await sendSignedWebhook({
      id: 'evt_inv_failed',
      object: 'event',
      type: 'invoice.payment_failed',
      created: 2020,
      data: {
        object: {
          id: 'in_fail_1',
          object: 'invoice',
          customer: 'cus_prem_only',
          parent: {
            subscription_details: {
              subscription: 'sub_prem_1',
              metadata: { firebaseUid: 'uid_prem_only' },
            },
          },
        },
      },
    });
    assert.equal(store.users.get('uid_prem_only')?.subscriptionStatus, 'past_due');
    assert.equal(store.users.get('uid_prem_only')?.plan, 'free');

    // invoice.paid restores Premium on renewal
    await sendSignedWebhook({
      id: 'evt_inv_paid',
      object: 'event',
      type: 'invoice.paid',
      created: 2030,
      data: {
        object: {
          id: 'in_paid_1',
          object: 'invoice',
          customer: 'cus_prem_only',
          amount_paid: 799,
          currency: 'eur',
          period_end: 1802600000,
          lines: { data: [{ period: { end: 1802600000 } }] },
          parent: {
            subscription_details: {
              subscription: 'sub_prem_1',
              metadata: { firebaseUid: 'uid_prem_only' },
            },
          },
        },
      },
    });
    assert.equal(store.users.get('uid_prem_only')?.subscriptionStatus, 'active');
    assert.equal(store.users.get('uid_prem_only')?.plan, 'premium');

    // Definitive subscription deletion removes Premium
    await sendSignedWebhook({
      id: 'evt_sub_deleted',
      object: 'event',
      type: 'customer.subscription.deleted',
      created: 2050,
      data: {
        object: {
          ...subCreatedEvt.data.object,
          status: 'canceled',
        },
      },
    });
    assert.equal(store.users.get('uid_prem_only')?.plan, 'free');
    assert.equal(store.users.get('uid_prem_only')?.subscriptionStatus, 'canceled');

    // Out-of-order stale event (created: 2040 < 2050) MUST NOT resurrect Premium!
    await sendSignedWebhook({
      id: 'evt_sub_stale',
      object: 'event',
      type: 'customer.subscription.updated',
      created: 2040,
      data: {
        object: {
          ...subCreatedEvt.data.object,
          status: 'active',
        },
      },
    });
    assert.equal(store.users.get('uid_prem_only')?.plan, 'free');
    assert.equal(store.processedEvents.get('evt_sub_stale')?.ignoredOutOfOrder, true);

    // 6. Duplicate Premium checkout blocked when Firestore shows active
    const cusVerified = store.users.get('uid_verified')!.stripeCustomerIdTest!;
    mockedSubscriptionsByCustomer.set(cusVerified, [
      { id: 'sub_live_1', status: 'active' },
    ]);
    const dupPremViaStripe = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'premium' },
      }
    );
    assert.equal(dupPremViaStripe.status, 409);
    assert.equal(dupPremViaStripe.body.code, 'PREMIUM_ALREADY_ACTIVE');

    // Grant Premium on uid_verified via webhook, then refund Kit -> Kit revoked while Premium remains!
    await sendSignedWebhook({
      id: 'evt_verified_sub_active',
      object: 'event',
      type: 'customer.subscription.created',
      created: 3000,
      data: {
        object: {
          id: 'sub_verified_1',
          object: 'subscription',
          customer: cusVerified,
          status: 'active',
          cancel_at_period_end: false,
          metadata: { firebaseUid: 'uid_verified', product: 'premium' },
          items: { data: [{ current_period_end: 1805000000 }] },
        },
      },
    });
    assert.equal(store.users.get('uid_verified')?.plan, 'premium');
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, true);

    // Partial refund does NOT revoke Kit
    await sendSignedWebhook({
      id: 'evt_kit_partial_refund',
      object: 'event',
      type: 'charge.refunded',
      created: 3010,
      data: {
        object: {
          id: 'ch_kit_1',
          object: 'charge',
          customer: cusVerified,
          payment_intent: 'pi_kit_1',
          amount: 2900,
          amount_refunded: 500,
          refunded: false,
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    });
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, true);

    // Full refund revokes Kit ONLY, preserving active Premium
    await sendSignedWebhook({
      id: 'evt_kit_full_refund',
      object: 'event',
      type: 'charge.refunded',
      created: 3020,
      data: {
        object: {
          id: 'ch_kit_1',
          object: 'charge',
          customer: cusVerified,
          payment_intent: 'pi_kit_1',
          amount: 2900,
          amount_refunded: 2900,
          refunded: true,
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    });
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, false);
    assert.equal(store.users.get('uid_verified')?.plan, 'premium');
    assert.equal(
      store.purchases.get('uid_verified')?.get('cs_kit_1')?.status,
      'refunded'
    );

    // 7. Webhook livemode=true MUST be rejected cleanly without writing to Firestore
    const liveEventPayload = {
      id: 'evt_live_must_reject',
      object: 'event',
      type: 'checkout.session.completed',
      livemode: true,
      created: 4000,
      data: {
        object: {
          id: 'cs_live_1',
          object: 'checkout.session',
          mode: 'payment',
          payment_status: 'paid',
          customer: cusVerified,
          client_reference_id: 'uid_verified',
          payment_intent: 'pi_live_1',
          amount_total: 2900,
          currency: 'eur',
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    };
    const liveRes = await sendSignedWebhook(liveEventPayload);
    assert.equal(liveRes.status, 403);
    assert.equal(liveRes.body.code, 'STRIPE_LIVE_EVENT_REJECTED');
    assert.equal(store.processedEvents.has('evt_live_must_reject'), false);
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, false);

    // Explicit livemode=false event with valid signature continues to work
    const testKitRebuyRes = await sendSignedWebhook({
      id: 'evt_test_livemode_false',
      object: 'event',
      type: 'checkout.session.completed',
      livemode: false,
      created: 4010,
      data: {
        object: {
          id: 'cs_test_livemode_false',
          object: 'checkout.session',
          mode: 'payment',
          payment_status: 'paid',
          customer: cusVerified,
          client_reference_id: 'uid_verified',
          payment_intent: 'pi_test_livemode_false',
          amount_total: 2900,
          currency: 'eur',
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    });
    assert.equal(testKitRebuyRes.status, 200);
    assert.equal(testKitRebuyRes.body.received, true);
    assert.equal(store.processedEvents.has('evt_test_livemode_false'), true);
    assert.equal(store.users.get('uid_verified')?.hasPurchasedKit, true);

    // 7b. Checkout session status verification (pending webhook vs completed, ownership, livemode)
    const pendingBeforeWebhook = await jsonRequest(
      baseUrl,
      'GET',
      '/api/stripe/checkout-session-status?session_id=cs_test_2',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    // uid_verified already received Premium above, so let's check a fresh session for uid_prem_only (free/canceled at this point)
    mockedCheckoutSessions.set('cs_test_pending_sub', {
      id: 'cs_test_pending_sub',
      status: 'complete',
      payment_status: 'paid',
      mode: 'subscription',
      client_reference_id: 'uid_prem_only',
      metadata: { firebaseUid: 'uid_prem_only', product: 'premium' },
      livemode: false,
    });
    const pendingPremStatus = await jsonRequest(
      baseUrl,
      'GET',
      '/api/stripe/checkout-session-status?session_id=cs_test_pending_sub',
      { headers: { Authorization: 'Bearer token_prem_only' } }
    );
    assert.equal(pendingPremStatus.status, 200);
    assert.equal(pendingPremStatus.body.webhookConfirmed, false);
    assert.equal(pendingPremStatus.body.state, 'pending_webhook');
    assert.equal(
      (pendingPremStatus.body.entitlements as { plan: string }).plan,
      'free'
    );
    assert.equal(pendingBeforeWebhook.status, 200);

    // Ownership check: uid_verified cannot inspect uid_prem_only's session
    const forbiddenSessionRes = await jsonRequest(
      baseUrl,
      'GET',
      '/api/stripe/checkout-session-status?session_id=cs_test_pending_sub',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(forbiddenSessionRes.status, 403);
    assert.equal(forbiddenSessionRes.body.code, 'CHECKOUT_SESSION_FORBIDDEN');

    // Reject cs_live_ session id
    const liveSessionStatusRes = await jsonRequest(
      baseUrl,
      'GET',
      '/api/stripe/checkout-session-status?session_id=cs_live_hack',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(liveSessionStatusRes.status, 403);
    assert.equal(liveSessionStatusRes.body.code, 'STRIPE_LIVE_EVENT_REJECTED');

    // 7c. Protected backend endpoints (/api/kit/* and /api/comparator/export-csv)
    // Unauthenticated -> 401
    const kitContentNoAuth = await jsonRequest(baseUrl, 'GET', '/api/kit/content');
    assert.equal(kitContentNoAuth.status, 401);

    // Unverified -> 403 EMAIL_NOT_VERIFIED
    const kitContentUnverified = await jsonRequest(baseUrl, 'GET', '/api/kit/content', {
      headers: { Authorization: 'Bearer token_unverified' },
    });
    assert.equal(kitContentUnverified.status, 403);
    assert.equal(kitContentUnverified.body.code, 'EMAIL_NOT_VERIFIED');

    // Free user (uid_prem_only is currently canceled/free without Kit) -> 403 on both Kit and CSV
    const kitFreeRes = await jsonRequest(baseUrl, 'GET', '/api/kit/content', {
      headers: { Authorization: 'Bearer token_prem_only' },
    });
    assert.equal(kitFreeRes.status, 403);
    assert.equal(kitFreeRes.body.code, 'KIT_PURCHASE_REQUIRED');

    const csvFreeRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/comparator/export-csv',
      {
        headers: { Authorization: 'Bearer token_prem_only' },
        body: { mode: 'compared', records: [] },
      }
    );
    assert.equal(csvFreeRes.status, 403);
    assert.equal(csvFreeRes.body.code, 'PREMIUM_REQUIRED');

    // Re-activate Premium ONLY on uid_prem_only -> CSV works, Kit STILL returns 403!
    await sendSignedWebhook({
      id: 'evt_prem_reactivated_for_gate_test',
      object: 'event',
      type: 'customer.subscription.updated',
      created: 5000,
      data: {
        object: {
          ...subCreatedEvt.data.object,
          status: 'active',
        },
      },
    });
    const kitWithPremiumOnly = await jsonRequest(baseUrl, 'GET', '/api/kit/content', {
      headers: { Authorization: 'Bearer token_prem_only' },
    });
    assert.equal(kitWithPremiumOnly.status, 403);
    assert.equal(kitWithPremiumOnly.body.code, 'KIT_PURCHASE_REQUIRED');

    const sampleScenariosPayload = [
      {
        id: 's1',
        input: {
          name: 'Piso Centro',
          propertyPrice: 240000,
          downPaymentAvailable: 48000,
          expenseRatePercent: 10,
          annualInterestRate: 3.1,
          durationYears: 30,
        },
        inComparator: true,
        createdAt: '2026-01-10T10:00:00.000Z',
        updatedAt: '2026-01-10T10:00:00.000Z',
      },
    ];
    const csvWithPremium = await fetch(`${baseUrl}/api/comparator/export-csv`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_prem_only',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode: 'compared', records: sampleScenariosPayload }),
    });
    assert.equal(csvWithPremium.status, 200);
    const csvBytes = new Uint8Array(await csvWithPremium.arrayBuffer());
    assert.equal(csvBytes[0], 0xef);
    assert.equal(csvBytes[1], 0xbb);
    assert.equal(csvBytes[2], 0xbf);
    const csvText = new TextDecoder('utf-8').decode(csvBytes);
    assert.ok(csvText.includes('Piso Centro'));

    // Kit-only user: Kit endpoints succeed, CSV export returns 403 PREMIUM_REQUIRED
    store.seedUser('uid_kit_only', {
      uid: 'uid_kit_only',
      email: 'kit@finantool.es',
      plan: 'free',
      hasPurchasedKit: true,
    });
    const kitOnlyAccount = await jsonRequest(
      baseUrl,
      'GET',
      '/api/account/entitlements',
      { headers: { Authorization: 'Bearer token_kit_only' } }
    );
    assert.equal(kitOnlyAccount.status, 200);
    assert.equal(kitOnlyAccount.body.plan, 'free');
    assert.equal(kitOnlyAccount.body.hasPurchasedKit, true);
    assert.deepEqual(kitOnlyAccount.body.entitlements, {
      propertyComparator: false,
      csvExport: false,
      scenarioHistory: false,
      homebuyerKit: true,
    });

    const csvWithKitOnly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/comparator/export-csv',
      {
        headers: { Authorization: 'Bearer token_kit_only' },
        body: { mode: 'compared', records: sampleScenariosPayload },
      }
    );
    assert.equal(csvWithKitOnly.status, 403);
    assert.equal(csvWithKitOnly.body.code, 'PREMIUM_REQUIRED');

    const kitContentKitOnly = await jsonRequest(baseUrl, 'GET', '/api/kit/content', {
      headers: { Authorization: 'Bearer token_kit_only' },
    });
    assert.equal(kitContentKitOnly.status, 200);

    // User with BOTH (uid_verified) or Kit-only can fetch Kit content and download PDF/CSV/TXT
    const kitContentOk = await jsonRequest(baseUrl, 'GET', '/api/kit/content', {
      headers: { Authorization: 'Bearer token_verified' },
    });
    assert.equal(kitContentOk.status, 200);
    assert.ok(Array.isArray(kitContentOk.body.sections));
    assert.equal((kitContentOk.body.sections as unknown[]).length, 4);

    const kitPdfRes = await fetch(`${baseUrl}/api/kit/download`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        format: 'pdf',
        state: {},
        comparedScenarios: sampleScenariosPayload,
      }),
    });
    assert.equal(kitPdfRes.status, 200);
    assert.equal(kitPdfRes.headers.get('content-type'), 'application/pdf');
    const pdfArrayBuf = await kitPdfRes.arrayBuffer();
    assert.equal(
      new TextDecoder().decode(new Uint8Array(pdfArrayBuf.slice(0, 5))),
      '%PDF-'
    );

    const kitCsvRes = await fetch(`${baseUrl}/api/kit/download`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_kit_only',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        format: 'csv',
        state: {},
        comparedScenarios: sampleScenariosPayload,
      }),
    });
    assert.equal(kitCsvRes.status, 200);
    assert.ok(kitCsvRes.headers.get('content-type')?.includes('text/csv'));
    const kitCsvBytes = new Uint8Array(await kitCsvRes.arrayBuffer());
    assert.equal(kitCsvBytes[0], 0xef);
    assert.equal(kitCsvBytes[1], 0xbb);
    assert.equal(kitCsvBytes[2], 0xbf);

    const kitTxtRes = await fetch(`${baseUrl}/api/kit/download`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_kit_only',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        format: 'txt',
        state: {},
        comparedScenarios: sampleScenariosPayload,
      }),
    });
    assert.equal(kitTxtRes.status, 200);
    assert.ok(kitTxtRes.headers.get('content-type')?.includes('text/plain'));
    const kitTxt = await kitTxtRes.text();
    assert.ok(kitTxt.includes('FINANTOOL'));

    // 7c-bis. Protected «Mi plan de compra» PDF report (/api/purchase-plan/report-pdf)
    const samplePlanPayload = {
      plan: {
        id: 'primary',
        name: 'Plan Primer Piso Madrid',
        buyersCount: 2,
        monthlyNetHouseholdIncome: 3400,
        currentSavings: 30000,
        monthlyHabitualExpenses: 1800,
        plannedMonthlySavings: 1100,
        community: 'Madrid (Comunidad de)',
        targetPropertyPrice: 240000,
        propertyType: 'second-hand',
        targetPurchaseDate: '2028-06',
        desiredFinancingPercent: 80,
        annualInterestRate: 3.1,
        durationYears: 30,
        annualSavingsYieldPercent: 2,
        itpRatePercent: 6,
        ivaRatePercent: 10,
        ajdRatePercent: 1,
        notaryFee: 950,
        registryFee: 600,
        agencyFee: 450,
        appraisalFee: 400,
        otherFees: 150,
        completedTaskIds: ['task-savings-goal'],
      },
      snapshots: [
        { monthLabel: '2026-12', amountEur: 30000, note: 'Saldo inicial' },
      ],
    };

    const planPdfNoAuth = await jsonRequest(
      baseUrl,
      'POST',
      '/api/purchase-plan/report-pdf',
      { body: samplePlanPayload }
    );
    assert.equal(planPdfNoAuth.status, 401);

    const planPdfUnverified = await jsonRequest(
      baseUrl,
      'POST',
      '/api/purchase-plan/report-pdf',
      {
        headers: { Authorization: 'Bearer token_unverified' },
        body: samplePlanPayload,
      }
    );
    assert.equal(planPdfUnverified.status, 403);
    assert.equal(planPdfUnverified.body.code, 'EMAIL_NOT_VERIFIED');

    // Kit-only user MUST NOT access Premium «Mi plan de compra» PDF!
    const planPdfKitOnly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/purchase-plan/report-pdf',
      {
        headers: { Authorization: 'Bearer token_kit_only' },
        body: samplePlanPayload,
      }
    );
    assert.equal(planPdfKitOnly.status, 403);
    assert.equal(planPdfKitOnly.body.code, 'PREMIUM_REQUIRED');

    // Premium user receives valid PDF
    const planPdfPremium = await fetch(`${baseUrl}/api/purchase-plan/report-pdf`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token_prem_only',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(samplePlanPayload),
    });
    assert.equal(planPdfPremium.status, 200);
    assert.equal(planPdfPremium.headers.get('content-type'), 'application/pdf');
    const planPdfBuf = await planPdfPremium.arrayBuffer();
    assert.equal(
      new TextDecoder().decode(new Uint8Array(planPdfBuf.slice(0, 5))),
      '%PDF-'
    );

    // 7d. Frontend billingApi client integration & security guard tests
    const makeFakeFirebaseUser = (
      uid: string,
      emailVerified: boolean,
      token: string
    ) =>
      ({
        uid,
        email: `${uid}@finantool.es`,
        emailVerified,
        getIdToken: async () => token,
      }) as unknown as User;

    let checkoutFetchCount = 0;
    const apiDeps = {
      fetchFn: (input: RequestInfo | URL, init?: RequestInit) => {
        checkoutFetchCount += 1;
        const target =
          typeof input === 'string' && input.startsWith('/')
            ? `${baseUrl}${input}`
            : input;
        return fetch(target, init);
      },
      redirectFn: (_url: string) => {},
    };

    // Unauthenticated client checkout blocked before HTTP call
    checkoutFetchCount = 0;
    await assert.rejects(
      () => startStripeCheckout(null, 'premium', apiDeps),
      (err: unknown) => err instanceof BillingApiError && err.code === 'AUTH_REQUIRED'
    );
    assert.equal(checkoutFetchCount, 0);

    // Unverified client checkout blocked before HTTP call
    checkoutFetchCount = 0;
    const unverifiedClientUser = makeFakeFirebaseUser(
      'uid_unverified',
      false,
      'token_unverified'
    );
    await assert.rejects(
      () => startStripeCheckout(unverifiedClientUser, 'kit', apiDeps),
      (err: unknown) =>
        err instanceof BillingApiError && err.code === 'EMAIL_NOT_VERIFIED'
    );
    assert.equal(checkoutFetchCount, 0);

    // Verified client checkout for Premium & Kit sends exact contract and redirects to Stripe URL
    const verifiedCheckoutUser = makeFakeFirebaseUser(
      'uid_prem_only',
      true,
      'token_prem_only'
    );
    const capturedRequests: Array<{
      url: string;
      method: string;
      auth: string | null;
      body: string;
    }> = [];
    let redirectedCheckoutUrl = '';

    const premiumRedirectUrl = await startStripeCheckout(
      verifiedCheckoutUser,
      'premium',
      {
        fetchFn: async (input, init) => {
          const headers = new Headers(init?.headers);
          capturedRequests.push({
            url: String(input),
            method: init?.method ?? 'GET',
            auth: headers.get('Authorization'),
            body: String(init?.body ?? ''),
          });
          return new Response(
            JSON.stringify({ url: 'https://checkout.stripe.com/c/pay/cs_test_premium_ui' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        },
        redirectFn: (url) => {
          redirectedCheckoutUrl = url;
        },
      }
    );
    assert.equal(
      premiumRedirectUrl,
      'https://checkout.stripe.com/c/pay/cs_test_premium_ui'
    );
    assert.equal(redirectedCheckoutUrl, premiumRedirectUrl);
    assert.deepEqual(capturedRequests[0], {
      url: '/api/stripe/create-checkout-session',
      method: 'POST',
      auth: 'Bearer token_prem_only',
      body: JSON.stringify({ product: 'premium' }),
    });

    const kitRedirectUrl = await startStripeCheckout(
      verifiedCheckoutUser,
      'kit',
      {
        fetchFn: async (input, init) => {
          const headers = new Headers(init?.headers);
          capturedRequests.push({
            url: String(input),
            method: init?.method ?? 'GET',
            auth: headers.get('Authorization'),
            body: String(init?.body ?? ''),
          });
          return new Response(
            JSON.stringify({ url: 'https://checkout.stripe.com/c/pay/cs_test_kit_ui' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        },
        redirectFn: (url) => {
          redirectedCheckoutUrl = url;
        },
      }
    );
    assert.equal(
      kitRedirectUrl,
      'https://checkout.stripe.com/c/pay/cs_test_kit_ui'
    );
    assert.equal(redirectedCheckoutUrl, kitRedirectUrl);
    assert.deepEqual(capturedRequests[1], {
      url: '/api/stripe/create-checkout-session',
      method: 'POST',
      auth: 'Bearer token_prem_only',
      body: JSON.stringify({ product: 'kit' }),
    });

    // Portal without hasBillingCustomer blocked before HTTP call
    const verifiedNoCustomerUser = makeFakeFirebaseUser(
      'uid_no_cus',
      true,
      'token_verified'
    );
    await assert.rejects(
      () => openStripePortal(verifiedNoCustomerUser, false, apiDeps),
      (err: unknown) =>
        err instanceof BillingApiError &&
        err.code === 'STRIPE_CUSTOMER_NOT_FOUND'
    );

    // Valid client entitlements & session status calls against real Express server
    const verifiedClientUser = makeFakeFirebaseUser(
      'uid_prem_only',
      true,
      'token_prem_only'
    );
    const clientEnt = await fetchAccountEntitlements(verifiedClientUser, {}, apiDeps);
    assert.equal(clientEnt.entitlements.activePlan, 'premium');
    assert.equal(clientEnt.entitlements.hasPurchasedKit, false);
    assert.equal(clientEnt.billing.hasBillingCustomer, true);

    const clientSessionStatus = await fetchCheckoutSessionStatus(
      verifiedClientUser,
      'cs_test_pending_sub',
      apiDeps
    );
    assert.equal(clientSessionStatus.webhookConfirmed, true);
    assert.equal(clientSessionStatus.state, 'completed');

    // Network failure propagation in billingApi
    await assert.rejects(
      () =>
        startStripeCheckout(verifiedClientUser, 'kit', {
          fetchFn: async () => {
            throw new Error('ECONNREFUSED');
          },
          redirectFn: () => {},
        }),
      (err: unknown) => err instanceof BillingApiError && err.code === 'NETWORK_ERROR'
    );

    // Redirect host validation rejects non-Stripe redirect URLs
    await assert.rejects(
      () =>
        startStripeCheckout(verifiedClientUser, 'kit', {
          fetchFn: async () =>
            new Response(JSON.stringify({ url: 'https://evil.example.com/pay' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          redirectFn: () => {},
        }),
      (err: unknown) =>
        err instanceof BillingApiError && err.code === 'INVALID_CHECKOUT_URL'
    );

    // Portal redirect host validation rejects non-Stripe portal URLs & succeeds on real server
    let redirectedPortalUrl = '';
    const portalRedirectUrl = await openStripePortal(
      verifiedClientUser,
      true,
      {
        ...apiDeps,
        redirectFn: (url) => {
          redirectedPortalUrl = url;
        },
      }
    );
    assert.ok(portalRedirectUrl.startsWith('https://billing.stripe.com/'));
    assert.equal(redirectedPortalUrl, portalRedirectUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // 8. Dockerfile & .dockerignore secret isolation checks
  const dockerfileText = fs.readFileSync(
    path.resolve(process.cwd(), 'Dockerfile'),
    'utf8'
  );
  const dockerignoreText = fs.readFileSync(
    path.resolve(process.cwd(), '.dockerignore'),
    'utf8'
  );
  assert.ok(dockerfileText.includes('FROM node:22-slim'));
  assert.ok(dockerfileText.includes('bun install --frozen-lockfile'));
  assert.ok(dockerfileText.includes('npm run build'));
  assert.ok(dockerfileText.includes('CMD ["node", "server.ts"]'));
  assert.ok(!dockerfileText.includes('.env'));
  assert.ok(!dockerfileText.includes('sk_test_'));
  assert.ok(!dockerfileText.includes('sk_live_'));
  assert.ok(dockerignoreText.includes('.env'));
  assert.ok(dockerignoreText.includes('.env.*'));
  assert.ok(dockerignoreText.includes('node_modules'));
  assert.ok(dockerignoreText.includes('dist'));
  assert.ok(dockerignoreText.includes('.git'));

  // 9. Staging STRIPE_ENABLED=false hard gate across all Stripe endpoints
  const prevStripeEnabled = process.env.STRIPE_ENABLED;
  process.env.STRIPE_ENABLED = 'false';
  assert.equal(isStripeExplicitlyDisabled(), true);

  const { app: stagingDisabledApp } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    accountDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: readStoreEntitlements,
    },
    stripeDeps: {
      verifyToken: verifyTokenMock,
      store,
      readEntitlements: readStoreEntitlements,
    },
    stripeWebhookDeps: {
      store,
    },
  });

  const stagingServer = http.createServer(stagingDisabledApp);
  await new Promise<void>((resolve) => stagingServer.listen(0, '127.0.0.1', resolve));
  const stagingAddr = stagingServer.address();
  assert.ok(stagingAddr && typeof stagingAddr === 'object');
  const stagingBaseUrl = `http://127.0.0.1:${stagingAddr.port}`;

  try {
    const disabledCheckoutPrem = await jsonRequest(
      stagingBaseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'premium' },
      }
    );
    assert.equal(disabledCheckoutPrem.status, 503);
    assert.equal(disabledCheckoutPrem.body.code, 'STRIPE_DISABLED');

    const disabledCheckoutKit = await jsonRequest(
      stagingBaseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'kit' },
      }
    );
    assert.equal(disabledCheckoutKit.status, 503);
    assert.equal(disabledCheckoutKit.body.code, 'STRIPE_DISABLED');

    const disabledPortal = await jsonRequest(
      stagingBaseUrl,
      'POST',
      '/api/stripe/create-portal-session',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(disabledPortal.status, 503);
    assert.equal(disabledPortal.body.code, 'STRIPE_DISABLED');

    const disabledStatus = await jsonRequest(
      stagingBaseUrl,
      'GET',
      '/api/stripe/checkout-session-status?session_id=cs_test_123',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(disabledStatus.status, 503);
    assert.equal(disabledStatus.body.code, 'STRIPE_DISABLED');

    const disabledWebhook = await jsonRequest(
      stagingBaseUrl,
      'POST',
      '/api/stripe/webhook',
      {
        headers: { 'Content-Type': 'application/json' },
        rawBody: JSON.stringify({ id: 'evt_disabled', type: 'checkout.session.completed' }),
      }
    );
    assert.equal(disabledWebhook.status, 503);
    assert.equal(disabledWebhook.body.code, 'STRIPE_DISABLED');

    // Read-only entitlements endpoint stays operational when Stripe is disabled
    const readOnlyEnt = await jsonRequest(
      stagingBaseUrl,
      'GET',
      '/api/account/entitlements',
      { headers: { Authorization: 'Bearer token_prem_only' } }
    );
    assert.equal(readOnlyEnt.status, 200);
    assert.equal(readOnlyEnt.body.plan, 'premium');
  } finally {
    if (prevStripeEnabled === undefined) {
      delete process.env.STRIPE_ENABLED;
    } else {
      process.env.STRIPE_ENABLED = prevStripeEnabled;
    }
    await new Promise<void>((resolve) => stagingServer.close(() => resolve()));
  }

  // Verify getStripe / getWebhookConfig are never invoked when isStripeExplicitlyDisabled() is active
  let spyStripeCalls = 0;
  process.env.STRIPE_ENABLED = 'false';
  const { app: spyDisabledApp } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    stripeDeps: {
      verifyToken: verifyTokenMock,
      store,
      readEntitlements: readStoreEntitlements,
      isStripeDisabled: () => isStripeExplicitlyDisabled(),
      getStripe: () => {
        spyStripeCalls += 1;
        return { stripe: mockStripeCheckoutClient, config: testConfig };
      },
    },
    stripeWebhookDeps: {
      store,
      isStripeDisabled: () => isStripeExplicitlyDisabled(),
      getWebhookConfig: () => {
        spyStripeCalls += 1;
        return {
          stripe: stripeWebhookSdk,
          webhookSecret: 'whsec_test_disabled',
        };
      },
    },
  });
  const spyServer = http.createServer(spyDisabledApp);
  await new Promise<void>((resolve) => spyServer.listen(0, '127.0.0.1', resolve));
  const spyAddr = spyServer.address();
  assert.ok(spyAddr && typeof spyAddr === 'object');
  const spyBaseUrl = `http://127.0.0.1:${spyAddr.port}`;
  try {
    const res1 = await jsonRequest(spyBaseUrl, 'POST', '/api/stripe/create-checkout-session', {
      headers: { Authorization: 'Bearer token_verified' },
      body: { product: 'premium' },
    });
    assert.equal(res1.status, 503);
    assert.equal(res1.body.code, 'STRIPE_DISABLED');

    const res2 = await jsonRequest(spyBaseUrl, 'POST', '/api/stripe/webhook', {
      headers: { 'Content-Type': 'application/json' },
      rawBody: JSON.stringify({ id: 'evt_disabled_spy', type: 'checkout.session.completed' }),
    });
    assert.equal(res2.status, 503);
    assert.equal(res2.body.code, 'STRIPE_DISABLED');
    assert.equal(spyStripeCalls, 0);
  } finally {
    if (prevStripeEnabled === undefined) {
      delete process.env.STRIPE_ENABLED;
    } else {
      process.env.STRIPE_ENABLED = prevStripeEnabled;
    }
    await new Promise<void>((resolve) => spyServer.close(() => resolve()));
  }

  // 11. Stripe LIVE mode configuration & strict mode isolation checks
  assert.throws(
    () =>
      getStripeServerConfig({
        STRIPE_ENABLED: 'true',
        STRIPE_MODE: 'invalid_mode',
        STRIPE_SECRET_KEY: 'sk_live_123',
        APP_URL: 'https://finantool.es',
      }),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'STRIPE_MODE_INVALID'
  );

  assert.throws(
    () =>
      getStripeServerConfig({
        STRIPE_ENABLED: 'true',
        STRIPE_MODE: 'live',
        STRIPE_SECRET_KEY: 'sk_test_wrong_mode',
        APP_URL: 'https://finantool.es',
      }),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'STRIPE_TEST_KEY_REJECTED'
  );

  assert.throws(
    () =>
      getStripeServerConfig({
        STRIPE_ENABLED: 'true',
        STRIPE_MODE: 'live',
        STRIPE_SECRET_KEY: 'sk_live_valid_format',
        APP_URL: 'http://127.0.0.1:3000',
      }),
    (err: unknown) =>
      err instanceof StripeConfigError && err.code === 'APP_URL_INSECURE'
  );

  const liveConfig: StripeServerConfig = getStripeServerConfig({
    STRIPE_ENABLED: 'true',
    STRIPE_MODE: 'live',
    STRIPE_SECRET_KEY: 'sk_live_finantool_mock_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_live_finantool_mock_secret',
    STRIPE_PRICE_ID_PREMIUM: 'price_live_premium_799',
    STRIPE_PRICE_ID_KIT: 'price_live_kit_2900',
    APP_URL: 'https://finantool.es',
  });
  assert.equal(liveConfig.mode, 'live');
  assert.equal(liveConfig.appOrigin, 'https://finantool.es');

  const liveWebhookCfg = getStripeWebhookConfig({
    STRIPE_ENABLED: 'true',
    STRIPE_MODE: 'live',
    STRIPE_SECRET_KEY: 'sk_live_finantool_mock_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_live_finantool_mock_secret',
  });
  assert.equal(liveWebhookCfg.mode, 'live');

  // End-to-end LIVE mode server checks (accepts live events/sessions, blocks test events/sessions)
  const liveStore = new InMemoryBillingStore();
  const liveWebhookSecret = 'whsec_live_finantool_mock_secret';
  const liveStripeSdk = new Stripe('sk_live_finantool_mock_only');
  const liveSessions = new Map<
    string,
    {
      id: string;
      status: string | null;
      payment_status: string;
      mode: string | null;
      client_reference_id: string | null;
      metadata: Record<string, string>;
      livemode: boolean;
    }
  >();
  liveSessions.set('cs_live_kit_ok', {
    id: 'cs_live_kit_ok',
    status: 'complete',
    payment_status: 'paid',
    mode: 'payment',
    client_reference_id: 'uid_verified',
    metadata: { firebaseUid: 'uid_verified', product: 'kit' },
    livemode: true,
  });

  const liveCheckoutClient: StripeCheckoutApiClient = {
    customers: {
      async create() {
        return { id: 'cus_live_1' };
      },
    },
    checkout: {
      sessions: {
        async create() {
          return {
            id: 'cs_live_kit_ok',
            url: 'https://checkout.stripe.com/c/pay/cs_live_kit_ok',
          };
        },
        async retrieve(id: string) {
          const found = liveSessions.get(id);
          if (!found) throw new Error('Session not found');
          return found;
        },
      },
    },
    billingPortal: {
      sessions: {
        async create() {
          return { url: 'https://billing.stripe.com/p/session/bps_live_1' };
        },
      },
    },
  };

  const { app: liveApp } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    stripeDeps: {
      verifyToken: verifyTokenMock,
      store: liveStore,
      readEntitlements: async (uid) =>
        resolveServerEntitlementsFromUserData(
          uid,
          liveStore.users.get(uid) as Record<string, unknown> | undefined
        ),
      isStripeDisabled: () => false,
      getStripe: () => ({ stripe: liveCheckoutClient, config: liveConfig }),
    },
    stripeWebhookDeps: {
      store: liveStore,
      isStripeDisabled: () => false,
      getWebhookConfig: () => ({
        stripe: liveStripeSdk,
        webhookSecret: liveWebhookSecret,
        mode: 'live',
      }),
    },
  });

  const liveServer = http.createServer(liveApp);
  await new Promise<void>((resolve) => liveServer.listen(0, '127.0.0.1', resolve));
  const liveAddr = liveServer.address();
  assert.ok(liveAddr && typeof liveAddr === 'object');
  const liveBaseUrl = `http://127.0.0.1:${liveAddr.port}`;

  try {
    // Reject test session id when STRIPE_MODE=live
    const testSessionInLiveRes = await jsonRequest(
      liveBaseUrl,
      'GET',
      '/api/stripe/checkout-session-status?session_id=cs_test_should_reject',
      { headers: { Authorization: 'Bearer token_verified' } }
    );
    assert.equal(testSessionInLiveRes.status, 403);
    assert.equal(testSessionInLiveRes.body.code, 'STRIPE_TEST_EVENT_REJECTED');

    // Reject test webhook event (livemode=false) when STRIPE_MODE=live
    const testEventInLiveRaw = JSON.stringify({
      id: 'evt_test_must_reject_in_live',
      object: 'event',
      type: 'checkout.session.completed',
      livemode: false,
      created: 5000,
      data: {
        object: {
          id: 'cs_test_1',
          object: 'checkout.session',
          mode: 'payment',
          payment_status: 'paid',
          customer: 'cus_live_1',
          client_reference_id: 'uid_verified',
          payment_intent: 'pi_test_1',
          amount_total: 2900,
          currency: 'eur',
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    });
    const testSigInLive = Stripe.webhooks.generateTestHeaderString({
      payload: testEventInLiveRaw,
      secret: liveWebhookSecret,
    });
    const testWebhookInLiveRes = await jsonRequest(
      liveBaseUrl,
      'POST',
      '/api/stripe/webhook',
      {
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': testSigInLive,
        },
        rawBody: testEventInLiveRaw,
      }
    );
    assert.equal(testWebhookInLiveRes.status, 403);
    assert.equal(testWebhookInLiveRes.body.code, 'STRIPE_TEST_EVENT_REJECTED');
    assert.equal(liveStore.processedEvents.has('evt_test_must_reject_in_live'), false);

    // Accept signed LIVE webhook event (livemode=true) when STRIPE_MODE=live
    const liveKitRaw = JSON.stringify({
      id: 'evt_live_kit_paid_1',
      object: 'event',
      type: 'checkout.session.completed',
      livemode: true,
      created: 5010,
      data: {
        object: {
          id: 'cs_live_kit_ok',
          object: 'checkout.session',
          mode: 'payment',
          payment_status: 'paid',
          customer: 'cus_live_1',
          client_reference_id: 'uid_verified',
          payment_intent: 'pi_live_kit_1',
          amount_total: 2900,
          currency: 'eur',
          metadata: { firebaseUid: 'uid_verified', product: 'kit' },
        },
      },
    });
    const liveKitSig = Stripe.webhooks.generateTestHeaderString({
      payload: liveKitRaw,
      secret: liveWebhookSecret,
    });
    const liveWebhookOkRes = await jsonRequest(
      liveBaseUrl,
      'POST',
      '/api/stripe/webhook',
      {
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': liveKitSig,
        },
        rawBody: liveKitRaw,
      }
    );
    assert.equal(liveWebhookOkRes.status, 200);
    assert.equal(liveWebhookOkRes.body.received, true);
    assert.equal(liveStore.users.get('uid_verified')?.hasPurchasedKit, true);

    // Accept cs_live_ session status check via client helper
    const liveStatusResult = await fetchCheckoutSessionStatus(
      {
        uid: 'uid_verified',
        email: 'verified@finantool.test',
        emailVerified: true,
        getIdToken: async () => 'token_verified',
      } as unknown as User,
      'cs_live_kit_ok',
      {
        fetchFn: (input, init) =>
          fetch(
            typeof input === 'string' && input.startsWith('/')
              ? `${liveBaseUrl}${input}`
              : input,
            init
          ),
      }
    );
    assert.equal(liveStatusResult.state, 'completed');
    assert.equal(liveStatusResult.webhookConfirmed, true);
    assert.equal(liveStatusResult.account.entitlements.hasPurchasedKit, true);

    // LIVE checkout + LIVE Customer Portal routes succeed under STRIPE_MODE=live
    const liveCheckoutRes = await jsonRequest(
      liveBaseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: { product: 'premium' },
      }
    );
    assert.equal(liveCheckoutRes.status, 200);
    assert.equal(
      liveCheckoutRes.body.url,
      'https://checkout.stripe.com/c/pay/cs_live_kit_ok'
    );

    const livePortalRes = await jsonRequest(
      liveBaseUrl,
      'POST',
      '/api/stripe/create-portal-session',
      {
        headers: { Authorization: 'Bearer token_verified' },
        body: {},
      }
    );
    assert.equal(livePortalRes.status, 200);
    assert.equal(
      livePortalRes.body.url,
      'https://billing.stripe.com/p/session/bps_live_1'
    );

    // LIVE webhook handles pre-2025-03-31 invoice.paid payload (top-level invoice.subscription)
    const legacyLiveInvoiceRaw = JSON.stringify({
      id: 'evt_live_legacy_invoice_paid_1',
      object: 'event',
      type: 'invoice.paid',
      livemode: true,
      created: 5020,
      data: {
        object: {
          id: 'in_live_legacy_1',
          object: 'invoice',
          customer: 'cus_live_1',
          subscription: 'sub_live_legacy_1',
          subscription_details: {
            metadata: { firebaseUid: 'uid_verified' },
          },
          amount_paid: 799,
          currency: 'eur',
          period_end: 1798761600,
          lines: { data: [] },
        },
      },
    });
    const legacyLiveInvoiceSig = Stripe.webhooks.generateTestHeaderString({
      payload: legacyLiveInvoiceRaw,
      secret: liveWebhookSecret,
    });
    const legacyInvoiceRes = await jsonRequest(
      liveBaseUrl,
      'POST',
      '/api/stripe/webhook',
      {
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': legacyLiveInvoiceSig,
        },
        rawBody: legacyLiveInvoiceRaw,
      }
    );
    assert.equal(legacyInvoiceRes.status, 200);
    assert.equal(liveStore.users.get('uid_verified')?.plan, 'premium');
    assert.equal(liveStore.users.get('uid_verified')?.subscriptionStatus, 'active');
    assert.equal(
      liveStore.users.get('uid_verified')?.stripeSubscriptionId,
      'sub_live_legacy_1'
    );

    // LIVE webhook handles top-level current_period_end on customer.subscription.updated
    const legacyLiveSubRaw = JSON.stringify({
      id: 'evt_live_legacy_sub_updated_1',
      object: 'event',
      type: 'customer.subscription.updated',
      livemode: true,
      created: 5030,
      data: {
        object: {
          id: 'sub_live_legacy_1',
          object: 'subscription',
          customer: 'cus_live_1',
          status: 'active',
          cancel_at_period_end: true,
          current_period_end: 1801440000,
          metadata: { firebaseUid: 'uid_verified' },
          items: { data: [] },
        },
      },
    });
    const legacyLiveSubSig = Stripe.webhooks.generateTestHeaderString({
      payload: legacyLiveSubRaw,
      secret: liveWebhookSecret,
    });
    const legacySubRes = await jsonRequest(
      liveBaseUrl,
      'POST',
      '/api/stripe/webhook',
      {
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': legacyLiveSubSig,
        },
        rawBody: legacyLiveSubRaw,
      }
    );
    assert.equal(legacySubRes.status, 200);
    assert.equal(liveStore.users.get('uid_verified')?.cancelAtPeriodEnd, true);
    assert.equal(
      liveStore.users.get('uid_verified')?.currentPeriodEnd,
      new Date(1801440000 * 1000).toISOString()
    );

    // FIREBASE_TARGET=web target resolution & strict Android isolation
    const webResolved = resolveFirebaseTargetConfig({
      FIREBASE_TARGET: 'web',
      FIREBASE_PROJECT_ID: WEB_FIREBASE_TARGET.projectId,
    });
    assert.equal(webResolved.target, 'web');
    assert.equal(webResolved.projectId, WEB_FIREBASE_TARGET.projectId);
    assert.equal(
      webResolved.firestoreDatabaseId,
      WEB_FIREBASE_TARGET.firestoreDatabaseId
    );

    const webResolvedLegacyVar = resolveFirebaseTargetConfig({
      FIREBASE_TARGET: 'web',
      FIREBASE_DATABASE_ID: WEB_FIREBASE_TARGET.firestoreDatabaseId,
    });
    assert.equal(
      webResolvedLegacyVar.firestoreDatabaseId,
      WEB_FIREBASE_TARGET.firestoreDatabaseId
    );

    assert.throws(
      () =>
        resolveFirebaseTargetConfig({
          FIREBASE_TARGET: 'web',
          FIREBASE_PROJECT_ID: ANDROID_FIREBASE_TARGET.projectId,
          FIRESTORE_DATABASE_ID: ANDROID_FIREBASE_TARGET.firestoreDatabaseId,
        }),
      (err: unknown) =>
        err instanceof FirebaseTargetMismatchError &&
        err.code === 'FIREBASE_PROJECT_DATABASE_MISMATCH'
    );

    // SEO endpoints (/robots.txt & /sitemap.xml)
    const robotsRes = await fetch(`${liveBaseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.ok(robotsTxt.includes('Disallow: /api/'));
    assert.ok(robotsTxt.includes('Sitemap:'));

    const sitemapRes = await fetch(`${liveBaseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    const sitemapXml = await sitemapRes.text();
    assert.ok(sitemapXml.includes('<urlset'));
    assert.ok(sitemapXml.includes('<loc>'));
  } finally {
    await new Promise<void>((resolve) => liveServer.close(() => resolve()));
  }

  // 13. Definitive TEST vs LIVE Customer Separation (Checkout, Portal, Webhooks, Legacy & Entitlements)
  {
    const sharedStore = new InMemoryBillingStore();
    sharedStore.seedUser('uid_dual', {
      uid: 'uid_dual',
      email: 'dual@finantool.es',
    });
    sharedStore.seedUser('uid_legacy_test_only', {
      uid: 'uid_legacy_test_only',
      email: 'legacy-test@finantool.es',
      stripeCustomerId: 'cus_legacy_test_999',
    });
    sharedStore.seedUser('uid_legacy_live_ok', {
      uid: 'uid_legacy_live_ok',
      email: 'legacy-live@finantool.es',
      stripeCustomerId: 'cus_legacy_live_888',
    });

    const dualVerifyToken = async (token: string) => {
      if (token === 'token_dual') {
        return { uid: 'uid_dual', email: 'dual@finantool.es', emailVerified: true };
      }
      if (token === 'token_legacy_test_only') {
        return {
          uid: 'uid_legacy_test_only',
          email: 'legacy-test@finantool.es',
          emailVerified: true,
        };
      }
      if (token === 'token_legacy_live_ok') {
        return {
          uid: 'uid_legacy_live_ok',
          email: 'legacy-live@finantool.es',
          emailVerified: true,
        };
      }
      throw new Error('Invalid token');
    };

    const createdTestKeys: string[] = [];
    const createdLiveKeys: string[] = [];
    const portalCallsTest: string[] = [];
    const portalCallsLive: string[] = [];
    const checkoutSubChecksLive: string[] = [];

    const testModeConfig: StripeServerConfig = getStripeServerConfig({
      STRIPE_ENABLED: 'true',
      STRIPE_MODE: 'test',
      STRIPE_SECRET_KEY: 'sk_test_dual_isolation_mock',
      STRIPE_WEBHOOK_SECRET: 'whsec_test_dual_isolation',
      STRIPE_PRICE_ID_PREMIUM: 'price_test_premium_799',
      STRIPE_PRICE_ID_KIT: 'price_test_kit_2900',
      APP_URL: 'https://finantool.ai.studio',
    });
    const liveModeConfig: StripeServerConfig = getStripeServerConfig({
      STRIPE_ENABLED: 'true',
      STRIPE_MODE: 'live',
      STRIPE_SECRET_KEY: 'sk_live_dual_isolation_mock',
      STRIPE_WEBHOOK_SECRET: 'whsec_live_dual_isolation',
      STRIPE_PRICE_ID_PREMIUM: 'price_1UpWm2Jhtc1466YCLS3ESv4H',
      STRIPE_PRICE_ID_KIT: 'price_1UpWm2Jhtc1466YCx87uThBl',
      APP_URL: 'https://finantool.ai.studio',
    });

    const testModeStripe: StripeCheckoutApiClient = {
      customers: {
        async create(_params, opts) {
          createdTestKeys.push(opts?.idempotencyKey ?? '');
          return { id: `cus_test_iso_${createdTestKeys.length}` };
        },
        async retrieve(id: string) {
          if (id === 'cus_legacy_test_999' || id.startsWith('cus_test_iso_')) {
            return { id, deleted: false, livemode: false };
          }
          const err = new Error(`No such customer: '${id}'`) as Error & {
            code?: string;
            statusCode?: number;
            param?: string;
          };
          err.code = 'resource_missing';
          err.statusCode = 404;
          err.param = 'id';
          throw err;
        },
      },
      checkout: {
        sessions: {
          async create(params) {
            return {
              id: 'cs_test_iso_1',
              url: `https://checkout.stripe.com/c/pay/test_${String(params.customer)}`,
            };
          },
        },
      },
      billingPortal: {
        sessions: {
          async create(params) {
            portalCallsTest.push(params.customer);
            return { url: `https://billing.stripe.com/p/test_${params.customer}` };
          },
        },
      },
    };

    const liveModeStripe: StripeCheckoutApiClient = {
      customers: {
        async create(_params, opts) {
          createdLiveKeys.push(opts?.idempotencyKey ?? '');
          return { id: `cus_live_iso_${createdLiveKeys.length}` };
        },
        async retrieve(id: string) {
          if (id === 'cus_legacy_live_888' || id.startsWith('cus_live_iso_')) {
            return { id, deleted: false, livemode: true };
          }
          const err = new Error(
            `No such customer: '${id}'; a similar object exists in test mode, but a live mode key was used to make this request.`
          ) as Error & {
            type?: string;
            code?: string;
            statusCode?: number;
            param?: string;
            requestId?: string;
          };
          err.type = 'StripeInvalidRequestError';
          err.code = 'resource_missing';
          err.statusCode = 404;
          err.param = 'customer';
          err.requestId = 'req_live_test_missing';
          throw err;
        },
      },
      subscriptions: {
        async list(params) {
          checkoutSubChecksLive.push(params.customer);
          return { data: [] };
        },
      },
      checkout: {
        sessions: {
          async create(params) {
            return {
              id: 'cs_live_iso_1',
              url: `https://checkout.stripe.com/c/pay/live_${String(params.customer)}`,
            };
          },
        },
      },
      billingPortal: {
        sessions: {
          async create(params) {
            portalCallsLive.push(params.customer);
            return { url: `https://billing.stripe.com/p/live_${params.customer}` };
          },
        },
      },
    };

    const testSdk = new Stripe('sk_test_dual_isolation_mock');
    const liveSdk = new Stripe('sk_live_dual_isolation_mock');

    const { app: dualTestApp } = await createApp({
      production: true,
      distDir: path.resolve(process.cwd(), 'dist'),
      stripeDeps: {
        verifyToken: dualVerifyToken,
        store: sharedStore,
        isStripeDisabled: () => false,
        getStripe: () => ({ stripe: testModeStripe, config: testModeConfig }),
      },
      stripeWebhookDeps: {
        store: sharedStore,
        isStripeDisabled: () => false,
        getWebhookConfig: () => ({
          stripe: testSdk,
          webhookSecret: 'whsec_test_dual_isolation',
          mode: 'test',
        }),
      },
    });

    const { app: dualLiveApp } = await createApp({
      production: true,
      distDir: path.resolve(process.cwd(), 'dist'),
      stripeDeps: {
        verifyToken: dualVerifyToken,
        store: sharedStore,
        isStripeDisabled: () => false,
        getStripe: () => ({ stripe: liveModeStripe, config: liveModeConfig }),
      },
      stripeWebhookDeps: {
        store: sharedStore,
        isStripeDisabled: () => false,
        getWebhookConfig: () => ({
          stripe: liveSdk,
          webhookSecret: 'whsec_live_dual_isolation',
          mode: 'live',
        }),
      },
    });

    const dualTestServer = http.createServer(dualTestApp);
    const dualLiveServer = http.createServer(dualLiveApp);
    await new Promise<void>((r) => dualTestServer.listen(0, '127.0.0.1', r));
    await new Promise<void>((r) => dualLiveServer.listen(0, '127.0.0.1', r));
    const testAddr = dualTestServer.address();
    const liveAddrDual = dualLiveServer.address();
    assert.ok(testAddr && typeof testAddr === 'object');
    assert.ok(liveAddrDual && typeof liveAddrDual === 'object');
    const dualTestUrl = `http://127.0.0.1:${testAddr.port}`;
    const dualLiveUrl = `http://127.0.0.1:${liveAddrDual.port}`;

    try {
      // 13a. Independent TEST and LIVE customers for the same uid
      const dualTestCheckout = await jsonRequest(
        dualTestUrl,
        'POST',
        '/api/stripe/create-checkout-session',
        {
          headers: { Authorization: 'Bearer token_dual' },
          body: { product: 'premium' },
        }
      );
      assert.equal(dualTestCheckout.status, 200);
      assert.equal(createdTestKeys[0], 'finantool_customer_test_uid_dual');
      assert.equal(sharedStore.users.get('uid_dual')?.stripeCustomerIdTest, 'cus_test_iso_1');
      assert.equal(sharedStore.users.get('uid_dual')?.stripeCustomerIdLive, undefined);

      const dualLiveCheckout = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-checkout-session',
        {
          headers: { Authorization: 'Bearer token_dual' },
          body: { product: 'premium' },
        }
      );
      assert.equal(dualLiveCheckout.status, 200);
      assert.equal(createdLiveKeys[0], 'finantool_customer_live_uid_dual');
      assert.equal(sharedStore.users.get('uid_dual')?.stripeCustomerIdLive, 'cus_live_iso_1');
      // TEST customer was NOT overwritten
      assert.equal(sharedStore.users.get('uid_dual')?.stripeCustomerIdTest, 'cus_test_iso_1');

      // 13b. Customer Portal uses mode-specific customer in each environment
      const dualTestPortal = await jsonRequest(
        dualTestUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer token_dual' }, body: {} }
      );
      assert.equal(dualTestPortal.status, 200);
      assert.equal(portalCallsTest[0], 'cus_test_iso_1');

      const dualLivePortal = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer token_dual' }, body: {} }
      );
      assert.equal(dualLivePortal.status, 200);
      assert.equal(portalCallsLive[0], 'cus_live_iso_1');

      // Reject client-supplied stripeCustomerIdLive / stripeCustomerIdTest in Portal
      const untrustedPortalField = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-portal-session',
        {
          headers: { Authorization: 'Bearer token_dual' },
          body: { stripeCustomerIdLive: 'cus_hijack' },
        }
      );
      assert.equal(untrustedPortalField.status, 400);
      assert.equal(untrustedPortalField.body.code, 'UNTRUSTED_CUSTOMER_ID');

      // 13c. Legacy user with ONLY stripeCustomerId (from TEST):
      // In LIVE Portal -> returns clear 400 STRIPE_CUSTOMER_NOT_FOUND (does NOT reuse TEST customer!)
      const legacyTestInLivePortal = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer token_legacy_test_only' }, body: {} }
      );
      assert.equal(legacyTestInLivePortal.status, 400);
      assert.equal(legacyTestInLivePortal.body.code, 'STRIPE_CUSTOMER_NOT_FOUND');

      // In LIVE Checkout -> creates a brand-new LIVE customer in stripeCustomerIdLive without overwriting legacy stripeCustomerId
      const legacyTestInLiveCheckout = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-checkout-session',
        {
          headers: { Authorization: 'Bearer token_legacy_test_only' },
          body: { product: 'kit' },
        }
      );
      assert.equal(legacyTestInLiveCheckout.status, 200);
      assert.equal(
        sharedStore.users.get('uid_legacy_test_only')?.stripeCustomerIdLive,
        'cus_live_iso_2'
      );
      assert.equal(
        sharedStore.users.get('uid_legacy_test_only')?.stripeCustomerId,
        'cus_legacy_test_999'
      );
      assert.equal(
        createdLiveKeys[1],
        'finantool_customer_live_uid_legacy_test_only'
      );

      // In TEST Portal -> legacy TEST customer is verified and adopted into stripeCustomerIdTest cleanly
      const legacyTestInTestPortal = await jsonRequest(
        dualTestUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer token_legacy_test_only' }, body: {} }
      );
      assert.equal(legacyTestInTestPortal.status, 200);
      assert.equal(portalCallsTest[1], 'cus_legacy_test_999');
      assert.equal(
        sharedStore.users.get('uid_legacy_test_only')?.stripeCustomerIdTest,
        'cus_legacy_test_999'
      );
      // LIVE customer stayed untouched
      assert.equal(
        sharedStore.users.get('uid_legacy_test_only')?.stripeCustomerIdLive,
        'cus_live_iso_2'
      );

      // 13d. Legacy user with ONLY stripeCustomerId that DOES exist in LIVE:
      // LIVE Portal verifies existence in LIVE, backfills stripeCustomerIdLive, and succeeds
      const legacyLiveInLivePortal = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer token_legacy_live_ok' }, body: {} }
      );
      assert.equal(legacyLiveInLivePortal.status, 200);
      assert.equal(portalCallsLive[1], 'cus_legacy_live_888');
      assert.equal(
        sharedStore.users.get('uid_legacy_live_ok')?.stripeCustomerIdLive,
        'cus_legacy_live_888'
      );

      // Next LIVE Premium Checkout checks subscriptions exclusively on the LIVE customer
      const legacyLiveCheckout = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/create-checkout-session',
        {
          headers: { Authorization: 'Bearer token_legacy_live_ok' },
          body: { product: 'premium' },
        }
      );
      assert.equal(legacyLiveCheckout.status, 200);
      assert.equal(checkoutSubChecksLive.includes('cus_legacy_live_888'), true);

      // 13e. Webhooks lookup by mode-specific customer ID (without metadata.firebaseUid) and never overwrite opposite mode
      const liveSubWithoutUidRaw = JSON.stringify({
        id: 'evt_live_sub_lookup_by_cus',
        object: 'event',
        type: 'customer.subscription.created',
        livemode: true,
        created: 6000,
        data: {
          object: {
            id: 'sub_live_dual_1',
            object: 'subscription',
            customer: 'cus_live_iso_1',
            status: 'active',
            cancel_at_period_end: false,
            metadata: {},
            items: { data: [{ current_period_end: 1805000000 }] },
          },
        },
      });
      const liveSubSig = Stripe.webhooks.generateTestHeaderString({
        payload: liveSubWithoutUidRaw,
        secret: 'whsec_live_dual_isolation',
      });
      const liveSubRes = await jsonRequest(
        dualLiveUrl,
        'POST',
        '/api/stripe/webhook',
        {
          headers: {
            'Content-Type': 'application/json',
            'stripe-signature': liveSubSig,
          },
          rawBody: liveSubWithoutUidRaw,
        }
      );
      assert.equal(liveSubRes.status, 200);
      assert.equal(sharedStore.users.get('uid_dual')?.plan, 'premium');
      assert.equal(sharedStore.users.get('uid_dual')?.stripeCustomerIdLive, 'cus_live_iso_1');
      assert.equal(sharedStore.users.get('uid_dual')?.stripeCustomerIdTest, 'cus_test_iso_1');

      // TEST webhook targeting a LIVE customer ID (without uid) does NOT match or mutate LIVE user!
      const testCrossEnvRaw = JSON.stringify({
        id: 'evt_test_cross_customer_no_match',
        object: 'event',
        type: 'customer.subscription.deleted',
        livemode: false,
        created: 6010,
        data: {
          object: {
            id: 'sub_live_dual_1',
            object: 'subscription',
            customer: 'cus_live_iso_1',
            status: 'canceled',
            metadata: {},
          },
        },
      });
      const testCrossSig = Stripe.webhooks.generateTestHeaderString({
        payload: testCrossEnvRaw,
        secret: 'whsec_test_dual_isolation',
      });
      const testCrossRes = await jsonRequest(
        dualTestUrl,
        'POST',
        '/api/stripe/webhook',
        {
          headers: {
            'Content-Type': 'application/json',
            'stripe-signature': testCrossSig,
          },
          rawBody: testCrossEnvRaw,
        }
      );
      assert.equal(testCrossRes.status, 200);
      // uid_dual remained active Premium because cus_live_iso_1 is NOT a TEST customer
      assert.equal(sharedStore.users.get('uid_dual')?.plan, 'premium');
      assert.equal(sharedStore.users.get('uid_dual')?.subscriptionStatus, 'active');

      // 13f. Entitlements & assistantPlan recognize mode-specific customers & legacy compatibility
      const entLiveModeWithTestOnly = resolveServerEntitlementsFromUserData(
        'u_test_only',
        { stripeCustomerIdTest: 'cus_test_1' },
        Date.now(),
        'live'
      );
      assert.equal(entLiveModeWithTestOnly.hasBillingCustomer, false);

      const entLiveModeWithLive = resolveServerEntitlementsFromUserData(
        'u_live_ok',
        { stripeCustomerIdLive: 'cus_live_1' },
        Date.now(),
        'live'
      );
      assert.equal(entLiveModeWithLive.hasBillingCustomer, true);

      const entTestModeWithTest = resolveServerEntitlementsFromUserData(
        'u_test_ok',
        { stripeCustomerIdTest: 'cus_test_1' },
        Date.now(),
        'test'
      );
      assert.equal(entTestModeWithTest.hasBillingCustomer, true);

      const entLegacyOnly = resolveServerEntitlementsFromUserData(
        'u_legacy_only',
        { stripeCustomerId: 'cus_legacy_1' },
        Date.now(),
        'live'
      );
      assert.equal(entLegacyOnly.hasBillingCustomer, true);

      const entLegacyMarkedAsTest = resolveServerEntitlementsFromUserData(
        'u_legacy_is_test',
        { stripeCustomerId: 'cus_legacy_1', stripeCustomerIdTest: 'cus_legacy_1' },
        Date.now(),
        'live'
      );
      assert.equal(entLegacyMarkedAsTest.hasBillingCustomer, false);

      const assistantLiveHint = resolveAuthoritativeAssistantEntitlements('u_live_ok', {
        stripeCustomerIdLive: 'cus_live_1',
        plan: 'premium',
        subscriptionStatus: 'active',
      });
      assert.equal(assistantLiveHint.billingProvider, 'stripe');
      assert.equal(assistantLiveHint.planTier, 'PREMIUM');

      // 13g. Safe Stripe error logging redacts secrets
      const redactedLog = formatSafeStripeErrorForLog({
        type: 'StripeAuthenticationError',
        code: 'api_key_expired',
        statusCode: 401,
        requestId: 'req_123',
        param: 'customer',
        message: 'Invalid API Key provided: sk_live_SECRET123456789 and whsec_TOPSECRET999',
      });
      assert.equal(redactedLog.code, 'api_key_expired');
      assert.equal(redactedLog.requestId, 'req_123');
      assert.ok(!redactedLog.message.includes('sk_live_SECRET123456789'));
      assert.ok(!redactedLog.message.includes('whsec_TOPSECRET999'));
      assert.ok(redactedLog.message.includes('[REDACTED_STRIPE_KEY]'));
    } finally {
      await new Promise<void>((r) => dualTestServer.close(() => r()));
      await new Promise<void>((r) => dualLiveServer.close(() => r()));
    }
  }

  // 14. LIVE Customer Recovery, Stale Customer Self-Healing & Full LIVE Subscription Lifecycle
  {
    const recStore = new InMemoryBillingStore();
    recStore.seedUser('uid_rec_sub', {
      email: 'rec_sub@finantool.es',
      plan: 'premium',
      subscriptionStatus: 'active',
      stripeSubscriptionId: 'sub_live_recover_1',
      // stripeCustomerIdLive deliberately missing!
    });
    recStore.seedUser('uid_rec_email', {
      email: 'rec_email@finantool.es',
      plan: 'premium',
      subscriptionStatus: 'active',
      // Both stripeCustomerIdLive and stripeSubscriptionId missing!
    });
    recStore.seedUser('uid_rec_stale', {
      email: 'rec_stale@finantool.es',
      stripeCustomerIdLive: 'cus_live_deleted_999',
      plan: 'premium',
      subscriptionStatus: 'active',
    });
    recStore.seedUser('uid_rec_test_only_active', {
      email: 'test_only_active@finantool.es',
      stripeCustomerIdTest: 'cus_test_old_1',
      plan: 'premium',
      subscriptionStatus: 'active',
    });
    recStore.seedUser('uid_rec_none', {
      email: 'none@finantool.es',
      plan: 'free',
      subscriptionStatus: 'none',
    });

    const recLiveConfig: StripeServerConfig = {
      enabled: true,
      mode: 'live',
      secretKey: 'sk_live_recovery_test_only',
      webhookSecret: 'whsec_live_recovery_test_only',
      priceIdPremium: 'price_1UpWm2Jhtc1466YCLS3ESv4H',
      priceIdKit: 'price_1UpWm2Jhtc1466YCx87uThBl',
      appOrigin: 'https://finantool.ai.studio',
    };

    const recPortalCustomers: string[] = [];
    const recCreatedCustomers: string[] = [];
    const recCheckoutCustomers: string[] = [];

    const recLiveStripe: StripeCheckoutApiClient = {
      customers: {
        async create(params) {
          const id = `cus_live_new_${recCreatedCustomers.length + 1}`;
          recCreatedCustomers.push(`${id}:${params.metadata?.firebaseUid ?? ''}`);
          return { id };
        },
        async retrieve(id) {
          if (id === 'cus_live_deleted_999') {
            const err = new Error('No such customer: cus_live_deleted_999') as Error & {
              code?: string;
              statusCode?: number;
              param?: string;
            };
            err.code = 'resource_missing';
            err.statusCode = 404;
            err.param = 'id';
            throw err;
          }
          if (id === 'cus_live_from_sub_1') {
            return {
              id,
              livemode: true,
              deleted: false,
              email: 'rec_sub@finantool.es',
              metadata: { firebaseUid: 'uid_rec_sub' },
            };
          }
          if (id === 'cus_live_healed_1') {
            return {
              id,
              livemode: true,
              deleted: false,
              email: 'rec_stale@finantool.es',
              metadata: { firebaseUid: 'uid_rec_stale' },
            };
          }
          return { id, livemode: true, deleted: false };
        },
        async search({ query }) {
          if (query.includes('uid_rec_stale')) {
            return {
              data: [
                {
                  id: 'cus_live_healed_1',
                  livemode: true,
                  deleted: false,
                  email: 'rec_stale@finantool.es',
                  metadata: { firebaseUid: 'uid_rec_stale' },
                },
              ],
            };
          }
          return { data: [] };
        },
        async list({ email }) {
          if (email === 'rec_email@finantool.es') {
            return {
              data: [
                // Must ignore another user's firebaseUid!
                {
                  id: 'cus_live_other_user',
                  livemode: true,
                  deleted: false,
                  email: 'rec_email@finantool.es',
                  metadata: { firebaseUid: 'uid_someone_else' },
                },
                // Must ignore TEST customer!
                {
                  id: 'cus_test_wrong_env',
                  livemode: false,
                  deleted: false,
                  email: 'rec_email@finantool.es',
                  metadata: {} as Record<string, string>,
                },
                // Valid LIVE customer with active subscription
                {
                  id: 'cus_live_email_match_active',
                  livemode: true,
                  deleted: false,
                  email: 'rec_email@finantool.es',
                  metadata: {} as Record<string, string>,
                },
              ],
            };
          }
          return { data: [] };
        },
      },
      subscriptions: {
        async retrieve(id) {
          if (id === 'sub_live_recover_1') {
            return {
              id,
              customer: 'cus_live_from_sub_1',
              status: 'active',
              livemode: true,
              metadata: { firebaseUid: 'uid_rec_sub', product: 'premium' },
            };
          }
          throw Object.assign(new Error('No such subscription'), {
            code: 'resource_missing',
            statusCode: 404,
          });
        },
        async list({ customer }) {
          if (customer === 'cus_live_email_match_active') {
            return { data: [{ id: 'sub_live_email_1', status: 'active' }] };
          }
          return { data: [] };
        },
      },
      checkout: {
        sessions: {
          async create(params) {
            recCheckoutCustomers.push(String(params.customer));
            return {
              id: `cs_live_rec_${recCheckoutCustomers.length}`,
              url: `https://checkout.stripe.com/c/pay/cs_live_rec_${recCheckoutCustomers.length}`,
            };
          },
        },
      },
      billingPortal: {
        sessions: {
          async create(params) {
            recPortalCustomers.push(params.customer);
            return { url: `https://billing.stripe.com/p/session/live_${params.customer}` };
          },
        },
      },
    };

    const recVerifyToken = async (token: string) => {
      const map: Record<string, { uid: string; email: string }> = {
        tok_rec_sub: { uid: 'uid_rec_sub', email: 'rec_sub@finantool.es' },
        tok_rec_email: { uid: 'uid_rec_email', email: 'rec_email@finantool.es' },
        tok_rec_stale: { uid: 'uid_rec_stale', email: 'rec_stale@finantool.es' },
        tok_rec_test_only_active: {
          uid: 'uid_rec_test_only_active',
          email: 'test_only_active@finantool.es',
        },
        tok_rec_none: { uid: 'uid_rec_none', email: 'none@finantool.es' },
      };
      const entry = map[token];
      if (!entry) throw new Error('Invalid token');
      return { uid: entry.uid, email: entry.email, emailVerified: true };
    };

    const recLiveSdk = new Stripe('sk_live_rec_webhook_helper');
    const { app: recApp } = await createApp({
      production: true,
      distDir: path.resolve(process.cwd(), 'dist'),
      stripeDeps: {
        verifyToken: recVerifyToken,
        store: recStore,
        isStripeDisabled: () => false,
        getStripe: () => ({ stripe: recLiveStripe, config: recLiveConfig }),
      },
      stripeWebhookDeps: {
        store: recStore,
        isStripeDisabled: () => false,
        getWebhookConfig: () => ({
          stripe: recLiveSdk,
          webhookSecret: 'whsec_live_recovery_test_only',
          mode: 'live',
        }),
      },
    });

    const recServer = http.createServer(recApp);
    await new Promise<void>((r) => recServer.listen(0, '127.0.0.1', r));
    const recAddr = recServer.address();
    assert.ok(recAddr && typeof recAddr === 'object');
    const recUrl = `http://127.0.0.1:${recAddr.port}`;

    try {
      // 14a. Portal recovers LIVE customer via stripeSubscriptionId and backfills stripeCustomerIdLive
      const portalFromSub = await jsonRequest(
        recUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer tok_rec_sub' }, body: {} }
      );
      assert.equal(portalFromSub.status, 200);
      assert.equal(recPortalCustomers[0], 'cus_live_from_sub_1');
      assert.equal(
        recStore.users.get('uid_rec_sub')?.stripeCustomerIdLive,
        'cus_live_from_sub_1'
      );

      // 14b. Portal recovers LIVE customer via verified email list, rejecting TEST & other-uid customers
      const portalFromEmail = await jsonRequest(
        recUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer tok_rec_email' }, body: {} }
      );
      assert.equal(portalFromEmail.status, 200);
      assert.equal(recPortalCustomers[1], 'cus_live_email_match_active');
      assert.equal(
        recStore.users.get('uid_rec_email')?.stripeCustomerIdLive,
        'cus_live_email_match_active'
      );

      // 14c. Stale/deleted stripeCustomerIdLive self-heals via customers.search without dead-ending
      const portalHealed = await jsonRequest(
        recUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer tok_rec_stale' }, body: {} }
      );
      assert.equal(portalHealed.status, 200);
      assert.equal(recPortalCustomers[2], 'cus_live_healed_1');
      assert.equal(
        recStore.users.get('uid_rec_stale')?.stripeCustomerIdLive,
        'cus_live_healed_1'
      );

      // 14d. Truly missing customer returns structured 400 with action='subscribe_premium'
      const portalNone = await jsonRequest(
        recUrl,
        'POST',
        '/api/stripe/create-portal-session',
        { headers: { Authorization: 'Bearer tok_rec_none' }, body: {} }
      );
      assert.equal(portalNone.status, 400);
      assert.equal(portalNone.body.code, 'STRIPE_CUSTOMER_NOT_FOUND');
      assert.equal(portalNone.body.action, 'subscribe_premium');

      // 14e. User with TEST-only subscription status in Firestore is NOT falsely blocked from LIVE Premium Checkout
      const liveCheckoutDespiteTestState = await jsonRequest(
        recUrl,
        'POST',
        '/api/stripe/create-checkout-session',
        {
          headers: { Authorization: 'Bearer tok_rec_test_only_active' },
          body: { product: 'premium' },
        }
      );
      assert.equal(liveCheckoutDespiteTestState.status, 200);
      assert.equal(
        recStore.users.get('uid_rec_test_only_active')?.stripeCustomerIdLive,
        'cus_live_new_1'
      );
      assert.equal(
        recStore.users.get('uid_rec_test_only_active')?.stripeCustomerIdTest,
        'cus_test_old_1'
      );

      // Full LIVE cancellation webhook revokes Premium while keeping stripeCustomerIdLive intact
      const cancelRaw = JSON.stringify({
        id: 'evt_live_rec_cancel_1',
        object: 'event',
        type: 'customer.subscription.deleted',
        livemode: true,
        created: 7000,
        data: {
          object: {
            id: 'sub_live_recover_1',
            object: 'subscription',
            customer: 'cus_live_from_sub_1',
            status: 'canceled',
            metadata: { firebaseUid: 'uid_rec_sub' },
          },
        },
      });
      const cancelSig = Stripe.webhooks.generateTestHeaderString({
        payload: cancelRaw,
        secret: 'whsec_live_recovery_test_only',
      });
      const cancelRes = await jsonRequest(recUrl, 'POST', '/api/stripe/webhook', {
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': cancelSig,
        },
        rawBody: cancelRaw,
      });
      assert.equal(cancelRes.status, 200);
      assert.equal(recStore.users.get('uid_rec_sub')?.plan, 'free');
      assert.equal(recStore.users.get('uid_rec_sub')?.subscriptionStatus, 'canceled');
      assert.equal(
        recStore.users.get('uid_rec_sub')?.stripeCustomerIdLive,
        'cus_live_from_sub_1'
      );
    } finally {
      await new Promise<void>((r) => recServer.close(() => r()));
    }
  }

  console.log('STRIPE_BILLING_BACKEND_TESTS_PASSED');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('STRIPE_BILLING_BACKEND_TESTS_FAILED:', err);
    process.exit(1);
  });
