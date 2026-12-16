import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import Stripe from 'stripe';
import { createApp } from '../../server.ts';
import {
  resolveServerEntitlementsFromUserData,
  type ServerStripeUserProfileFields,
} from './firebaseAdmin.ts';
import {
  buildStripeReturnUrls,
  getStripeServerConfig,
  getStripeWebhookConfig,
  isLiveStripeKey,
  resolveCatalogItem,
  resolveSafeAppOrigin,
  StripeConfigError,
  type StripeServerConfig,
} from './stripeClient.ts';
import type {
  StripeCheckoutApiClient,
  StripeUserStore,
} from './stripeRoutes.ts';
import type {
  PurchaseRecordWrite,
  StripeWebhookStore,
  WebhookTransactionContext,
} from './stripeWebhook.ts';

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
    email: string | null
  ): Promise<string> {
    const existing = this.users.get(uid);
    if (existing?.stripeCustomerId) {
      return existing.stripeCustomerId;
    }
    this.users.set(uid, {
      plan: 'free',
      subscriptionStatus: 'none',
      hasPurchasedKit: false,
      ...(existing ?? {}),
      uid,
      email: existing?.email ?? email ?? '',
      stripeCustomerId,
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

      findUserByStripeCustomerId: async (customerId: string) => {
        for (const [uid, user] of this.users.entries()) {
          if (user.stripeCustomerId === customerId) {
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
          return {
            id: `cs_test_${capturedCheckoutParams.length}`,
            url: `https://checkout.stripe.com/c/pay/cs_test_${capturedCheckoutParams.length}`,
          };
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
    if (token === 'token_unverified') {
      return {
        uid: 'uid_unverified',
        email: 'unverified@finantool.es',
        emailVerified: false,
      };
    }
    throw new Error('Invalid Firebase ID token');
  };

  const { app } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    accountDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: async (uid: string) =>
        resolveServerEntitlementsFromUserData(
          uid,
          (await store.getUserProfile(uid)) as Record<string, unknown> | undefined
        ),
    },
    stripeDeps: {
      verifyToken: verifyTokenMock,
      getStripe: () => ({
        stripe: mockStripeCheckoutClient,
        config: testConfig,
      }),
      store,
    },
    stripeWebhookDeps: {
      getWebhookConfig: () => ({
        stripe: stripeWebhookSdk,
        webhookSecret,
      }),
      store,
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
      store.users.get('uid_verified')?.stripeCustomerId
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
          customer: store.users.get('uid_verified')?.stripeCustomerId,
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
    const cusVerified = store.users.get('uid_verified')!.stripeCustomerId!;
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

  console.log('STRIPE_BILLING_BACKEND_TESTS_PASSED');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('STRIPE_BILLING_BACKEND_TESTS_FAILED:', err);
    process.exit(1);
  });
