import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { createApp } from '../../../server.ts';
import {
  ANDROID_FIREBASE_TARGET,
  FirebaseTargetMismatchError,
  WEB_FIREBASE_TARGET,
  resolveFirebaseTargetConfig,
  verifyFirebaseAppCheckToken,
} from '../firebaseAdmin.ts';
import {
  AI_REQUEST_RECORD_RETENTION_MS,
  AI_RESERVATION_TTL_MS,
  createFirestoreAiStore,
  type AiQuotaStore,
  type ConfirmQuotaInput,
  type FirestoreKillSwitchDoc,
  type ReleaseQuotaInput,
  type ReserveQuotaInput,
  type ReserveQuotaResult,
} from './aiStore.ts';
import { resolveAuthoritativeAssistantEntitlements } from './assistantPlan.ts';
import { AiUpstreamError, resolveAiServerConfig, type CallGeminiFn } from './aiConfig.ts';
import { SlidingWindowRateLimiter } from './rateLimiter.ts';
import { DAILY_QUOTA_BY_TIER } from './types.ts';

class InMemoryTransactionalAiStore implements AiQuotaStore {
  users = new Map<string, Record<string, unknown>>();
  usage = new Map<string, { usedCount: number; reservedCount: number }>();
  requests = new Map<
    string,
    {
      requestId: string;
      uid: string;
      dateKey: string;
      requestHash: string;
      status: 'reserved' | 'completed' | 'released';
      expiresAtMs: number;
      errorCode?: string;
    }
  >();
  killSwitchDoc: FirestoreKillSwitchDoc | null = null;
  private lockQueue: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.lockQueue;
    let release!: () => void;
    this.lockQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    return prev.then(fn).finally(() => release());
  }

  seedUser(uid: string, data: Record<string, unknown>) {
    this.users.set(uid, { uid, ...data });
  }

  private usageKey(uid: string, dateKey: string) {
    return `${uid}:${dateKey}`;
  }

  private reqKey(uid: string, requestId: string) {
    return `${uid}:${requestId}`;
  }

  async getUsageOverview(uid: string, dateKey: string, resetAt: string) {
    const entitlements = resolveAuthoritativeAssistantEntitlements(
      uid,
      this.users.get(uid)
    );
    const u = this.usage.get(this.usageKey(uid, dateKey)) ?? {
      usedCount: 0,
      reservedCount: 0,
    };
    return {
      entitlements,
      usage: {
        dateKey,
        planTier: entitlements.planTier,
        dailyLimit: entitlements.dailyLimit,
        usedToday: u.usedCount,
        reservedToday: u.reservedCount,
        remainingToday: Math.max(
          0,
          entitlements.dailyLimit - u.usedCount - u.reservedCount
        ),
        resetAt,
      },
    };
  }

  async setConsent(
    uid: string,
    accepted: boolean,
    policyVersion: string,
    nowMs: number,
    userIdentity?: { email?: string | null; displayName?: string | null }
  ) {
    const prev = this.users.get(uid);
    const updatedIso = new Date(nowMs).toISOString();
    const consentPayload = {
      accepted,
      policyVersion,
      updatedAt: updatedIso,
    };
    if (!prev) {
      const safeEmail = (userIdentity?.email || '').trim().slice(0, 320);
      const safeName = (
        (userIdentity?.displayName || '').trim() ||
        (safeEmail.split('@')[0] || '').trim() ||
        'Usuario'
      ).slice(0, 100);
      this.users.set(uid, {
        uid,
        email: safeEmail,
        displayName: safeName,
        plan: 'free',
        subscriptionStatus: 'none',
        hasPurchasedKit: false,
        aiConsent: consentPayload,
        createdAt: new Date(nowMs),
        updatedAt: new Date(nowMs),
      });
    } else {
      this.users.set(uid, {
        ...prev,
        aiConsent: consentPayload,
        updatedAt: new Date(nowMs),
      });
    }
    return { accepted, policyVersion, updatedAt: updatedIso };
  }

  async reserveQuota(input: ReserveQuotaInput): Promise<ReserveQuotaResult> {
    return this.runSerialized(async () => {
      const entitlements = resolveAuthoritativeAssistantEntitlements(
        input.uid,
        this.users.get(input.uid)
      );

      if (!entitlements.consent.accepted) {
        return { kind: 'consent_required', entitlements };
      }

      const uKey = this.usageKey(input.uid, input.dateKey);
      const u = this.usage.get(uKey) ?? { usedCount: 0, reservedCount: 0 };
      let reservedCount = u.reservedCount;
      const usedCount = u.usedCount;

      const rKey = this.reqKey(input.uid, input.requestId);
      const existingReq = this.requests.get(rKey);

      if (existingReq) {
        if (existingReq.requestHash !== input.requestHash) {
          return { kind: 'idempotency_conflict' };
        }
        if (existingReq.status === 'completed') {
          return {
            kind: 'duplicate_completed',
            entitlements,
            usage: {
              dateKey: input.dateKey,
              planTier: entitlements.planTier,
              dailyLimit: entitlements.dailyLimit,
              usedToday: usedCount,
              reservedToday: reservedCount,
              remainingToday: Math.max(
                0,
                entitlements.dailyLimit - usedCount - reservedCount
              ),
              resetAt: input.resetAt,
            },
          };
        }
        if (existingReq.status === 'reserved') {
          if (existingReq.expiresAtMs > input.nowMs) {
            return { kind: 'in_progress' };
          }
          reservedCount = Math.max(0, reservedCount - 1);
        }
      }

      if (usedCount + reservedCount >= entitlements.dailyLimit) {
        return {
          kind: 'quota_exceeded',
          entitlements,
          usage: {
            dateKey: input.dateKey,
            planTier: entitlements.planTier,
            dailyLimit: entitlements.dailyLimit,
            usedToday: usedCount,
            reservedToday: reservedCount,
            remainingToday: 0,
            resetAt: input.resetAt,
          },
        };
      }

      reservedCount += 1;
      this.usage.set(uKey, { usedCount, reservedCount });
      this.requests.set(rKey, {
        requestId: input.requestId,
        uid: input.uid,
        dateKey: input.dateKey,
        requestHash: input.requestHash,
        status: 'reserved',
        expiresAtMs: input.nowMs + AI_RESERVATION_TTL_MS,
      });

      return {
        kind: 'reserved',
        entitlements,
        usage: {
          dateKey: input.dateKey,
          planTier: entitlements.planTier,
          dailyLimit: entitlements.dailyLimit,
          usedToday: usedCount,
          reservedToday: reservedCount,
          remainingToday: Math.max(
            0,
            entitlements.dailyLimit - usedCount - reservedCount
          ),
          resetAt: input.resetAt,
        },
      };
    });
  }

  async confirmQuota(input: ConfirmQuotaInput) {
    return this.runSerialized(async () => {
      const entitlements = resolveAuthoritativeAssistantEntitlements(
        input.uid,
        this.users.get(input.uid)
      );
      const uKey = this.usageKey(input.uid, input.dateKey);
      const u = this.usage.get(uKey) ?? { usedCount: 0, reservedCount: 0 };
      const rKey = this.reqKey(input.uid, input.requestId);
      const req = this.requests.get(rKey);

      let usedCount = u.usedCount;
      let reservedCount = u.reservedCount;
      if (req && req.status === 'reserved') {
        reservedCount = Math.max(0, reservedCount - 1);
        usedCount += 1;
        this.usage.set(uKey, { usedCount, reservedCount });
        this.requests.set(rKey, { ...req, status: 'completed' });
      }

      return {
        dateKey: input.dateKey,
        planTier: entitlements.planTier,
        dailyLimit: entitlements.dailyLimit,
        usedToday: usedCount,
        reservedToday: reservedCount,
        remainingToday: Math.max(
          0,
          entitlements.dailyLimit - usedCount - reservedCount
        ),
        resetAt: input.resetAt,
      };
    });
  }

  async releaseQuota(input: ReleaseQuotaInput) {
    return this.runSerialized(async () => {
      const entitlements = resolveAuthoritativeAssistantEntitlements(
        input.uid,
        this.users.get(input.uid)
      );
      const uKey = this.usageKey(input.uid, input.dateKey);
      const u = this.usage.get(uKey) ?? { usedCount: 0, reservedCount: 0 };
      const rKey = this.reqKey(input.uid, input.requestId);
      const req = this.requests.get(rKey);

      const usedCount = u.usedCount;
      let reservedCount = u.reservedCount;
      if (req && req.status === 'reserved') {
        reservedCount = Math.max(0, reservedCount - 1);
        this.usage.set(uKey, { usedCount, reservedCount });
        this.requests.set(rKey, {
          ...req,
          status: 'released',
          errorCode: input.errorCode,
        });
      }

      return {
        dateKey: input.dateKey,
        planTier: entitlements.planTier,
        dailyLimit: entitlements.dailyLimit,
        usedToday: usedCount,
        reservedToday: reservedCount,
        remainingToday: Math.max(
          0,
          entitlements.dailyLimit - usedCount - reservedCount
        ),
        resetAt: input.resetAt,
      };
    });
  }

  async readKillSwitchDoc() {
    return this.killSwitchDoc;
  }
}

async function apiJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: { headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  let payload: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(options.body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: payload });
  const text = await res.text();
  return {
    status: res.status,
    body: JSON.parse(text) as Record<string, unknown>,
    headers: res.headers,
  };
}

async function run() {
  // 0. Multi-project Firebase isolation & mismatch checks (no cloud changes)
  const webCfg = resolveFirebaseTargetConfig({});
  assert.equal(webCfg.projectId, WEB_FIREBASE_TARGET.projectId);
  assert.equal(webCfg.firestoreDatabaseId, WEB_FIREBASE_TARGET.firestoreDatabaseId);

  const androidCfg = resolveFirebaseTargetConfig({ FIREBASE_TARGET: 'android' });
  assert.equal(androidCfg.projectId, ANDROID_FIREBASE_TARGET.projectId);
  assert.equal(
    androidCfg.firestoreDatabaseId,
    ANDROID_FIREBASE_TARGET.firestoreDatabaseId
  );

  assert.throws(
    () =>
      resolveFirebaseTargetConfig({
        FIREBASE_PROJECT_ID: ANDROID_FIREBASE_TARGET.projectId,
        FIRESTORE_DATABASE_ID: WEB_FIREBASE_TARGET.firestoreDatabaseId,
      }),
    (err: unknown) => err instanceof FirebaseTargetMismatchError
  );

  assert.throws(
    () =>
      resolveFirebaseTargetConfig({
        FIREBASE_PROJECT_ID: ANDROID_FIREBASE_TARGET.projectId,
      }),
    (err: unknown) => err instanceof FirebaseTargetMismatchError
  );

  // FIREBASE_TARGET=android MUST ignore legacy VITE_FIREBASE_* web variables and reject explicit web IDs
  const androidIgnoresLegacyVite = resolveFirebaseTargetConfig({
    FIREBASE_TARGET: 'android',
    VITE_FIREBASE_PROJECT_ID: WEB_FIREBASE_TARGET.projectId,
    VITE_FIREBASE_DATABASE_ID: WEB_FIREBASE_TARGET.firestoreDatabaseId,
  });
  assert.equal(androidIgnoresLegacyVite.projectId, ANDROID_FIREBASE_TARGET.projectId);
  assert.equal(
    androidIgnoresLegacyVite.firestoreDatabaseId,
    ANDROID_FIREBASE_TARGET.firestoreDatabaseId
  );

  assert.throws(
    () =>
      resolveFirebaseTargetConfig({
        FIREBASE_TARGET: 'android',
        FIREBASE_PROJECT_ID: WEB_FIREBASE_TARGET.projectId,
      }),
    (err: unknown) => err instanceof FirebaseTargetMismatchError
  );
  assert.throws(
    () =>
      resolveFirebaseTargetConfig({
        FIREBASE_TARGET: 'android',
        FIRESTORE_DATABASE_ID: WEB_FIREBASE_TARGET.firestoreDatabaseId,
      }),
    (err: unknown) => err instanceof FirebaseTargetMismatchError
  );

  // App Check ANDROID_APP_ID config & real verifier rejection checks
  const androidAppOnlyCfg = resolveAiServerConfig({
    ANDROID_APP_ID: '1:999:android:finantool_stage',
  });
  assert.deepEqual(androidAppOnlyCfg.allowedAppCheckAppIds, [
    '1:999:android:finantool_stage',
  ]);
  await assert.rejects(() => verifyFirebaseAppCheckToken(''));
  await assert.rejects(() => verifyFirebaseAppCheckToken('forged.invalid.jwt'));

  // 1. Authoritative plan & quota mapping checks (FREE:5, HOMEBUYER_KIT:15, PREMIUM:50, BUNDLE:75)
  assert.equal(DAILY_QUOTA_BY_TIER.FREE, 5);
  assert.equal(DAILY_QUOTA_BY_TIER.HOMEBUYER_KIT, 15);
  assert.equal(DAILY_QUOTA_BY_TIER.PREMIUM, 50);
  assert.equal(DAILY_QUOTA_BY_TIER.BUNDLE, 75);

  const freeEnt = resolveAuthoritativeAssistantEntitlements('u1', undefined);
  assert.equal(freeEnt.planTier, 'FREE');
  assert.equal(freeEnt.dailyLimit, 5);

  const kitEnt = resolveAuthoritativeAssistantEntitlements('u2', {
    plan: 'free',
    hasPurchasedKit: true,
  });
  assert.equal(kitEnt.planTier, 'HOMEBUYER_KIT');
  assert.equal(kitEnt.dailyLimit, 15);

  const premEnt = resolveAuthoritativeAssistantEntitlements('u3', {
    plan: 'premium',
    subscriptionStatus: 'active',
    hasPurchasedKit: false,
  });
  assert.equal(premEnt.planTier, 'PREMIUM');
  assert.equal(premEnt.dailyLimit, 50);

  const bundleEnt = resolveAuthoritativeAssistantEntitlements('u4', {
    plan: 'premium',
    subscriptionStatus: 'trialing',
    hasPurchasedKit: true,
  });
  assert.equal(bundleEnt.planTier, 'BUNDLE');
  assert.equal(bundleEnt.dailyLimit, 75);

  // Corrupted / canceled / bogus plans cannot elevate limits
  const tamperedDocEnt = resolveAuthoritativeAssistantEntitlements('u5', {
    plan: 'enterprise_unlimited',
    subscriptionStatus: 'canceled',
    dailyLimit: 99999,
    hasPurchasedKit: false,
  });
  assert.equal(tamperedDocEnt.planTier, 'FREE');
  assert.equal(tamperedDocEnt.dailyLimit, 5);

  const canceledPremWithKit = resolveAuthoritativeAssistantEntitlements('u6', {
    plan: 'premium',
    subscriptionStatus: 'past_due',
    hasPurchasedKit: true,
  });
  assert.equal(canceledPremWithKit.planTier, 'HOMEBUYER_KIT');
  assert.equal(canceledPremWithKit.dailyLimit, 15);

  // Capture logs to verify Requirement 14 (zero prompts, financial data, or tokens logged)
  const capturedLogs: string[] = [];
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  console.info = (...args: unknown[]) => {
    capturedLogs.push(args.map(String).join(' '));
  };
  console.warn = (...args: unknown[]) => {
    capturedLogs.push(args.map(String).join(' '));
  };
  console.error = (...args: unknown[]) => {
    capturedLogs.push(args.map(String).join(' '));
  };

  // Setup controlled server state
  const store = new InMemoryTransactionalAiStore();
  let currentTimeMs = Date.UTC(2026, 11, 22, 10, 0, 0);
  let envKillSwitchOff = false;
  let allowedAppIds: string[] = ['1:android:finantool'];
  let geminiBehavior: 'ok' | 'fail' | 'oversized' | 'hold' = 'ok';
  let holdRelease!: () => void;
  let holdEntered!: () => void;
  let geminiCallCount = 0;
  let lastGeminiSanitizedContext: Record<string, unknown> | null = null;

  store.seedUser('uid_free', {
    plan: 'free',
    hasPurchasedKit: false,
    aiConsent: { accepted: true, policyVersion: 'v1' },
  });
  store.seedUser('uid_no_consent', {
    plan: 'premium',
    subscriptionStatus: 'active',
    hasPurchasedKit: false,
  });
  store.seedUser('uid_kit', {
    plan: 'free',
    hasPurchasedKit: true,
    aiConsent: { accepted: true, policyVersion: 'v1' },
  });
  store.seedUser('uid_premium', {
    plan: 'premium',
    subscriptionStatus: 'active',
    hasPurchasedKit: false,
    aiConsent: { accepted: true, policyVersion: 'v1' },
  });
  store.seedUser('uid_bundle', {
    plan: 'premium',
    subscriptionStatus: 'active',
    hasPurchasedKit: true,
    aiConsent: { accepted: true, policyVersion: 'v1' },
  });
  store.seedUser('uid_other', {
    plan: 'free',
    hasPurchasedKit: false,
    aiConsent: { accepted: true, policyVersion: 'v1' },
  });

  const callGeminiMock: CallGeminiFn = async (input) => {
    geminiCallCount += 1;
    lastGeminiSanitizedContext = input.sanitizedContext;

    if (geminiBehavior === 'fail') {
      throw new AiUpstreamError('GEMINI_UPSTREAM_ERROR', 'Simulated Gemini outage', 502);
    }
    if (geminiBehavior === 'oversized') {
      return {
        text: 'A'.repeat(500),
        model: input.model,
        inputTokens: 40,
        outputTokens: 300,
      };
    }
    if (geminiBehavior === 'hold') {
      holdEntered();
      await new Promise<void>((resolve) => {
        holdRelease = resolve;
      });
    }
    return {
      text: `Respuesta orientativa (${input.model})`,
      model: input.model,
      inputTokens: 25,
      outputTokens: 42,
    };
  };

  const rateLimiter = new SlidingWindowRateLimiter(
    {
      windowMs: 60_000,
      maxRequestsPerUser: 40,
      maxRequestsPerIp: 200,
    },
    () => currentTimeMs
  );

  const { app } = await createApp({
    production: true,
    distDir: path.resolve(process.cwd(), 'dist'),
    assistantDeps: {
      nowFn: () => new Date(currentTimeMs),
      killSwitchCacheTtlMs: 0,
      store,
      callGemini: callGeminiMock,
      rateLimiter,
      getConfig: () => {
        const base = resolveAiServerConfig({
          AI_ASSISTANT_ENABLED: envKillSwitchOff ? 'false' : 'true',
          FIREBASE_APP_CHECK_ENFORCED: 'true',
          FIREBASE_APP_CHECK_ALLOWED_APP_IDS: allowedAppIds.join(','),
          AI_MAX_MESSAGE_CHARS: '200',
          AI_MAX_HISTORY_ITEMS: '2',
          AI_MAX_HISTORY_CHARS: '250',
          AI_MAX_CONTEXT_CHARS: '300',
          AI_MAX_OUTPUT_CHARS: '350',
          AI_MAX_OUTPUT_TOKENS: '512',
        });
        return base;
      },
      verifyAppCheck: async (token: string) => {
        if (token === 'appcheck_valid_android') {
          return { appId: '1:android:finantool' };
        }
        if (token === 'appcheck_wrong_app') {
          return { appId: '1:evil:rogue' };
        }
        if (token === 'appcheck_expired') {
          const err = new Error('App check token expired') as Error & { code?: string };
          err.code = 'app-check/app-check-token-expired';
          throw err;
        }
        throw new Error('Invalid AppCheck JWT');
      },
      verifyToken: async (token: string) => {
        const map: Record<string, { uid: string; emailVerified: boolean }> = {
          tok_free: { uid: 'uid_free', emailVerified: true },
          tok_unverified: { uid: 'uid_free', emailVerified: false },
          tok_no_consent: { uid: 'uid_no_consent', emailVerified: true },
          tok_new_user: { uid: 'uid_brand_new', emailVerified: true },
          tok_kit: { uid: 'uid_kit', emailVerified: true },
          tok_premium: { uid: 'uid_premium', emailVerified: true },
          tok_bundle: { uid: 'uid_bundle', emailVerified: true },
          tok_other: { uid: 'uid_other', emailVerified: true },
        };
        const hit = map[token];
        if (!hit) throw new Error('Invalid token');
        return { uid: hit.uid, email: `${hit.uid}@finantool.es`, emailVerified: hit.emailVerified };
      },
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // T1: App Check ausente o inválido
    const missingAppCheck = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: { Authorization: 'Bearer tok_free' },
    });
    assert.equal(missingAppCheck.status, 401);
    assert.equal(missingAppCheck.body.code, 'APP_CHECK_MISSING');

    const invalidAppCheck = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        Authorization: 'Bearer tok_free',
        'X-Firebase-AppCheck': 'bad_appcheck_jwt',
      },
      body: { message: 'Hola', requestId: 'req_appcheck_01' },
    });
    assert.equal(invalidAppCheck.status, 401);
    assert.equal(invalidAppCheck.body.code, 'APP_CHECK_INVALID');

    const forbiddenAppId = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        Authorization: 'Bearer tok_free',
        'X-Firebase-AppCheck': 'appcheck_wrong_app',
      },
    });
    assert.equal(forbiddenAppId.status, 403);
    assert.equal(forbiddenAppId.body.code, 'APP_CHECK_APP_FORBIDDEN');

    // T2: Usuario sin autenticación
    const noAuth = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: { 'X-Firebase-AppCheck': 'appcheck_valid_android' },
      body: { message: 'Hola', requestId: 'req_no_auth_01' },
    });
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.body.code, 'AUTH_TOKEN_MISSING');

    const badJwt = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer forged_jwt_secret',
      },
    });
    assert.equal(badJwt.status, 401);
    assert.equal(badJwt.body.code, 'AUTH_TOKEN_INVALID');

    // T3: Usuario con email no verificado
    const unverifiedUsage = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_unverified',
      },
    });
    assert.equal(unverifiedUsage.status, 403);
    assert.equal(unverifiedUsage.body.code, 'EMAIL_NOT_VERIFIED');

    const unverifiedChat = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_unverified',
      },
      body: { message: 'Hola', requestId: 'req_unverified_01' },
    });
    assert.equal(unverifiedChat.status, 403);
    assert.equal(unverifiedChat.body.code, 'EMAIL_NOT_VERIFIED');

    // T4: Usuario sin consentimiento RGPD (no reserva cuota ni llama a Gemini)
    geminiCallCount = 0;
    const usageBeforeConsent = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
    });
    assert.equal(usageBeforeConsent.status, 200);
    const consentBefore = usageBeforeConsent.body.consent as Record<string, unknown>;
    assert.equal(consentBefore.accepted, false);
    assert.equal(consentBefore.policyVersion, null);
    assert.equal(consentBefore.updatedAt, null);
    assert.equal('granted' in consentBefore, false);
    assert.equal('version' in consentBefore, false);

    // Reject payloads attempting legacy/wrong keys: granted or version
    for (const badConsentKeys of [
      { granted: true },
      { granted: true, policyVersion: '2026-12' },
      { accepted: true, version: '2026-12' },
      { granted: true, version: '2026-12' },
    ]) {
      const rejectLegacyConsent = await apiJson(
        baseUrl,
        'POST',
        '/api/v1/assistant/consent',
        {
          headers: {
            'X-Firebase-AppCheck': 'appcheck_valid_android',
            Authorization: 'Bearer tok_no_consent',
          },
          body: badConsentKeys,
        }
      );
      assert.equal(rejectLegacyConsent.status, 400);
      assert.equal(rejectLegacyConsent.body.code, 'INVALID_CONSENT_PAYLOAD');
    }

    const noConsentRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
      body: { message: '¿Cuánto necesito de entrada?', requestId: 'req_noconsent_01' },
    });
    assert.equal(noConsentRes.status, 403);
    assert.equal(noConsentRes.body.code, 'GDPR_CONSENT_REQUIRED');
    assert.equal(geminiCallCount, 0);

    // Grant consent via POST /consent -> verify GET /usage -> then chat succeeds -> revoke -> blocked again
    const grantConsent = await apiJson(baseUrl, 'POST', '/api/v1/assistant/consent', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
      body: { accepted: true, policyVersion: '2026-12' },
    });
    assert.equal(grantConsent.status, 200);
    const consentGranted = grantConsent.body.consent as Record<string, unknown>;
    assert.equal(consentGranted.accepted, true);
    assert.equal(consentGranted.policyVersion, '2026-12');
    assert.equal(typeof consentGranted.updatedAt, 'string');
    assert.ok(Number.isFinite(Date.parse(String(consentGranted.updatedAt))));
    assert.equal(
      new Date(String(consentGranted.updatedAt)).toISOString(),
      consentGranted.updatedAt
    );
    assert.equal('granted' in consentGranted, false);
    assert.equal('version' in consentGranted, false);

    const usageAfterConsent = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
    });
    assert.equal(usageAfterConsent.status, 200);
    const consentAfter = usageAfterConsent.body.consent as Record<string, unknown>;
    assert.equal(consentAfter.accepted, true);
    assert.equal(consentAfter.policyVersion, '2026-12');
    assert.equal(typeof consentAfter.updatedAt, 'string');
    assert.ok(Number.isFinite(Date.parse(String(consentAfter.updatedAt))));
    assert.equal(
      new Date(String(consentAfter.updatedAt)).toISOString(),
      consentAfter.updatedAt
    );
    assert.equal('granted' in consentAfter, false);
    assert.equal('version' in consentAfter, false);

    const afterConsent = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
      body: { message: '¿Cuánto necesito de entrada?', requestId: 'req_after_consent_01' },
    });
    assert.equal(afterConsent.status, 200);
    assert.equal(geminiCallCount, 1);

    const revokeConsent = await apiJson(baseUrl, 'POST', '/api/v1/assistant/consent', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
      body: { accepted: false },
    });
    assert.equal(revokeConsent.status, 200);

    const afterRevoke = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_no_consent',
      },
      body: { message: 'Otra pregunta', requestId: 'req_after_revoke_01' },
    });
    assert.equal(afterRevoke.status, 403);
    assert.equal(afterRevoke.body.code, 'GDPR_CONSENT_REQUIRED');

    // T5: Planes y límites correctos en GET /usage (y bloqueo de suplantación de plan en body)
    for (const [token, expectedTier, expectedLimit] of [
      ['tok_free', 'FREE', 5],
      ['tok_kit', 'HOMEBUYER_KIT', 15],
      ['tok_premium', 'PREMIUM', 50],
      ['tok_bundle', 'BUNDLE', 75],
    ] as const) {
      const uRes = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
        headers: {
          'X-Firebase-AppCheck': 'appcheck_valid_android',
          Authorization: `Bearer ${token}`,
        },
      });
      assert.equal(uRes.status, 200);
      assert.equal(uRes.body.planTier, expectedTier);
      assert.equal((uRes.body.usage as { dailyLimit: number }).dailyLimit, expectedLimit);
    }

    // T6: Acceso a datos de otros usuarios rechazado
    const crossQuery = await apiJson(
      baseUrl,
      'GET',
      '/api/v1/assistant/usage?uid=uid_premium',
      {
        headers: {
          'X-Firebase-AppCheck': 'appcheck_valid_android',
          Authorization: 'Bearer tok_free',
        },
      }
    );
    assert.equal(crossQuery.status, 403);
    assert.equal(crossQuery.body.code, 'CROSS_USER_ACCESS_FORBIDDEN');

    const crossHeader = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
        'x-user-id': 'uid_premium',
      },
      body: { message: 'Hola', requestId: 'req_cross_hdr_01' },
    });
    assert.equal(crossHeader.status, 403);
    assert.equal(crossHeader.body.code, 'CROSS_USER_ACCESS_FORBIDDEN');

    const crossBody = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: { message: 'Hola', uid: 'uid_premium', requestId: 'req_cross_body_01' },
    });
    assert.equal(crossBody.status, 403);
    assert.equal(crossBody.body.code, 'UNTRUSTED_UID_PARAMETER');

    // T7: Reservas y liberaciones de cuota (in-flight hold + Gemini error release + expired lock reclaim)
    geminiCallCount = 0;
    geminiBehavior = 'hold';
    const heldEnteredPromise = new Promise<void>((resolve) => {
      holdEntered = resolve;
    });
    const inFlightFreePromise = apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: {
        message: 'Mi consulta secreta de hipoteca 240000',
        requestId: 'req_hold_01',
        context: {
          propertyPrice: 240000,
          email: 'secreto@finantool.es',
          iban: 'ES9121000418450200051332',
          dni: '12345678Z',
        },
      },
    });
    await heldEnteredPromise;

    // While in-flight: reservedToday === 1, usedToday === 0, PII stripped from Gemini context
    const midUsage = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
    });
    assert.equal((midUsage.body.usage as { reservedToday: number }).reservedToday, 1);
    assert.equal((midUsage.body.usage as { usedToday: number }).usedToday, 0);
    assert.equal((midUsage.body.usage as { remainingToday: number }).remainingToday, 4);
    assert.deepEqual(lastGeminiSanitizedContext, { propertyPrice: 240000 });

    // Concurrent duplicate request with SAME requestId while in-flight -> 409 REQUEST_IN_PROGRESS
    const concurrentSameReq = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: {
        message: 'Mi consulta secreta de hipoteca 240000',
        requestId: 'req_hold_01',
        context: {
          propertyPrice: 240000,
          email: 'secreto@finantool.es',
          iban: 'ES9121000418450200051332',
          dni: '12345678Z',
        },
      },
    });
    assert.equal(concurrentSameReq.status, 409);
    assert.equal(concurrentSameReq.body.code, 'REQUEST_IN_PROGRESS');

    holdRelease();
    const completedHoldRes = await inFlightFreePromise;
    assert.equal(completedHoldRes.status, 200);
    assert.equal(
      (completedHoldRes.body.usage as { usedToday: number }).usedToday,
      1
    );
    assert.equal(
      (completedHoldRes.body.usage as { reservedToday: number }).reservedToday,
      0
    );

    // Solicitud duplicada tras completar -> 200 duplicate: true, Gemini NO se vuelve a llamar
    const callsBeforeDup = geminiCallCount;
    const dupCompletedRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: {
        message: 'Mi consulta secreta de hipoteca 240000',
        requestId: 'req_hold_01',
        context: { propertyPrice: 240000 },
      },
    });
    assert.equal(dupCompletedRes.status, 200);
    assert.equal(dupCompletedRes.body.duplicate, true);
    assert.equal(geminiCallCount, callsBeforeDup);
    assert.equal((dupCompletedRes.body.usage as { usedToday: number }).usedToday, 1);

    // Mismo requestId con distinto payload -> 409 IDEMPOTENCY_CONFLICT
    const idemConflictRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: {
        message: 'Payload modificado distinto',
        requestId: 'req_hold_01',
      },
    });
    assert.equal(idemConflictRes.status, 409);
    assert.equal(idemConflictRes.body.code, 'IDEMPOTENCY_CONFLICT');

    // T8: Error de Gemini -> libera la reserva y NO consume cuota
    geminiBehavior = 'fail';
    const failGeminiRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: { message: 'Consulta con fallo', requestId: 'req_fail_recover_01' },
    });
    assert.equal(failGeminiRes.status, 502);
    assert.equal(failGeminiRes.body.code, 'GEMINI_UPSTREAM_ERROR');

    const usageAfterFail = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
    });
    assert.equal((usageAfterFail.body.usage as { usedToday: number }).usedToday, 1);
    assert.equal((usageAfterFail.body.usage as { reservedToday: number }).reservedToday, 0);

    // Retry with same requestId after released failure succeeds cleanly
    geminiBehavior = 'ok';
    const retryAfterFail = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: { message: 'Consulta con fallo', requestId: 'req_fail_recover_01' },
    });
    assert.equal(retryAfterFail.status, 200);
    assert.equal((retryAfterFail.body.usage as { usedToday: number }).usedToday, 2);

    // T9: Solicitudes concurrentes sobre el último hueco de cuota (FREE = 5; usedToday = 2 -> consumimos 2 más -> queda 1 hueco)
    for (let i = 1; i <= 2; i++) {
      const r = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
        headers: {
          'X-Firebase-AppCheck': 'appcheck_valid_android',
          Authorization: 'Bearer tok_free',
        },
        body: { message: `Consulta ${i}`, requestId: `req_fill_slot_${i}` },
      });
      assert.equal(r.status, 200);
    }

    // Ahora usedToday=4 de 5 (solo 1 hueco disponible). Lanzamos 5 peticiones concurrentes distintas:
    const callsBeforeRace = geminiCallCount;
    const raceResults = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
          headers: {
            'X-Firebase-AppCheck': 'appcheck_valid_android',
            Authorization: 'Bearer tok_free',
          },
          body: { message: `Race ${n}`, requestId: `req_race_slot_${n}` },
        })
      )
    );
    const raceOk = raceResults.filter((r) => r.status === 200);
    const raceBlocked = raceResults.filter((r) => r.status === 429);
    assert.equal(raceOk.length, 1);
    assert.equal(raceBlocked.length, 4);
    assert.equal(geminiCallCount, callsBeforeRace + 1);
    for (const blocked of raceBlocked) {
      assert.equal(blocked.body.code, 'AI_QUOTA_EXCEEDED');
    }

    // T10: Usuario con cuota agotada + aislamiento entre usuarios (uid_other sigue con 5 disponibles)
    const exhaustedRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_free',
      },
      body: { message: 'Extra', requestId: 'req_exhausted_01' },
    });
    assert.equal(exhaustedRes.status, 429);
    assert.equal(exhaustedRes.body.code, 'AI_QUOTA_EXCEEDED');

    const otherUserRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_other',
      },
      body: { message: 'Consulta independiente', requestId: 'req_hold_01' },
    });
    assert.equal(otherUserRes.status, 200);
    assert.equal(otherUserRes.body.duplicate, false);
    assert.equal((otherUserRes.body.usage as { usedToday: number }).usedToday, 1);

    // T11: Límites de entrada y salida (mensaje largo, historial largo, contexto grande, salida truncada)
    const tooLongMsg = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
      body: { message: 'X'.repeat(201), requestId: 'req_long_msg_01' },
    });
    assert.equal(tooLongMsg.status, 400);
    assert.equal(tooLongMsg.body.code, 'AI_MESSAGE_TOO_LONG');

    const tooMuchHistory = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
      body: {
        message: 'Hola',
        requestId: 'req_long_hist_01',
        history: [
          { role: 'user', content: '1' },
          { role: 'assistant', content: '2' },
          { role: 'user', content: '3' },
        ],
      },
    });
    assert.equal(tooMuchHistory.status, 400);
    assert.equal(tooMuchHistory.body.code, 'AI_CONTEXT_TOO_LARGE');

    const tooBigContext = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
      body: {
        message: 'Hola',
        requestId: 'req_big_ctx_01',
        context: { screen: 'Z'.repeat(350) },
      },
    });
    assert.equal(tooBigContext.status, 400);
    assert.equal(tooBigContext.body.code, 'AI_CONTEXT_TOO_LARGE');

    geminiBehavior = 'oversized';
    const truncatedRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
      body: { message: 'Dame resumen', requestId: 'req_out_limit_01' },
    });
    assert.equal(truncatedRes.status, 200);
    assert.equal(truncatedRes.body.truncated, true);
    assert.ok(String(truncatedRes.body.reply).length <= 350);
    geminiBehavior = 'ok';

    // T12: Kill switch (env y Firestore runtime)
    envKillSwitchOff = true;
    const callsBeforeKill = geminiCallCount;
    const killEnvRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
      body: { message: 'Hola', requestId: 'req_kill_env_01' },
    });
    assert.equal(killEnvRes.status, 503);
    assert.equal(killEnvRes.body.code, 'AI_DISABLED');
    assert.equal(geminiCallCount, callsBeforeKill);

    const usageWhenKilled = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
    });
    assert.equal(usageWhenKilled.status, 200);
    assert.equal(usageWhenKilled.body.assistantEnabled, false);

    envKillSwitchOff = false;
    store.killSwitchDoc = { enabled: false, message: 'Mantenimiento programado IA' };
    const killFsRes = await apiJson(baseUrl, 'POST', '/api/v1/assistant/chat', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_premium',
      },
      body: { message: 'Hola', requestId: 'req_kill_fs_01' },
    });
    assert.equal(killFsRes.status, 503);
    assert.equal(killFsRes.body.code, 'AI_DISABLED');
    assert.equal(killFsRes.body.error, 'Mantenimiento programado IA');
    store.killSwitchDoc = null;

    // T13: Rate limiter check (HTTP 429 + Retry-After header via tight limiter)
    const tightRl = new SlidingWindowRateLimiter(
      { windowMs: 60_000, maxRequestsPerUser: 2, maxRequestsPerIp: 50 },
      () => currentTimeMs
    );
    const { app: rlApp } = await createApp({
      production: true,
      distDir: path.resolve(process.cwd(), 'dist'),
      assistantDeps: {
        nowFn: () => new Date(currentTimeMs),
        store,
        callGemini: callGeminiMock,
        rateLimiter: tightRl,
        getConfig: () =>
          resolveAiServerConfig({
            AI_ASSISTANT_ENABLED: 'true',
            FIREBASE_APP_CHECK_ENFORCED: 'true',
          }),
        verifyAppCheck: async () => ({ appId: '1:android:finantool' }),
        verifyToken: async () => ({
          uid: 'uid_bundle',
          email: 'uid_bundle@finantool.es',
          emailVerified: true,
        }),
      },
    });
    const rlServer = http.createServer(rlApp);
    await new Promise<void>((resolve) => rlServer.listen(0, '127.0.0.1', resolve));
    const rlAddr = rlServer.address();
    assert.ok(rlAddr && typeof rlAddr === 'object');
    const rlBaseUrl = `http://127.0.0.1:${rlAddr.port}`;
    try {
      for (const n of [1, 2]) {
        const okRes = await apiJson(rlBaseUrl, 'POST', '/api/v1/assistant/chat', {
          headers: {
            'X-Firebase-AppCheck': 'appcheck_valid_android',
            Authorization: 'Bearer tok_bundle',
          },
          body: { message: `RL ${n}`, requestId: `req_rl_http_${n}` },
        });
        assert.equal(okRes.status, 200);
      }
      const http429 = await apiJson(rlBaseUrl, 'POST', '/api/v1/assistant/chat', {
        headers: {
          'X-Firebase-AppCheck': 'appcheck_valid_android',
          Authorization: 'Bearer tok_bundle',
        },
        body: { message: 'RL 3', requestId: 'req_rl_http_3' },
      });
      assert.equal(http429.status, 429);
      assert.equal(http429.body.code, 'RATE_LIMIT_EXCEEDED');
      assert.ok(Number(http429.headers.get('retry-after')) >= 1);
    } finally {
      await new Promise<void>((resolve) => rlServer.close(() => resolve()));
    }

    // T13b: Expired reservation reclamation after TTL
    store.seedUser('uid_stale', {
      plan: 'free',
      hasPurchasedKit: false,
      aiConsent: { accepted: true, policyVersion: 'v1' },
    });
    const staleDate = new Date(currentTimeMs).toISOString().slice(0, 10);
    const staleReset = new Date(
      Date.UTC(2026, 11, 23, 0, 0, 0, 0)
    ).toISOString();
    // Simulate a crashed reservation (reservedCount = 1, expiresAtMs = now + TTL)
    await store.reserveQuota({
      uid: 'uid_stale',
      requestId: 'req_crashed_worker_01',
      requestHash: 'hash_abc',
      dateKey: staleDate,
      resetAt: staleReset,
      nowMs: currentTimeMs,
    });
    // Advance clock past TTL and retry same requestId -> reclaims stale slot without double counting!
    const reclaimed = await store.reserveQuota({
      uid: 'uid_stale',
      requestId: 'req_crashed_worker_01',
      requestHash: 'hash_abc',
      dateKey: staleDate,
      resetAt: staleReset,
      nowMs: currentTimeMs + AI_RESERVATION_TTL_MS + 1000,
    });
    assert.equal(reclaimed.kind, 'reserved');
    if (reclaimed.kind === 'reserved') {
      assert.equal(reclaimed.usage.reservedToday, 1);
      assert.equal(reclaimed.usage.usedToday, 0);
    }

    // T15: Expired App Check token & Consent profile safety (new vs existing + tampering rejection)
    const expiredAppCheck = await apiJson(baseUrl, 'GET', '/api/v1/assistant/usage', {
      headers: {
        Authorization: 'Bearer tok_free',
        'X-Firebase-AppCheck': 'appcheck_expired',
      },
    });
    assert.equal(expiredAppCheck.status, 401);
    assert.equal(expiredAppCheck.body.code, 'APP_CHECK_EXPIRED');

    // Brand-new user without users/{uid} calls POST /consent -> creates full compatible profile (never partial)
    const newProfileConsent = await apiJson(baseUrl, 'POST', '/api/v1/assistant/consent', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_new_user',
      },
      body: { accepted: true, policyVersion: 'v1' },
    });
    assert.equal(newProfileConsent.status, 200);
    const createdDoc = store.users.get('uid_brand_new');
    assert.ok(createdDoc);
    assert.equal(createdDoc.uid, 'uid_brand_new');
    assert.equal(createdDoc.email, 'uid_brand_new@finantool.es');
    assert.equal(typeof createdDoc.displayName, 'string');
    assert.ok(String(createdDoc.displayName).length > 0);
    assert.equal(createdDoc.plan, 'free');
    assert.equal(createdDoc.subscriptionStatus, 'none');
    assert.equal(createdDoc.hasPurchasedKit, false);
    assert.ok(createdDoc.createdAt instanceof Date);
    assert.ok(createdDoc.updatedAt instanceof Date);

    // Reject commercial/profile tampering on POST /consent
    for (const badConsentBody of [
      { accepted: true, plan: 'premium' },
      { accepted: true, entitlements: { homebuyerKit: true } },
      { accepted: true, hasPurchasedKit: true },
      { accepted: true, displayName: 'Hacker' },
    ]) {
      const tamperConsent = await apiJson(baseUrl, 'POST', '/api/v1/assistant/consent', {
        headers: {
          'X-Firebase-AppCheck': 'appcheck_valid_android',
          Authorization: 'Bearer tok_new_user',
        },
        body: badConsentBody,
      });
      assert.equal(tamperConsent.status, 403);
      assert.equal(tamperConsent.body.code, 'FORBIDDEN_CONSENT_FIELDS');
    }

    const unknownFieldConsent = await apiJson(baseUrl, 'POST', '/api/v1/assistant/consent', {
      headers: {
        'X-Firebase-AppCheck': 'appcheck_valid_android',
        Authorization: 'Bearer tok_new_user',
      },
      body: { accepted: true, unexpectedKey: 123 },
    });
    assert.equal(unknownFieldConsent.status, 400);
    assert.equal(unknownFieldConsent.body.code, 'INVALID_CONSENT_PAYLOAD');

    // T16: Real createFirestoreAiStore() transactional tests (non-existent vs existing profile + TTL Timestamp)
    const docsMap = new Map<string, Record<string, unknown>>();
    const makeDocRef = (docPath: string) => ({
      path: docPath,
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${docPath}/${sub}/${subId}`),
      }),
      async get() {
        const d = docsMap.get(docPath);
        return { exists: Boolean(d), data: () => (d ? { ...d } : undefined) };
      },
    });
    const fakeFirestore = {
      collection: (col: string) => ({
        doc: (id: string) => makeDocRef(`${col}/${id}`),
      }),
      async runTransaction<T>(
        fn: (tx: {
          get: (ref: { path: string }) => Promise<{ exists: boolean; data: () => Record<string, unknown> | undefined }>;
          set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => void;
          update: (ref: { path: string }, data: Record<string, unknown>) => void;
        }) => Promise<T>
      ): Promise<T> {
        const tx = {
          async get(ref: { path: string }) {
            const d = docsMap.get(ref.path);
            return { exists: Boolean(d), data: () => (d ? { ...d } : undefined) };
          },
          set(ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) {
            const prev = opts?.merge ? docsMap.get(ref.path) ?? {} : {};
            docsMap.set(ref.path, { ...prev, ...data });
          },
          update(ref: { path: string }, data: Record<string, unknown>) {
            const prev = docsMap.get(ref.path);
            if (!prev) {
              throw new Error(`Document ${ref.path} must exist for tx.update`);
            }
            docsMap.set(ref.path, { ...prev, ...data });
          },
        };
        return fn(tx);
      },
    } as unknown as Firestore;

    const realFsStore = createFirestoreAiStore(() => fakeFirestore);
    const consentTimeMs = Date.UTC(2026, 11, 22, 12, 0, 0);

    // 16a. Non-existent profile creates full valid Firestore profile
    await realFsStore.setConsent('uid_fs_new', true, 'v1', consentTimeMs, {
      email: 'nuevo@finantool.es',
    });
    const fsNewDoc = docsMap.get('users/uid_fs_new');
    assert.ok(fsNewDoc);
    assert.equal(fsNewDoc.uid, 'uid_fs_new');
    assert.equal(fsNewDoc.email, 'nuevo@finantool.es');
    assert.equal(fsNewDoc.displayName, 'nuevo');
    assert.equal(fsNewDoc.plan, 'free');
    assert.equal(fsNewDoc.subscriptionStatus, 'none');
    assert.equal(fsNewDoc.hasPurchasedKit, false);
    assert.ok(fsNewDoc.createdAt !== undefined);
    assert.ok(fsNewDoc.updatedAt !== undefined);
    assert.equal((fsNewDoc.aiConsent as { accepted: boolean }).accepted, true);

    // 16b. Existing profile preserves displayName, email, plan, entitlements, createdAt, stripeCustomerId
    const originalCreatedAt = Timestamp.fromMillis(Date.UTC(2026, 0, 1));
    docsMap.set('users/uid_fs_existing', {
      uid: 'uid_fs_existing',
      email: 'maria@finantool.es',
      displayName: 'María García',
      plan: 'premium',
      subscriptionStatus: 'active',
      hasPurchasedKit: true,
      stripeCustomerId: 'cus_preserved_123',
      entitlements: { propertyComparator: true, homebuyerKit: true },
      createdAt: originalCreatedAt,
      updatedAt: originalCreatedAt,
    });
    await realFsStore.setConsent('uid_fs_existing', true, 'v2', consentTimeMs, {
      email: 'other-should-not-overwrite@finantool.es',
    });
    const fsExistingDoc = docsMap.get('users/uid_fs_existing');
    assert.ok(fsExistingDoc);
    assert.equal(fsExistingDoc.displayName, 'María García');
    assert.equal(fsExistingDoc.email, 'maria@finantool.es');
    assert.equal(fsExistingDoc.plan, 'premium');
    assert.equal(fsExistingDoc.subscriptionStatus, 'active');
    assert.equal(fsExistingDoc.hasPurchasedKit, true);
    assert.equal(fsExistingDoc.stripeCustomerId, 'cus_preserved_123');
    assert.equal(fsExistingDoc.createdAt, originalCreatedAt);
    assert.deepEqual(fsExistingDoc.entitlements, {
      propertyComparator: true,
      homebuyerKit: true,
    });
    assert.equal((fsExistingDoc.aiConsent as { accepted: boolean }).accepted, true);
    assert.equal((fsExistingDoc.aiConsent as { policyVersion: string }).policyVersion, 'v2');

    // 16c. Verify aiRequests TTL field expiresAt is written as Firestore Timestamp (+7 days) and preserved on confirmQuota
    const reserveRes = await realFsStore.reserveQuota({
      uid: 'uid_fs_existing',
      requestId: 'req_ttl_check_01',
      requestHash: 'hash_ttl',
      dateKey: '2026-12-22',
      resetAt: '2026-12-23T00:00:00.000Z',
      nowMs: consentTimeMs,
    });
    assert.equal(reserveRes.kind, 'reserved');
    const reqDocBefore = docsMap.get('users/uid_fs_existing/aiRequests/req_ttl_check_01');
    assert.ok(reqDocBefore);
    assert.ok(reqDocBefore.expiresAt instanceof Timestamp);
    assert.equal(
      (reqDocBefore.expiresAt as Timestamp).toMillis(),
      consentTimeMs + AI_REQUEST_RECORD_RETENTION_MS
    );

    await realFsStore.confirmQuota({
      uid: 'uid_fs_existing',
      requestId: 'req_ttl_check_01',
      dateKey: '2026-12-22',
      resetAt: '2026-12-23T00:00:00.000Z',
      nowMs: consentTimeMs + 500,
      model: 'gemini-helium',
      inputTokens: 10,
      outputTokens: 20,
    });
    const reqDocAfter = docsMap.get('users/uid_fs_existing/aiRequests/req_ttl_check_01');
    assert.ok(reqDocAfter);
    assert.equal(reqDocAfter.status, 'completed');
    assert.ok(reqDocAfter.expiresAt instanceof Timestamp);
    assert.equal(
      (reqDocAfter.expiresAt as Timestamp).toMillis(),
      consentTimeMs + AI_REQUEST_RECORD_RETENTION_MS
    );
    assert.ok(FieldValue.serverTimestamp() !== undefined);

    // T14: Privacy check — zero prompts, financial figures, or tokens in logs
    const joinedLogs = capturedLogs.join('\n');
    assert.ok(!joinedLogs.includes('Mi consulta secreta de hipoteca 240000'));
    assert.ok(!joinedLogs.includes('secreto@finantool.es'));
    assert.ok(!joinedLogs.includes('ES9121000418450200051332'));
    assert.ok(!joinedLogs.includes('12345678Z'));
    assert.ok(!joinedLogs.includes('tok_free'));
    assert.ok(!joinedLogs.includes('appcheck_valid_android'));
  } finally {
    console.info = origInfo;
    console.warn = origWarn;
    console.error = origError;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log('AI_ASSISTANT_SECURITY_TESTS_PASSED');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('AI_ASSISTANT_SECURITY_TESTS_FAILED:', err);
    process.exit(1);
  });
