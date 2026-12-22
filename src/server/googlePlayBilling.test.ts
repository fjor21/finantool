import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { createApp } from '../../server.ts';
import {
  ANDROID_FIREBASE_TARGET,
  resolveFirebaseTargetConfig,
} from './firebaseAdmin.ts';
import { createFirestoreAiStore } from './ai/aiStore.ts';
import {
  DEFAULT_GOOGLE_PLAY_PACKAGE_NAME,
  GOOGLE_PLAY_CATALOG,
  GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
  GOOGLE_PLAY_RTDN_TYPES,
  GooglePlayApiError,
  GooglePlayValidationError,
  hashFirebaseUid,
  hashPurchaseToken,
  resolveGooglePlayConfig,
  type GooglePlayDeveloperApiClient,
  type GooglePlayServerConfig,
  type GooglePlaySubscriptionPurchaseV2,
} from './googlePlayClient.ts';
import {
  createFirestoreGooglePlayStore,
} from './googlePlayStore.ts';

/**
 * In-memory transactional Firestore mock supporting nested collections and
 * FieldValue.serverTimestamp() sentinel resolution so real store transactions
 * run end-to-end without cloud calls.
 */
function createInMemoryFirestoreMock(): {
  db: Firestore;
  docs: Map<string, Record<string, unknown>>;
} {
  const docs = new Map<string, Record<string, unknown>>();

  function cloneVal(v: unknown): unknown {
    if (v instanceof Timestamp) return v;
    if (Array.isArray(v)) return v.map(cloneVal);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        out[k] = cloneVal(val);
      }
      return out;
    }
    return v;
  }

  function applyServerValues(obj: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (
        v === FieldValue.serverTimestamp() ||
        (v && typeof v === 'object' && v.constructor?.name === 'ServerTimestampTransform')
      ) {
        out[k] = Timestamp.fromMillis(Date.now());
      } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp)) {
        out[k] = applyServerValues(v as Record<string, unknown>);
      } else {
        out[k] = cloneVal(v);
      }
    }
    return out;
  }

  function makeDocRef(docPath: string): any {
    return {
      path: docPath,
      id: docPath.split('/').pop()!,
      collection(subName: string) {
        return makeCollectionRef(`${docPath}/${subName}`);
      },
      async get() {
        const existing = docs.get(docPath);
        return {
          exists: existing !== undefined,
          data: () => (existing ? cloneVal(existing) : undefined),
        };
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        const resolved = applyServerValues(data);
        if (opts?.merge && docs.has(docPath)) {
          docs.set(docPath, { ...(docs.get(docPath) as Record<string, unknown>), ...resolved });
        } else {
          docs.set(docPath, resolved);
        }
      },
      async update(data: Record<string, unknown>) {
        if (!docs.has(docPath)) {
          throw new Error(`NOT_FOUND: ${docPath}`);
        }
        const resolved = applyServerValues(data);
        docs.set(docPath, { ...(docs.get(docPath) as Record<string, unknown>), ...resolved });
      },
    };
  }

  function makeCollectionRef(colPath: string): any {
    return {
      doc(docId: string) {
        return makeDocRef(`${colPath}/${docId}`);
      },
    };
  }

  let txQueue: Promise<unknown> = Promise.resolve();

  const db = {
    collection(colName: string) {
      return makeCollectionRef(colName);
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const run = async () => {
        const tx = {
          async get(ref: any) {
            return ref.get();
          },
          set(ref: any, data: Record<string, unknown>, opts?: { merge?: boolean }) {
            const resolved = applyServerValues(data);
            if (opts?.merge && docs.has(ref.path)) {
              docs.set(ref.path, { ...(docs.get(ref.path) as Record<string, unknown>), ...resolved });
            } else {
              docs.set(ref.path, resolved);
            }
            return tx;
          },
          update(ref: any, data: Record<string, unknown>) {
            if (!docs.has(ref.path)) {
              throw new Error(`NOT_FOUND: ${ref.path}`);
            }
            const resolved = applyServerValues(data);
            docs.set(ref.path, { ...(docs.get(ref.path) as Record<string, unknown>), ...resolved });
            return tx;
          },
        };
        return fn(tx);
      };

      const next = txQueue.then(run, run);
      txQueue = next.catch(() => undefined);
      return next;
    },
  } as unknown as Firestore;

  return { db, docs };
}

async function jsonRequest(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: {
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

function encodeRtdnBody(
  messageId: string,
  payload: Record<string, unknown>
): Record<string, unknown> {
  return {
    message: {
      messageId,
      publishTime: '2026-12-22T10:00:00.000Z',
      data: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64'),
    },
    subscription: 'projects/gen-lang-client-0722426543/subscriptions/play-rtdn-push',
  };
}

async function run() {
  // 1. Validate Android target isolation & catalog/config constants
  const androidTarget = resolveFirebaseTargetConfig({
    FIREBASE_TARGET: 'android',
    VITE_FIREBASE_PROJECT_ID: 'canvas-smile-8vg3r',
    VITE_FIREBASE_DATABASE_ID: 'ai-studio-finantool-ed3fd040-1212-4181-9736-de5c621d3534',
  });
  assert.equal(androidTarget.target, 'android');
  assert.equal(androidTarget.projectId, ANDROID_FIREBASE_TARGET.projectId);
  assert.equal(
    androidTarget.firestoreDatabaseId,
    ANDROID_FIREBASE_TARGET.firestoreDatabaseId
  );

  assert.equal(GOOGLE_PLAY_CATALOG.monthly.displayPriceEur, 7.99);
  assert.equal(GOOGLE_PLAY_CATALOG.annual.displayPriceEur, 59.99);
  assert.equal(GOOGLE_PLAY_PREMIUM_PRODUCT_ID, 'finantool_premium');

  const gpConfig: GooglePlayServerConfig = resolveGooglePlayConfig({
    GOOGLE_PLAY_PACKAGE_NAME: DEFAULT_GOOGLE_PLAY_PACKAGE_NAME,
    GOOGLE_PLAY_PUBSUB_AUDIENCE:
      'https://finantool-android-staging.run.app/api/v1/billing/google-play/rtdn',
    GOOGLE_PLAY_PUBSUB_SA_EMAIL:
      'pubsub-invoker@gen-lang-client-0722426543.iam.gserviceaccount.com',
  });
  assert.equal(gpConfig.packageName, 'com.aistudio.finantool.kxrvpm');

  // Capture logs to ensure raw purchaseTokens are NEVER logged
  const capturedLogs: string[] = [];
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  console.info = (...args: unknown[]) => capturedLogs.push(args.map(String).join(' '));
  console.warn = (...args: unknown[]) => capturedLogs.push(args.map(String).join(' '));
  console.error = (...args: unknown[]) => capturedLogs.push(args.map(String).join(' '));

  let simulatedNowMs = Date.parse('2026-12-22T12:00:00.000Z');
  const { db, docs } = createInMemoryFirestoreMock();
  const googlePlayStore = createFirestoreGooglePlayStore(() => db);
  const aiStore = createFirestoreAiStore(() => db);

  // Seed user Alice with existing profile + accepted AI consent (must be preserved!)
  docs.set('users/uid_alice', {
    uid: 'uid_alice',
    email: 'alice@finantool.es',
    displayName: 'Alicia',
    plan: 'free',
    planTier: 'FREE',
    subscriptionStatus: 'none',
    hasPurchasedKit: false,
    aiConsent: {
      accepted: true,
      policyVersion: 'v1',
      updatedAt: '2026-12-22T09:00:00.000Z',
    },
    createdAt: Timestamp.fromMillis(simulatedNowMs - 86400_000),
    updatedAt: Timestamp.fromMillis(simulatedNowMs - 86400_000),
  });

  // Mock Google Play subscription registry keyed by purchaseToken
  const mockPlayDb = new Map<string, GooglePlaySubscriptionPurchaseV2>();
  let getCalls = 0;
  let ackCalls = 0;
  let forcedApiError: Error | null = null;
  let forcedAckError: Error | null = null;
  let getDelayResolver: ((purchaseToken: string) => Promise<void>) | null = null;

  const mockApiClient: GooglePlayDeveloperApiClient = {
    async getSubscriptionPurchaseV2({ packageName, purchaseToken }) {
      getCalls += 1;
      assert.equal(packageName, 'com.aistudio.finantool.kxrvpm');
      if (getDelayResolver) {
        await getDelayResolver(purchaseToken);
      }
      if (forcedApiError) {
        throw forcedApiError;
      }
      const sub = mockPlayDb.get(purchaseToken);
      if (!sub) {
        throw new GooglePlayApiError(
          'GOOGLE_PLAY_PURCHASE_NOT_FOUND',
          'La compra indicada no existe en Google Play.',
          404,
          404
        );
      }
      return structuredClone(sub);
    },
    async acknowledgeSubscription({ packageName, subscriptionId, purchaseToken }) {
      ackCalls += 1;
      assert.equal(packageName, 'com.aistudio.finantool.kxrvpm');
      assert.equal(subscriptionId, 'finantool_premium');
      if (forcedApiError) {
        throw forcedApiError;
      }
      if (forcedAckError) {
        throw forcedAckError;
      }
      const sub = mockPlayDb.get(purchaseToken);
      if (!sub) {
        throw new GooglePlayApiError(
          'GOOGLE_PLAY_PURCHASE_NOT_FOUND',
          'No encontrada.',
          404,
          404
        );
      }
      sub.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
    },
  };

  const verifyTokenMock = async (token: string) => {
    if (token === 'id_alice') {
      return { uid: 'uid_alice', email: 'alice@finantool.es', emailVerified: true };
    }
    if (token === 'id_bob') {
      return { uid: 'uid_bob', email: 'bob@finantool.es', emailVerified: true };
    }
    if (token === 'id_unverified') {
      return { uid: 'uid_unverified', email: 'unverified@finantool.es', emailVerified: false };
    }
    if (token === 'id_newuser') {
      return { uid: 'uid_newuser', email: 'nuevo@finantool.es', emailVerified: true };
    }
    if (token === 'id_carol') {
      return { uid: 'uid_carol', email: 'carol@finantool.es', emailVerified: true };
    }
    if (token === 'id_dave') {
      return { uid: 'uid_dave', email: 'dave@finantool.es', emailVerified: true };
    }
    if (token === 'id_eve') {
      return { uid: 'uid_eve', email: 'eve@finantool.es', emailVerified: true };
    }
    if (token === 'id_rest_m') {
      return { uid: 'uid_rest_m', email: 'restm@finantool.es', emailVerified: true };
    }
    if (token === 'id_rest_a') {
      return { uid: 'uid_rest_a', email: 'resta@finantool.es', emailVerified: true };
    }
    if (token === 'id_rest_null_m') {
      return { uid: 'uid_rest_null_m', email: 'restnm@finantool.es', emailVerified: true };
    }
    if (token === 'id_rest_null_a') {
      return { uid: 'uid_rest_null_a', email: 'restna@finantool.es', emailVerified: true };
    }
    if (token === 'id_rest_err') {
      return { uid: 'uid_rest_err', email: 'resterr@finantool.es', emailVerified: true };
    }
    throw new Error('Invalid Firebase ID token');
  };

  const verifyAppCheckMock = async (token: string) => {
    if (token === 'valid_android_app_check') {
      return { appId: '1:999:android:finantool_kxrvpm' };
    }
    throw new Error('Invalid App Check');
  };

  const verifyPubSubOidcMock = async ({
    idToken,
    expectedAudience,
    expectedServiceAccountEmail,
  }: {
    idToken: string;
    expectedAudience: string;
    expectedServiceAccountEmail: string;
  }) => {
    if (idToken === 'valid_pubsub_oidc') {
      return {
        email: expectedServiceAccountEmail,
        emailVerified: true,
        audience: expectedAudience,
        issuer: 'https://accounts.google.com',
      };
    }
    if (idToken === 'wrong_sa_oidc') {
      throw new GooglePlayValidationError(
        'RTDN_FORBIDDEN',
        'Cuenta de servicio Pub/Sub no autorizada.',
        403
      );
    }
    throw new GooglePlayValidationError(
      'RTDN_AUTH_INVALID',
      'Token OIDC inválido.',
      401
    );
  };

  const prevStripeEnabled = process.env.STRIPE_ENABLED;
  process.env.STRIPE_ENABLED = 'false';

  const { app } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    accountDeps: {
      verifyToken: verifyTokenMock,
      readEntitlements: (uid) => googlePlayStore.getUserBillingStatus(uid, simulatedNowMs),
    },
    assistantDeps: {
      verifyToken: verifyTokenMock,
      verifyAppCheck: verifyAppCheckMock,
      store: aiStore,
      getConfig: () => ({
        envEnabled: true,
        appCheckEnforced: true,
        allowedAppCheckAppIds: ['1:999:android:finantool_kxrvpm'],
        model: 'gemini-helium',
        limits: {
          maxMessageChars: 1500,
          maxHistoryItems: 6,
          maxHistoryChars: 3000,
          maxContextChars: 4000,
          maxContextKeys: 25,
          maxOutputTokens: 1024,
          maxOutputChars: 3500,
          geminiTimeoutMs: 25000,
        },
      }),
      callGemini: async () => ({
        text: 'Respuesta orientativa simulada de FinanTool.',
        model: 'gemini-helium',
        inputTokens: 100,
        outputTokens: 40,
      }),
      nowFn: () => new Date(simulatedNowMs),
    },
    googlePlayDeps: {
      verifyToken: verifyTokenMock,
      verifyAppCheck: verifyAppCheckMock,
      getAppCheckConfig: () => ({
        appCheckEnforced: true,
        allowedAppCheckAppIds: ['1:999:android:finantool_kxrvpm'],
      }),
      getConfig: () => gpConfig,
      getApiClient: () => mockApiClient,
      verifyPubSubOidc: verifyPubSubOidcMock,
      store: googlePlayStore,
      nowFn: () => new Date(simulatedNowMs),
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const secretTokensUsed: string[] = [];

  try {
    const authHeaders = (idToken: string) => ({
      Authorization: `Bearer ${idToken}`,
      'X-Firebase-AppCheck': 'valid_android_app_check',
    });

    // Security baseline checks: App Check, Auth, Email Verified, Client Claims, Cross-User, Stripe Disabled
    const stripeBlocked = await jsonRequest(
      baseUrl,
      'POST',
      '/api/stripe/create-checkout-session',
      { headers: { Authorization: 'Bearer id_alice' }, body: { product: 'premium' } }
    );
    assert.equal(stripeBlocked.status, 503);
    assert.equal(stripeBlocked.body.code, 'STRIPE_DISABLED');

    const missingAppCheck = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      { headers: { Authorization: 'Bearer id_alice' }, body: {} }
    );
    assert.equal(missingAppCheck.status, 401);
    assert.equal(missingAppCheck.body.code, 'APP_CHECK_MISSING');

    const unverifiedEmailRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_unverified'),
        body: {
          purchaseToken: 'pt_unverified_1234567890',
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(unverifiedEmailRes.status, 403);
    assert.equal(unverifiedEmailRes.body.code, 'EMAIL_NOT_VERIFIED');

    const tamperedClaimRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_alice'),
        body: {
          purchaseToken: 'pt_tampered_1234567890',
          productId: 'finantool_premium',
          basePlanId: 'monthly',
          planTier: 'PREMIUM',
        },
      }
    );
    assert.equal(tamperedClaimRes.status, 403);
    assert.equal(tamperedClaimRes.body.code, 'FORBIDDEN_BILLING_FIELDS');

    const kitRejectedRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_alice'),
        body: {
          purchaseToken: 'pt_kit_12345678901234',
          productId: 'homebuyer_kit',
          basePlanId: 'one_time',
        },
      }
    );
    assert.equal(kitRejectedRes.status, 400);
    assert.equal(kitRejectedRes.body.code, 'INVALID_PRODUCT_ID');

    // Initial FREE billing status + Gemini quota (5 daily queries)
    const freeStatus = await jsonRequest(baseUrl, 'GET', '/api/v1/billing/status', {
      headers: authHeaders('id_alice'),
    });
    assert.equal(freeStatus.status, 200);
    assert.equal(freeStatus.body.planTier, 'FREE');
    assert.equal(freeStatus.body.dailyAiLimit, 5);
    assert.equal(freeStatus.body.hasPremium, false);

    // -----------------------------------------------------------------------
    // Case 1: Active MONTHLY subscription (7.99 EUR/month) + auto acknowledge + Gemini sync
    // -----------------------------------------------------------------------
    const tokenMonthly = 'SECRET_PLAY_TOKEN_MONTHLY_ALICE_0001';
    secretTokensUsed.push(tokenMonthly);
    mockPlayDb.set(tokenMonthly, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      startTime: '2026-12-22T11:55:00.000Z',
      latestOrderId: 'GPA.3300-1111-2222-00001',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-01-22T11:55:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    const verifyMonthly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_alice'),
        body: {
          purchaseToken: tokenMonthly,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(verifyMonthly.status, 200);
    assert.equal(verifyMonthly.body.entitled, true);
    assert.equal(verifyMonthly.body.acknowledged, true);
    assert.equal(verifyMonthly.body.plan, 'premium');
    assert.equal(verifyMonthly.body.planTier, 'PREMIUM');
    assert.equal(verifyMonthly.body.dailyAiLimit, 50);
    assert.equal(verifyMonthly.body.subscriptionStatus, 'active');
    assert.equal(verifyMonthly.body.cancelAtPeriodEnd, false);
    assert.equal(ackCalls, 1);

    // Verify Firestore user doc synchronized WITHOUT overwriting displayName or aiConsent
    const aliceDoc = docs.get('users/uid_alice')!;
    assert.equal(aliceDoc.displayName, 'Alicia');
    assert.equal((aliceDoc.aiConsent as Record<string, unknown>).accepted, true);
    assert.equal(aliceDoc.planTier, 'PREMIUM');
    assert.equal(aliceDoc.plan, 'premium');
    assert.equal(aliceDoc.subscriptionStatus, 'active');
    assert.equal(aliceDoc.currentPeriodEnd, '2027-01-22T11:55:00.000Z');
    assert.equal(aliceDoc.cancelAtPeriodEnd, false);
    assert.deepEqual(aliceDoc.entitlements, {
      propertyComparator: true,
      csvExport: true,
      scenarioHistory: true,
      homebuyerKit: false,
    });
    const storedHash = hashPurchaseToken(tokenMonthly);
    assert.equal(
      (aliceDoc.googlePlaySubscription as Record<string, unknown>).purchaseTokenHash,
      storedHash
    );
    assert.ok(!JSON.stringify(aliceDoc).includes(tokenMonthly));

    // Gemini assistant immediately sees PREMIUM (50/day) and lets Alice chat
    const aiUsageAfterVerify = await jsonRequest(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: authHeaders('id_alice'),
    });
    assert.equal(aiUsageAfterVerify.status, 200);
    assert.equal(aiUsageAfterVerify.body.planTier, 'PREMIUM');
    assert.equal((aiUsageAfterVerify.body.usage as Record<string, unknown>).dailyLimit, 50);

    const aiChatRes = await jsonRequest(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: authHeaders('id_alice'),
      body: {
        message: '¿Qué cuota mensual tendría una hipoteca de 180.000 EUR a 30 años?',
        requestId: 'req_play_premium_001',
      },
    });
    assert.equal(aiChatRes.status, 200);
    assert.equal(aiChatRes.body.planTier, 'PREMIUM');
    assert.equal((aiChatRes.body.usage as Record<string, unknown>).dailyLimit, 50);
    assert.equal((aiChatRes.body.usage as Record<string, unknown>).usedToday, 1);

    // /api/v1/billing/status and /api/account/entitlements agree with Gemini
    const statusAfterVerify = await jsonRequest(baseUrl, 'GET', '/api/v1/billing/status', {
      headers: authHeaders('id_alice'),
    });
    assert.equal(statusAfterVerify.status, 200);
    assert.equal(statusAfterVerify.body.planTier, 'PREMIUM');
    assert.equal(statusAfterVerify.body.dailyAiLimit, 50);

    const accountEntRes = await jsonRequest(baseUrl, 'GET', '/api/account/entitlements', {
      headers: { Authorization: 'Bearer id_alice' },
    });
    assert.equal(accountEntRes.status, 200);
    assert.equal(accountEntRes.body.plan, 'premium');
    assert.equal(accountEntRes.body.planTier, 'PREMIUM');
    assert.equal(accountEntRes.body.dailyAiLimit, 50);

    // -----------------------------------------------------------------------
    // Case 2: Retry verification (idempotent - does NOT call acknowledge twice)
    // -----------------------------------------------------------------------
    const retryMonthly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_alice'),
        body: {
          purchaseToken: tokenMonthly,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(retryMonthly.status, 200);
    assert.equal(retryMonthly.body.acknowledged, true);
    assert.equal(ackCalls, 1);

    // -----------------------------------------------------------------------
    // Case 3: Token owned by another user (Bob tries Alice's token -> 409 Conflict)
    // -----------------------------------------------------------------------
    const prevAckCalls = ackCalls;
    const hijackRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_bob'),
        body: {
          purchaseToken: tokenMonthly,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(hijackRes.status, 409);
    assert.equal(hijackRes.body.code, 'PURCHASE_TOKEN_OWNED_BY_OTHER_USER');
    assert.equal(ackCalls, prevAckCalls);
    assert.equal(docs.get('users/uid_bob'), undefined);

    // -----------------------------------------------------------------------
    // Case 4: Active ANNUAL subscription (59.99 EUR/year) for Bob + new user creation
    // -----------------------------------------------------------------------
    const tokenAnnual = 'SECRET_PLAY_TOKEN_ANNUAL_BOB_0002';
    secretTokensUsed.push(tokenAnnual);
    mockPlayDb.set(tokenAnnual, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      startTime: '2026-12-22T12:00:00.000Z',
      latestOrderId: 'GPA.3300-2222-3333-00002',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T12:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    const verifyAnnual = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_bob'),
        body: {
          purchaseToken: tokenAnnual,
          productId: 'finantool_premium',
          basePlanId: 'annual',
        },
      }
    );
    assert.equal(verifyAnnual.status, 200);
    assert.equal(verifyAnnual.body.planTier, 'PREMIUM');
    assert.equal(verifyAnnual.body.dailyAiLimit, 50);
    assert.equal(
      ((verifyAnnual.body.googlePlaySubscription as Record<string, unknown>).basePlanId),
      'annual'
    );
    assert.equal(ackCalls, 2);

    // Mismatch basePlanId vs what Google Play actually holds -> 400
    const mismatchPlan = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_bob'),
        body: {
          purchaseToken: tokenAnnual,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(mismatchPlan.status, 400);
    assert.equal(mismatchPlan.body.code, 'BASE_PLAN_MISMATCH');

    // -----------------------------------------------------------------------
    // Case 5: RTDN Authentication & Duplicate Delivery
    // -----------------------------------------------------------------------
    const rtdnUnauth = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        body: encodeRtdnBody('msg_unauth_1', {}),
      }
    );
    assert.equal(rtdnUnauth.status, 401);
    assert.equal(rtdnUnauth.body.code, 'RTDN_AUTH_MISSING');

    const rtdnWrongSa = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer wrong_sa_oidc' },
        body: encodeRtdnBody('msg_wrong_sa', {}),
      }
    );
    assert.equal(rtdnWrongSa.status, 403);
    assert.equal(rtdnWrongSa.body.code, 'RTDN_FORBIDDEN');

    // -----------------------------------------------------------------------
    // Case 6: Grace Period via RTDN (keeps PREMIUM + 50 queries)
    // -----------------------------------------------------------------------
    mockPlayDb.get(tokenMonthly)!.subscriptionState = 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';
    const rtdnGrace = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_grace_1', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(simulatedNowMs + 1000),
          subscriptionNotification: {
            version: '2.0',
            notificationType: GOOGLE_PLAY_RTDN_TYPES.IN_GRACE_PERIOD,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnGrace.status, 200);
    assert.equal(rtdnGrace.body.duplicate, false);
    assert.equal(rtdnGrace.body.planTier, 'PREMIUM');
    assert.equal(rtdnGrace.body.subscriptionStatus, 'grace_period');

    const graceUsage = await jsonRequest(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: authHeaders('id_alice'),
    });
    assert.equal(graceUsage.body.planTier, 'PREMIUM');
    assert.equal((graceUsage.body.usage as Record<string, unknown>).dailyLimit, 50);

    // Duplicate RTDN messageId -> idempotent 200 { duplicate: true }, no extra Google Play API call
    const getCallsBeforeDup = getCalls;
    const rtdnDup = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_grace_1', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            version: '2.0',
            notificationType: GOOGLE_PLAY_RTDN_TYPES.IN_GRACE_PERIOD,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnDup.status, 200);
    assert.equal(rtdnDup.body.duplicate, true);
    assert.equal(getCalls, getCallsBeforeDup);

    // Verify RTDN event TTL timestamp stored in googlePlayEvents/{messageId}
    const storedEventDoc = docs.get('googlePlayEvents/msg_grace_1')!;
    assert.ok(storedEventDoc.expiresAt instanceof Timestamp);

    // -----------------------------------------------------------------------
    // Case 7: Cancellation BEFORE expiration -> keeps PREMIUM until expiryTime
    // -----------------------------------------------------------------------
    const monthlySub = mockPlayDb.get(tokenMonthly)!;
    monthlySub.subscriptionState = 'SUBSCRIPTION_STATE_CANCELED';
    monthlySub.lineItems![0].autoRenewingPlan = { autoRenewEnabled: false };

    const rtdnCanceled = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_canceled_before_exp', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(simulatedNowMs + 2000),
          subscriptionNotification: {
            version: '2.0',
            notificationType: GOOGLE_PLAY_RTDN_TYPES.CANCELED,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnCanceled.status, 200);
    assert.equal(rtdnCanceled.body.planTier, 'PREMIUM');
    assert.equal(rtdnCanceled.body.subscriptionStatus, 'canceled');

    const canceledButValidStatus = await jsonRequest(
      baseUrl,
      'GET',
      '/api/v1/billing/status',
      { headers: authHeaders('id_alice') }
    );
    assert.equal(canceledButValidStatus.body.planTier, 'PREMIUM');
    assert.equal(canceledButValidStatus.body.cancelAtPeriodEnd, true);
    assert.equal(canceledButValidStatus.body.dailyAiLimit, 50);

    // Advance simulated clock past expiryTime -> automatically drops to FREE even before RTDN EXPIRED
    const savedNow = simulatedNowMs;
    simulatedNowMs = Date.parse('2027-02-01T00:00:00.000Z');
    const expiredByClockUsage = await jsonRequest(
      baseUrl,
      'GET',
      '/api/v1/assistant/usage',
      { headers: authHeaders('id_alice') }
    );
    assert.equal(expiredByClockUsage.body.planTier, 'FREE');
    assert.equal((expiredByClockUsage.body.usage as Record<string, unknown>).dailyLimit, 5);
    simulatedNowMs = savedNow;

    // -----------------------------------------------------------------------
    // Case 8: Paused, On Hold (Suspended), Expired, and Revoked (Refunded)
    // -----------------------------------------------------------------------
    // Paused -> FREE
    monthlySub.subscriptionState = 'SUBSCRIPTION_STATE_PAUSED';
    const rtdnPaused = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_paused', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.PAUSED,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnPaused.status, 200);
    assert.equal(rtdnPaused.body.planTier, 'FREE');
    assert.equal(rtdnPaused.body.subscriptionStatus, 'paused');

    // On Hold (Suspended) -> FREE
    monthlySub.subscriptionState = 'SUBSCRIPTION_STATE_ON_HOLD';
    const rtdnOnHold = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_on_hold', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.ON_HOLD,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnOnHold.status, 200);
    assert.equal(rtdnOnHold.body.planTier, 'FREE');
    assert.equal(rtdnOnHold.body.subscriptionStatus, 'on_hold');

    // Recovered & Renewed -> back to PREMIUM (50/day)
    monthlySub.subscriptionState = 'SUBSCRIPTION_STATE_ACTIVE';
    monthlySub.lineItems![0].autoRenewingPlan = { autoRenewEnabled: true };
    monthlySub.lineItems![0].expiryTime = '2027-02-22T11:55:00.000Z';
    const rtdnRecovered = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_recovered', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.RENEWED,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnRecovered.status, 200);
    assert.equal(rtdnRecovered.body.planTier, 'PREMIUM');

    // Refunded / Revoked -> immediately FREE (5/day)
    monthlySub.subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED';
    const rtdnRevoked = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_revoked', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.REVOKED,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnRevoked.status, 200);
    assert.equal(rtdnRevoked.body.planTier, 'FREE');
    assert.equal(rtdnRevoked.body.subscriptionStatus, 'revoked');

    const revokedAiUsage = await jsonRequest(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: authHeaders('id_alice'),
    });
    assert.equal(revokedAiUsage.body.planTier, 'FREE');
    assert.equal((revokedAiUsage.body.usage as Record<string, unknown>).dailyLimit, 5);

    // Explicit EXPIRED state -> FREE
    monthlySub.subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED';
    const rtdnExpired = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_expired', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.EXPIRED,
            purchaseToken: tokenMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnExpired.status, 200);
    assert.equal(rtdnExpired.body.planTier, 'FREE');
    assert.equal(rtdnExpired.body.subscriptionStatus, 'expired');

    // -----------------------------------------------------------------------
    // Case 9: PENDING payment -> NEVER grants Premium and NEVER acknowledges
    // -----------------------------------------------------------------------
    const tokenPending = 'SECRET_PLAY_TOKEN_PENDING_NEWUSER_0003';
    secretTokensUsed.push(tokenPending);
    mockPlayDb.set(tokenPending, {
      subscriptionState: 'SUBSCRIPTION_STATE_PENDING',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-01-22T12:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
        },
      ],
    });
    const ackBeforePending = ackCalls;
    const verifyPending = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_newuser'),
        body: {
          purchaseToken: tokenPending,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(verifyPending.status, 200);
    assert.equal(verifyPending.body.entitled, false);
    assert.equal(verifyPending.body.acknowledged, false);
    assert.equal(verifyPending.body.planTier, 'FREE');
    assert.equal(verifyPending.body.dailyAiLimit, 5);
    assert.equal(verifyPending.body.subscriptionStatus, 'incomplete');
    assert.equal(ackCalls, ackBeforePending);

    // -----------------------------------------------------------------------
    // Case 10: Google Play Developer API errors
    // -----------------------------------------------------------------------
    forcedApiError = new GooglePlayApiError(
      'GOOGLE_PLAY_API_TIMEOUT',
      'Timeout consultando Google Play Developer API.',
      502
    );
    const apiErrRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_newuser'),
        body: {
          purchaseToken: tokenPending,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(apiErrRes.status, 502);
    assert.equal(apiErrRes.body.code, 'GOOGLE_PLAY_API_TIMEOUT');
    forcedApiError = null;

    // -----------------------------------------------------------------------
    // Case 11: Auth consistency across /billing/status, /verify, and /assistant/usage
    // -----------------------------------------------------------------------
    const unverifiedStatus = await jsonRequest(baseUrl, 'GET', '/api/v1/billing/status', {
      headers: authHeaders('id_unverified'),
    });
    assert.equal(unverifiedStatus.status, 200);
    assert.equal(unverifiedStatus.body.emailVerified, false);
    assert.equal(unverifiedStatus.body.planTier, 'FREE');
    assert.equal(unverifiedStatus.body.hasPremium, false);
    assert.equal(
      docs.has(`googlePlayAccounts/${hashFirebaseUid('uid_unverified')}`),
      false
    );

    const unverifiedAiUsage = await jsonRequest(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: authHeaders('id_unverified'),
    });
    assert.equal(unverifiedAiUsage.status, 403);
    assert.equal(unverifiedAiUsage.body.code, 'EMAIL_NOT_VERIFIED');

    // -----------------------------------------------------------------------
    // Case 12: Plan upgrades & downgrades via linkedPurchaseToken (Carol)
    // + Late EXPIRED / CANCELED / REVOKED RTDNs on superseded token MUST NOT revoke PREMIUM
    // -----------------------------------------------------------------------
    const carolHash = hashFirebaseUid('uid_carol');
    const tokenCarolMonthly = 'SECRET_PLAY_TOKEN_CAROL_MONTHLY_01';
    const tokenCarolAnnual = 'SECRET_PLAY_TOKEN_CAROL_ANNUAL_02';
    const tokenCarolMonthlyBack = 'SECRET_PLAY_TOKEN_CAROL_MONTHLY_03';
    secretTokensUsed.push(tokenCarolMonthly, tokenCarolAnnual, tokenCarolMonthlyBack);

    mockPlayDb.set(tokenCarolMonthly, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      startTime: '2026-12-22T12:00:00.000Z',
      latestOrderId: 'GPA.4400-0001',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: carolHash },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-01-22T12:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    const verifyCarolMonthly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_carol'),
        body: {
          purchaseToken: tokenCarolMonthly,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(verifyCarolMonthly.status, 200);
    assert.equal(verifyCarolMonthly.body.planTier, 'PREMIUM');

    // 12.1 Upgrade monthly -> annual with linkedPurchaseToken
    mockPlayDb.get(tokenCarolMonthly)!.subscriptionState = 'SUBSCRIPTION_STATE_CANCELED';
    mockPlayDb.get(tokenCarolMonthly)!.lineItems![0].autoRenewingPlan = {
      autoRenewEnabled: false,
    };
    mockPlayDb.set(tokenCarolAnnual, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      linkedPurchaseToken: tokenCarolMonthly,
      startTime: '2026-12-22T12:05:00.000Z',
      latestOrderId: 'GPA.4400-0002',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: carolHash },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T12:05:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    const verifyCarolAnnual = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_carol'),
        body: {
          purchaseToken: tokenCarolAnnual,
          productId: 'finantool_premium',
          basePlanId: 'annual',
        },
      }
    );
    assert.equal(verifyCarolAnnual.status, 200);
    assert.equal(verifyCarolAnnual.body.planTier, 'PREMIUM');
    assert.equal(
      (verifyCarolAnnual.body.googlePlaySubscription as Record<string, unknown>).basePlanId,
      'annual'
    );
    const oldTokenDoc = docs.get(`googlePlayTokens/${hashPurchaseToken(tokenCarolMonthly)}`)!;
    assert.equal(oldTokenDoc.supersededByTokenHash, hashPurchaseToken(tokenCarolAnnual));
    assert.equal(oldTokenDoc.isCurrent, false);

    // 12.2 Late CANCELED RTDN on old monthly token MUST NOT revoke annual PREMIUM
    const lateOldCanceled = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_carol_old_canceled', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(simulatedNowMs + 5000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.CANCELED,
            purchaseToken: tokenCarolMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(lateOldCanceled.status, 200);
    assert.equal(lateOldCanceled.body.planTier, 'PREMIUM');

    // 12.3 Late EXPIRED RTDN on old monthly token MUST NOT revoke annual PREMIUM
    mockPlayDb.get(tokenCarolMonthly)!.subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED';
    const lateOldExpired = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_carol_old_expired', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(simulatedNowMs + 6000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.EXPIRED,
            purchaseToken: tokenCarolMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(lateOldExpired.status, 200);
    assert.equal(lateOldExpired.body.planTier, 'PREMIUM');

    // 12.4 Late REVOKED RTDN on old monthly token MUST NOT revoke annual PREMIUM
    const lateOldRevoked = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_carol_old_revoked', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(simulatedNowMs + 7000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.REVOKED,
            purchaseToken: tokenCarolMonthly,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(lateOldRevoked.status, 200);
    assert.equal(lateOldRevoked.body.planTier, 'PREMIUM');

    const carolStatusAfterLateOld = await jsonRequest(
      baseUrl,
      'GET',
      '/api/v1/billing/status',
      { headers: authHeaders('id_carol') }
    );
    assert.equal(carolStatusAfterLateOld.body.planTier, 'PREMIUM');
    assert.equal(
      (carolStatusAfterLateOld.body.googlePlaySubscription as Record<string, unknown>)
        .basePlanId,
      'annual'
    );

    // 12.5 Downgrade annual -> monthly via linkedPurchaseToken
    mockPlayDb.set(tokenCarolMonthlyBack, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      linkedPurchaseToken: tokenCarolAnnual,
      startTime: '2026-12-22T12:10:00.000Z',
      latestOrderId: 'GPA.4400-0003',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: carolHash },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-22T12:10:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const verifyDowngrade = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_carol'),
        body: {
          purchaseToken: tokenCarolMonthlyBack,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(verifyDowngrade.status, 200);
    assert.equal(verifyDowngrade.body.planTier, 'PREMIUM');
    assert.equal(
      (verifyDowngrade.body.googlePlaySubscription as Record<string, unknown>).basePlanId,
      'monthly'
    );
    assert.equal(
      docs.get(`googlePlayTokens/${hashPurchaseToken(tokenCarolAnnual)}`)!
        .supersededByTokenHash,
      hashPurchaseToken(tokenCarolMonthlyBack)
    );

    // 12.6 Cross-UID conflict on linkedPurchaseToken (Bob tries Carol's old token -> 409 before ack)
    const tokenBobHijackLink = 'SECRET_PLAY_TOKEN_BOB_HIJACK_LINK_04';
    secretTokensUsed.push(tokenBobHijackLink);
    mockPlayDb.set(tokenBobHijackLink, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      linkedPurchaseToken: tokenCarolAnnual,
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T12:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const ackBeforeLinkHijack = ackCalls;
    const linkHijackRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_bob'),
        body: {
          purchaseToken: tokenBobHijackLink,
          productId: 'finantool_premium',
          basePlanId: 'annual',
        },
      }
    );
    assert.equal(linkHijackRes.status, 409);
    assert.equal(linkHijackRes.body.code, 'PURCHASE_TOKEN_OWNED_BY_OTHER_USER');
    assert.equal(ackCalls, ackBeforeLinkHijack);

    // -----------------------------------------------------------------------
    // Case 13: Temporal ordering, semantic duplicate RTDNs (different messageId),
    //          and concurrent RTDN vs RTDN / manual /verify
    // -----------------------------------------------------------------------
    // 13.1 Semantic duplicate RTDN with DIFFERENT messageId
    const carolRenewEventMs = simulatedNowMs + 20_000;
    mockPlayDb.get(tokenCarolMonthlyBack)!.lineItems![0].expiryTime =
      '2027-03-22T12:10:00.000Z';
    const rtdnSem1 = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_sem_dup_1', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.RENEWED,
            purchaseToken: tokenCarolMonthlyBack,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnSem1.status, 200);
    assert.equal(rtdnSem1.body.duplicate, false);

    const rtdnSem2 = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_sem_dup_2', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.RENEWED,
            purchaseToken: tokenCarolMonthlyBack,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnSem2.status, 200);
    assert.equal(rtdnSem2.body.duplicate, true);

    // 13.2 Out-of-order RTDN (older eventTimeMillis arriving after newer)
    mockPlayDb.get(tokenCarolMonthlyBack)!.subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED';
    const rtdnOutOfOrder = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_out_of_order_old', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs - 10_000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.EXPIRED,
            purchaseToken: tokenCarolMonthlyBack,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnOutOfOrder.status, 200);
    assert.equal(rtdnOutOfOrder.body.planTier, 'PREMIUM');

    // Fresh manual /verify MUST NOT be blocked by previous RTDN's eventTimeMillis
    mockPlayDb.get(tokenCarolMonthlyBack)!.subscriptionState = 'SUBSCRIPTION_STATE_ACTIVE';
    mockPlayDb.get(tokenCarolMonthlyBack)!.lineItems![0].expiryTime =
      '2027-04-22T12:10:00.000Z';
    simulatedNowMs += 1000;
    const manualAfterRtdn = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_carol'),
        body: {
          purchaseToken: tokenCarolMonthlyBack,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(manualAfterRtdn.status, 200);
    assert.equal(manualAfterRtdn.body.currentPeriodEnd, '2027-04-22T12:10:00.000Z');

    // 13.3 Concurrent RTDN events (Promise.all): newer event resolves slower, older resolves faster
    // Stale API snapshot fetched earlier MUST NOT overwrite newer snapshot
    let releaseSlowFetch!: () => void;
    const slowFetchStarted = new Promise<void>((resolve) => {
      getDelayResolver = async (pt) => {
        if (pt === tokenCarolMonthlyBack) {
          getDelayResolver = null;
          resolve();
          await new Promise<void>((r) => {
            releaseSlowFetch = r;
          });
        }
      };
    });

    // Request A starts first (older apiFetchedAtMs = simulatedNowMs), stalls in Play API
    mockPlayDb.get(tokenCarolMonthlyBack)!.subscriptionState = 'SUBSCRIPTION_STATE_PAUSED';
    const staleVerifyPromise = jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_carol'),
        body: {
          purchaseToken: tokenCarolMonthlyBack,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    await slowFetchStarted;

    // Request B starts later (newer apiFetchedAtMs) with ACTIVE state and finishes FIRST
    simulatedNowMs += 5000;
    mockPlayDb.get(tokenCarolMonthlyBack)!.subscriptionState = 'SUBSCRIPTION_STATE_ACTIVE';
    mockPlayDb.get(tokenCarolMonthlyBack)!.lineItems![0].expiryTime =
      '2027-05-22T12:10:00.000Z';
    const freshRtdnPromise = jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_concurrent_fresh', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs + 50_000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.RECOVERED,
            purchaseToken: tokenCarolMonthlyBack,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    const freshRtdnRes = await freshRtdnPromise;
    assert.equal(freshRtdnRes.status, 200);
    assert.equal(freshRtdnRes.body.planTier, 'PREMIUM');

    // Now unblock stale Request A and await completion; Carol MUST stay PREMIUM!
    releaseSlowFetch();
    await staleVerifyPromise;

    const carolAfterRace = await jsonRequest(baseUrl, 'GET', '/api/v1/billing/status', {
      headers: authHeaders('id_carol'),
    });
    assert.equal(carolAfterRace.body.planTier, 'PREMIUM');
    assert.equal(carolAfterRace.body.currentPeriodEnd, '2027-05-22T12:10:00.000Z');

    // Concurrent old-token EXPIRED RTDN vs new-token ACTIVE RTDN via Promise.all
    const tokenCarolAnnual2 = 'SECRET_PLAY_TOKEN_CAROL_ANNUAL_05';
    secretTokensUsed.push(tokenCarolAnnual2);
    mockPlayDb.set(tokenCarolAnnual2, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      linkedPurchaseToken: tokenCarolMonthlyBack,
      latestOrderId: 'GPA.4400-0005',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: carolHash },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2028-01-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    mockPlayDb.get(tokenCarolMonthlyBack)!.subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED';

    const [concurrentOldExp, concurrentNewAct] = await Promise.all([
      jsonRequest(baseUrl, 'POST', '/api/v1/billing/google-play/rtdn', {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_conc_old_exp', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs + 60_000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.EXPIRED,
            purchaseToken: tokenCarolMonthlyBack,
            subscriptionId: 'finantool_premium',
          },
        }),
      }),
      jsonRequest(baseUrl, 'POST', '/api/v1/billing/google-play/rtdn', {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_conc_new_act', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs + 61_000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.PURCHASED,
            purchaseToken: tokenCarolAnnual2,
            subscriptionId: 'finantool_premium',
          },
        }),
      }),
    ]);
    assert.equal(concurrentOldExp.status, 200);
    assert.equal(concurrentNewAct.status, 200);

    const carolAfterConcurrentUpgrade = await jsonRequest(
      baseUrl,
      'GET',
      '/api/v1/billing/status',
      { headers: authHeaders('id_carol') }
    );
    assert.equal(carolAfterConcurrentUpgrade.body.planTier, 'PREMIUM');
    assert.equal(
      (carolAfterConcurrentUpgrade.body.googlePlaySubscription as Record<string, unknown>)
        .basePlanId,
      'annual'
    );

    // Real expiration of the CURRENT active token -> drops to FREE
    mockPlayDb.get(tokenCarolAnnual2)!.subscriptionState = 'SUBSCRIPTION_STATE_EXPIRED';
    const currentRealExpired = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_carol_current_expired', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(carolRenewEventMs + 90_000),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.EXPIRED,
            purchaseToken: tokenCarolAnnual2,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(currentRealExpired.status, 200);
    assert.equal(currentRealExpired.body.planTier, 'FREE');
    assert.equal(currentRealExpired.body.subscriptionStatus, 'expired');

    // -----------------------------------------------------------------------
    // Case 14: Safe Acknowledge — Failure & Timeout MUST NOT grant PREMIUM,
    //          then retry succeeds idempotently
    // -----------------------------------------------------------------------
    const daveHash = hashFirebaseUid('uid_dave');
    const tokenDave = 'SECRET_PLAY_TOKEN_DAVE_ACK_01';
    secretTokensUsed.push(tokenDave);
    mockPlayDb.set(tokenDave, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      startTime: '2026-12-22T12:30:00.000Z',
      latestOrderId: 'GPA.5500-0001',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: daveHash },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-01-22T12:30:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    // 14.1 Acknowledge HTTP error -> 502, NO Premium in Firestore
    forcedAckError = new GooglePlayApiError(
      'GOOGLE_PLAY_ACKNOWLEDGE_FAILED',
      'Error al reconocer compra.',
      502,
      500
    );
    const ackFailRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_dave'),
        body: {
          purchaseToken: tokenDave,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(ackFailRes.status, 502);
    assert.equal(ackFailRes.body.code, 'GOOGLE_PLAY_ACKNOWLEDGE_FAILED');
    assert.equal(docs.get('users/uid_dave'), undefined);

    // 14.2 Acknowledge timeout -> 502 GOOGLE_PLAY_ACKNOWLEDGE_TIMEOUT, still NO Premium in Firestore
    forcedAckError = new GooglePlayApiError(
      'GOOGLE_PLAY_ACKNOWLEDGE_TIMEOUT',
      'Timeout al reconocer compra.',
      502
    );
    const ackTimeoutRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_dave'),
        body: {
          purchaseToken: tokenDave,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(ackTimeoutRes.status, 502);
    assert.equal(ackTimeoutRes.body.code, 'GOOGLE_PLAY_ACKNOWLEDGE_TIMEOUT');
    assert.equal(docs.get('users/uid_dave'), undefined);

    // 14.3 Clear forced error -> retry succeeds, acknowledges, and grants PREMIUM
    forcedAckError = null;
    const ackRetryRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_dave'),
        body: {
          purchaseToken: tokenDave,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(ackRetryRes.status, 200);
    assert.equal(ackRetryRes.body.acknowledged, true);
    assert.equal(ackRetryRes.body.planTier, 'PREMIUM');
    assert.equal(docs.get('users/uid_dave')!.planTier, 'PREMIUM');

    // Mismatched obfuscatedExternalAccountId in /verify -> 403 OBFUSCATED_ACCOUNT_MISMATCH
    const tokenSpoofObfuscated = 'SECRET_PLAY_TOKEN_SPOOF_OBF_01';
    secretTokensUsed.push(tokenSpoofObfuscated);
    mockPlayDb.set(tokenSpoofObfuscated, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: carolHash },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-01-22T12:30:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const ackBeforeSpoof = ackCalls;
    const spoofObfRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_dave'),
        body: {
          purchaseToken: tokenSpoofObfuscated,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(spoofObfRes.status, 403);
    assert.equal(spoofObfRes.body.code, 'OBFUSCATED_ACCOUNT_MISMATCH');
    assert.equal(ackCalls, ackBeforeSpoof);

    // -----------------------------------------------------------------------
    // Case 15: RTDN before Android /verify
    // (a) Unlinked / spoofed plain UID -> NEVER invents UID, acks, or grants Premium;
    //     then /verify reconciles cleanly.
    // (b) User registered via GET /billing/status (sha256(uid) in googlePlayAccounts) ->
    //     RTDN resolves UID via SHA-256 index, acknowledges, and grants Premium.
    // -----------------------------------------------------------------------
    const tokenBeforeVerifyUnlinked = 'SECRET_PLAY_TOKEN_RTDN_UNLINKED_01';
    secretTokensUsed.push(tokenBeforeVerifyUnlinked);
    mockPlayDb.set(tokenBeforeVerifyUnlinked, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      externalAccountIdentifiers: {
        // Attempt to pass raw UID instead of sha256(uid) -> MUST NOT be trusted!
        obfuscatedExternalAccountId: 'uid_eve',
      },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const ackBeforeUnlinkedRtdn = ackCalls;
    const rtdnUnlinkedRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_rtdn_before_verify_unlinked', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.PURCHASED,
            purchaseToken: tokenBeforeVerifyUnlinked,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnUnlinkedRes.status, 200);
    assert.equal(rtdnUnlinkedRes.body.linked, false);
    assert.equal(ackCalls, ackBeforeUnlinkedRtdn);
    assert.equal(docs.get('users/uid_eve'), undefined);

    // Unlinked RTDN without obfuscatedExternalAccountId -> linked: false, then /verify recovers
    const tokenUnlinkedRecover = 'SECRET_PLAY_TOKEN_RTDN_RECOVER_01';
    secretTokensUsed.push(tokenUnlinkedRecover);
    mockPlayDb.set(tokenUnlinkedRecover, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      latestOrderId: 'GPA.6600-0000',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const rtdnEarlyMissingMap = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_rtdn_early_no_map', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.PURCHASED,
            purchaseToken: tokenUnlinkedRecover,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnEarlyMissingMap.status, 200);
    assert.equal(rtdnEarlyMissingMap.body.linked, false);
    assert.equal(ackCalls, ackBeforeUnlinkedRtdn);

    // (b) Now uid_eve calls GET /billing/status (creates user or maps sha256(uid_eve))
    docs.set('users/uid_eve', {
      uid: 'uid_eve',
      email: 'eve@finantool.es',
      displayName: 'Eva',
      plan: 'free',
      planTier: 'FREE',
      subscriptionStatus: 'none',
      hasPurchasedKit: false,
      createdAt: Timestamp.fromMillis(simulatedNowMs),
      updatedAt: Timestamp.fromMillis(simulatedNowMs),
    });
    const eveStatus = await jsonRequest(baseUrl, 'GET', '/api/v1/billing/status', {
      headers: authHeaders('id_eve'),
    });
    assert.equal(eveStatus.status, 200);
    assert.ok(docs.has(`googlePlayAccounts/${hashFirebaseUid('uid_eve')}`));

    // Android /verify reconciles the earlier unlinked purchase cleanly
    const recoverVerifyRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_eve'),
        body: {
          purchaseToken: tokenUnlinkedRecover,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(recoverVerifyRes.status, 200);
    assert.equal(recoverVerifyRes.body.planTier, 'PREMIUM');
    assert.equal(recoverVerifyRes.body.acknowledged, true);

    const tokenBeforeVerifyLinked = 'SECRET_PLAY_TOKEN_RTDN_LINKED_02';
    secretTokensUsed.push(tokenBeforeVerifyLinked);
    mockPlayDb.set(tokenBeforeVerifyLinked, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      linkedPurchaseToken: tokenUnlinkedRecover,
      externalAccountIdentifiers: {
        obfuscatedExternalAccountId: hashFirebaseUid('uid_eve'),
      },
      latestOrderId: 'GPA.6600-0001',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const ackBeforeLinkedRtdn = ackCalls;
    const rtdnLinkedEarly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/rtdn',
      {
        headers: { Authorization: 'Bearer valid_pubsub_oidc' },
        body: encodeRtdnBody('msg_rtdn_before_verify_linked', {
          version: '2.0',
          packageName: 'com.aistudio.finantool.kxrvpm',
          eventTimeMillis: String(simulatedNowMs + 500),
          subscriptionNotification: {
            notificationType: GOOGLE_PLAY_RTDN_TYPES.PURCHASED,
            purchaseToken: tokenBeforeVerifyLinked,
            subscriptionId: 'finantool_premium',
          },
        }),
      }
    );
    assert.equal(rtdnLinkedEarly.status, 200);
    assert.equal(rtdnLinkedEarly.body.linked, true);
    assert.equal(rtdnLinkedEarly.body.uid, 'uid_eve');
    assert.equal(rtdnLinkedEarly.body.planTier, 'PREMIUM');
    assert.equal(ackCalls, ackBeforeLinkedRtdn + 1);
    assert.equal(docs.get('users/uid_eve')!.planTier, 'PREMIUM');

    // -----------------------------------------------------------------------
    // Case 16 (Sprint 4C.3A): Restoration without basePlanId / with basePlanId: null,
    // explicit BASE_PLAN_MISMATCH preservation, and UNSUPPORTED_BASE_PLAN handling
    // -----------------------------------------------------------------------
    // 16.1 Monthly restoration WITHOUT basePlanId -> 200 + monthly + ack
    const tokenRestMonthlyOmitted = 'SECRET_PLAY_TOKEN_REST_MONTHLY_OMITTED';
    secretTokensUsed.push(tokenRestMonthlyOmitted);
    mockPlayDb.set(tokenRestMonthlyOmitted, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      latestOrderId: 'GPA.7700-0001',
      externalAccountIdentifiers: {
        obfuscatedExternalAccountId: hashFirebaseUid('uid_rest_m'),
      },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const restMonthlyOmittedRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_m'),
        body: {
          purchaseToken: tokenRestMonthlyOmitted,
          productId: 'finantool_premium',
        },
      }
    );
    assert.equal(restMonthlyOmittedRes.status, 200);
    assert.equal(restMonthlyOmittedRes.body.planTier, 'PREMIUM');
    assert.equal(restMonthlyOmittedRes.body.acknowledged, true);
    assert.equal(
      (restMonthlyOmittedRes.body.googlePlaySubscription as Record<string, unknown>)
        .basePlanId,
      'monthly'
    );

    // 16.2 Annual restoration WITHOUT basePlanId -> 200 + annual (never monthly)
    const tokenRestAnnualOmitted = 'SECRET_PLAY_TOKEN_REST_ANNUAL_OMITTED';
    secretTokensUsed.push(tokenRestAnnualOmitted);
    mockPlayDb.set(tokenRestAnnualOmitted, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      latestOrderId: 'GPA.7700-0002',
      externalAccountIdentifiers: {
        obfuscatedExternalAccountId: hashFirebaseUid('uid_rest_a'),
      },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T00:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const restAnnualOmittedRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_a'),
        body: {
          purchaseToken: tokenRestAnnualOmitted,
          productId: 'finantool_premium',
        },
      }
    );
    assert.equal(restAnnualOmittedRes.status, 200);
    assert.equal(restAnnualOmittedRes.body.planTier, 'PREMIUM');
    assert.equal(
      (restAnnualOmittedRes.body.googlePlaySubscription as Record<string, unknown>)
        .basePlanId,
      'annual'
    );

    // 16.3 Monthly restoration WITH basePlanId: null -> 200 + monthly
    const tokenRestMonthlyNull = 'SECRET_PLAY_TOKEN_REST_MONTHLY_NULL';
    secretTokensUsed.push(tokenRestMonthlyNull);
    mockPlayDb.set(tokenRestMonthlyNull, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      latestOrderId: 'GPA.7700-0003',
      externalAccountIdentifiers: {
        obfuscatedExternalAccountId: hashFirebaseUid('uid_rest_null_m'),
      },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const restMonthlyNullRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_null_m'),
        body: {
          purchaseToken: tokenRestMonthlyNull,
          productId: 'finantool_premium',
          basePlanId: null,
        },
      }
    );
    assert.equal(restMonthlyNullRes.status, 200);
    assert.equal(restMonthlyNullRes.body.planTier, 'PREMIUM');
    assert.equal(
      (restMonthlyNullRes.body.googlePlaySubscription as Record<string, unknown>)
        .basePlanId,
      'monthly'
    );

    // 16.4 Annual restoration WITH basePlanId: null -> 200 + annual
    const tokenRestAnnualNull = 'SECRET_PLAY_TOKEN_REST_ANNUAL_NULL';
    secretTokensUsed.push(tokenRestAnnualNull);
    mockPlayDb.set(tokenRestAnnualNull, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
      latestOrderId: 'GPA.7700-0004',
      externalAccountIdentifiers: {
        obfuscatedExternalAccountId: hashFirebaseUid('uid_rest_null_a'),
      },
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T00:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    const restAnnualNullRes = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_null_a'),
        body: {
          purchaseToken: tokenRestAnnualNull,
          productId: 'finantool_premium',
          basePlanId: null,
        },
      }
    );
    assert.equal(restAnnualNullRes.status, 200);
    assert.equal(restAnnualNullRes.body.planTier, 'PREMIUM');
    assert.equal(
      (restAnnualNullRes.body.googlePlaySubscription as Record<string, unknown>)
        .basePlanId,
      'annual'
    );

    // 16.5 Explicit mismatch: annual token + explicit basePlanId: "monthly" -> 400 BASE_PLAN_MISMATCH (no ack, no Premium)
    const tokenErrAnnual = 'SECRET_PLAY_TOKEN_ERR_ANNUAL_MISMATCH';
    const tokenErrMonthly = 'SECRET_PLAY_TOKEN_ERR_MONTHLY_MISMATCH';
    const tokenErrMissingBasePlan = 'SECRET_PLAY_TOKEN_ERR_NO_BASEPLAN';
    const tokenErrUnsupportedPlan = 'SECRET_PLAY_TOKEN_ERR_UNSUPPORTED_PLAN';
    secretTokensUsed.push(
      tokenErrAnnual,
      tokenErrMonthly,
      tokenErrMissingBasePlan,
      tokenErrUnsupportedPlan
    );

    mockPlayDb.set(tokenErrAnnual, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T00:00:00.000Z',
          offerDetails: { basePlanId: 'annual' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    mockPlayDb.set(tokenErrMonthly, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-02-01T00:00:00.000Z',
          offerDetails: { basePlanId: 'monthly' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    mockPlayDb.set(tokenErrMissingBasePlan, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T00:00:00.000Z',
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });
    mockPlayDb.set(tokenErrUnsupportedPlan, {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      lineItems: [
        {
          productId: 'finantool_premium',
          expiryTime: '2027-12-22T00:00:00.000Z',
          offerDetails: { basePlanId: 'quarterly_legacy' },
          autoRenewingPlan: { autoRenewEnabled: true },
        },
      ],
    });

    const ackBeforeErrCases = ackCalls;

    const explicitAnnualAsMonthly = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_err'),
        body: {
          purchaseToken: tokenErrAnnual,
          productId: 'finantool_premium',
          basePlanId: 'monthly',
        },
      }
    );
    assert.equal(explicitAnnualAsMonthly.status, 400);
    assert.equal(explicitAnnualAsMonthly.body.code, 'BASE_PLAN_MISMATCH');

    // 16.6 Explicit mismatch: monthly token + explicit basePlanId: "annual" -> 400 BASE_PLAN_MISMATCH
    const explicitMonthlyAsAnnual = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_err'),
        body: {
          purchaseToken: tokenErrMonthly,
          productId: 'finantool_premium',
          basePlanId: 'annual',
        },
      }
    );
    assert.equal(explicitMonthlyAsAnnual.status, 400);
    assert.equal(explicitMonthlyAsAnnual.body.code, 'BASE_PLAN_MISMATCH');

    // 16.7 Play response without offerDetails.basePlanId -> 400 UNSUPPORTED_BASE_PLAN
    const missingPlayBasePlan = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_err'),
        body: {
          purchaseToken: tokenErrMissingBasePlan,
          productId: 'finantool_premium',
        },
      }
    );
    assert.equal(missingPlayBasePlan.status, 400);
    assert.equal(missingPlayBasePlan.body.code, 'UNSUPPORTED_BASE_PLAN');

    // 16.8 Play response with unsupported basePlanId -> 400 UNSUPPORTED_BASE_PLAN
    const unsupportedPlayBasePlan = await jsonRequest(
      baseUrl,
      'POST',
      '/api/v1/billing/google-play/verify',
      {
        headers: authHeaders('id_rest_err'),
        body: {
          purchaseToken: tokenErrUnsupportedPlan,
          productId: 'finantool_premium',
          basePlanId: null,
        },
      }
    );
    assert.equal(unsupportedPlayBasePlan.status, 400);
    assert.equal(unsupportedPlayBasePlan.body.code, 'UNSUPPORTED_BASE_PLAN');

    // 16.9 Failed verification cases MUST NEVER acknowledge nor grant Premium
    assert.equal(ackCalls, ackBeforeErrCases);
    assert.equal(docs.get('users/uid_rest_err'), undefined);

    // -----------------------------------------------------------------------
    // Security invariant: raw purchaseTokens MUST NEVER appear in logs or Firestore
    // -----------------------------------------------------------------------
    const allLogsJoined = capturedLogs.join('\n');
    const allFirestoreJoined = JSON.stringify(Array.from(docs.entries()));
    for (const secretToken of secretTokensUsed) {
      assert.equal(
        allLogsJoined.includes(secretToken),
        false,
        'Raw purchaseToken leaked into logs!'
      );
      assert.equal(
        allFirestoreJoined.includes(secretToken),
        false,
        'Raw purchaseToken leaked into Firestore!'
      );
    }
  } finally {
    console.info = origInfo;
    console.warn = origWarn;
    console.error = origError;
    if (prevStripeEnabled === undefined) {
      delete process.env.STRIPE_ENABLED;
    } else {
      process.env.STRIPE_ENABLED = prevStripeEnabled;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log('GOOGLE_PLAY_BILLING_BACKEND_TESTS_PASSED');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('GOOGLE_PLAY_BILLING_BACKEND_TESTS_FAILED:', err);
    process.exit(1);
  });
