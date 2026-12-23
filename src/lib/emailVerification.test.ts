import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ActionCodeSettings, User } from 'firebase/auth';
import { createApp } from '../../server.ts';
import {
  BillingApiError,
  openStripePortal,
  startStripeCheckout,
} from './billingApi.ts';
import {
  PRODUCTION_APP_URL,
  VerificationCooldownError,
  buildEmailVerificationActionCodeSettings,
  clearVerificationCooldown,
  getResendCooldownRemainingSeconds,
  processEmailVerificationAction,
  refreshUserVerificationSession,
  resolveSafePostVerificationRedirect,
  sendVerificationEmailWithCooldown,
  type ReloadableAuthUser,
} from './emailVerification.ts';
import type {
  StripeCheckoutApiClient,
  StripeUserStore,
} from '../server/stripeRoutes.ts';
import { resolveServerEntitlementsFromUserData } from '../server/firebaseAdmin.ts';

function createMockMutableFirebaseUser(options: {
  uid: string;
  email: string;
  initialEmailVerified: boolean;
  verifyOnReload?: boolean;
}) {
  let tokenVersion = 0;
  let reloadCalls = 0;
  const getIdTokenForceFlags: boolean[] = [];

  const user = {
    uid: options.uid,
    email: options.email,
    emailVerified: options.initialEmailVerified,
    async reload() {
      reloadCalls += 1;
      if (options.verifyOnReload) {
        // Mirrors real Firebase Web SDK behavior: mutates emailVerified in-place on the same object
        user.emailVerified = true;
      }
    },
    async getIdToken(forceRefresh = false) {
      getIdTokenForceFlags.push(Boolean(forceRefresh));
      if (forceRefresh) {
        tokenVersion += 1;
      }
      if (user.emailVerified && tokenVersion > 0) {
        return `fresh_verified_token_${options.uid}_v${tokenVersion}`;
      }
      return `stale_unverified_token_${options.uid}`;
    },
  };

  return {
    user: user as unknown as User,
    raw: user,
    getStats: () => ({
      reloadCalls,
      tokenVersion,
      getIdTokenForceFlags: [...getIdTokenForceFlags],
    }),
  };
}

async function runEmailVerificationTests(): Promise<void> {
  clearVerificationCooldown();

  // ---------------------------------------------------------------------------
  // 1. Registro y envío de correo de verificación con ActionCodeSettings + cooldown
  // ---------------------------------------------------------------------------
  {
    const settings = buildEmailVerificationActionCodeSettings();
    assert.equal(settings.url, `${PRODUCTION_APP_URL}/?emailVerified=1`);
    assert.equal(settings.handleCodeInApp, false);

    const mock = createMockMutableFirebaseUser({
      uid: 'uid_reg_1',
      email: 'nuevo@finantool.es',
      initialEmailVerified: false,
    });

    const sentCalls: Array<{ uid: string; settings: ActionCodeSettings }> = [];
    const baseNow = 1_750_000_000_000;

    const firstResult = await sendVerificationEmailWithCooldown(mock.user, {
      nowMs: baseNow,
      cooldownMs: 60_000,
      sendEmailVerificationFn: async (u, acs) => {
        sentCalls.push({ uid: u.uid, settings: acs });
      },
    });

    assert.equal(firstResult.sent, true);
    assert.equal(firstResult.cooldownSeconds, 60);
    assert.equal(firstResult.continueUrl, 'https://finantool.ai.studio/?emailVerified=1');
    assert.equal(sentCalls.length, 1);
    assert.equal(sentCalls[0].settings.url, 'https://finantool.ai.studio/?emailVerified=1');

    // Cooldown anti-abuse blocks immediate resend
    assert.equal(
      getResendCooldownRemainingSeconds('uid_reg_1', baseNow + 15_000, 60_000),
      45
    );
    await assert.rejects(
      () =>
        sendVerificationEmailWithCooldown(mock.user, {
          nowMs: baseNow + 15_000,
          cooldownMs: 60_000,
          sendEmailVerificationFn: async (u, acs) => {
            sentCalls.push({ uid: u.uid, settings: acs });
          },
        }),
      (err: unknown) =>
        err instanceof VerificationCooldownError &&
        err.code === 'auth/verification-cooldown' &&
        err.remainingSeconds === 45
    );
    assert.equal(sentCalls.length, 1);

    // Resend allowed again after cooldown expires
    const secondResult = await sendVerificationEmailWithCooldown(mock.user, {
      nowMs: baseNow + 61_000,
      cooldownMs: 60_000,
      sendEmailVerificationFn: async (u, acs) => {
        sentCalls.push({ uid: u.uid, settings: acs });
      },
    });
    assert.equal(secondResult.sent, true);
    assert.equal(sentCalls.length, 2);
    clearVerificationCooldown('uid_reg_1');
  }

  // ---------------------------------------------------------------------------
  // 2. Verificación correcta con oobCode en /auth/action + seguridad (sin fugas ni open-redirect)
  // ---------------------------------------------------------------------------
  {
    const secretOobCode = 'SUPER_SECRET_OOB_CODE_987654321';
    const mock = createMockMutableFirebaseUser({
      uid: 'uid_action_ok',
      email: 'verificado@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: true,
    });

    const appliedCodes: string[] = [];
    const result = await processEmailVerificationAction(
      `?mode=verifyEmail&oobCode=${encodeURIComponent(secretOobCode)}&continueUrl=${encodeURIComponent('https://finantool.ai.studio/?emailVerified=1')}`,
      {
        applyActionCodeFn: async (code) => {
          appliedCodes.push(code);
        },
        getCurrentUser: () => mock.raw,
        currentOrigin: 'https://finantool.ai.studio',
      }
    );

    assert.equal(appliedCodes.length, 1);
    assert.equal(appliedCodes[0], secretOobCode);
    assert.equal(result.status, 'verified');
    assert.equal(result.emailVerified, true);
    assert.equal(result.sessionRefreshed, true);
    assert.equal(result.redirectUrl, 'https://finantool.ai.studio/?emailVerified=1');

    // Confirm reload() and getIdToken(true) ran
    const stats = mock.getStats();
    assert.equal(stats.reloadCalls, 1);
    assert.deepEqual(stats.getIdTokenForceFlags, [true]);

    // Confirm oobCode is never leaked in output
    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes(secretOobCode), false);

    // Open-redirect attempts must be rejected and fall back safely to FinanTool
    const safeFromEvil = resolveSafePostVerificationRedirect(
      'https://evil.example.com/steal?oobCode=abc',
      'https://finantool.ai.studio'
    );
    assert.equal(safeFromEvil, 'https://finantool.ai.studio/?emailVerified=1');
    assert.equal(safeFromEvil.includes('evil.example.com'), false);
    assert.equal(safeFromEvil.includes('oobCode'), false);

    // Pending checkout routes user to #precios automatically
    const withPendingCheckout = await processEmailVerificationAction(
      `?mode=verifyEmail&oobCode=valid_code_2`,
      {
        applyActionCodeFn: async () => {},
        getCurrentUser: () => mock.raw,
        currentOrigin: 'https://finantool.ai.studio',
        pendingCheckout: { product: 'premium', createdAt: Date.now() },
      }
    );
    assert.equal(
      withPendingCheckout.redirectUrl,
      'https://finantool.ai.studio/?emailVerified=1#precios'
    );
  }

  // ---------------------------------------------------------------------------
  // 3. Código inválido o caducado (expired, invalid, ya usado, parámetros faltantes)
  // ---------------------------------------------------------------------------
  {
    const expiredCode = 'EXPIRED_CODE_SHOULD_NOT_LEAK';
    const expiredResult = await processEmailVerificationAction(
      `?mode=verifyEmail&oobCode=${expiredCode}`,
      {
        applyActionCodeFn: async () => {
          const err = new Error('Expired') as Error & { code?: string };
          err.code = 'auth/expired-action-code';
          throw err;
        },
        currentOrigin: 'https://finantool.ai.studio',
      }
    );
    assert.equal(expiredResult.status, 'expired');
    assert.equal(expiredResult.emailVerified, false);
    assert.equal(expiredResult.errorCode, 'auth/expired-action-code');
    assert.equal(JSON.stringify(expiredResult).includes(expiredCode), false);

    const unverifiedMock = createMockMutableFirebaseUser({
      uid: 'uid_still_unverified',
      email: 'pendiente@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: false,
    });
    const invalidResult = await processEmailVerificationAction(
      '?mode=verifyEmail&oobCode=INVALID_CODE_XYZ',
      {
        applyActionCodeFn: async () => {
          const err = new Error('Invalid') as Error & { code?: string };
          err.code = 'auth/invalid-action-code';
          throw err;
        },
        getCurrentUser: () => unverifiedMock.raw,
        currentOrigin: 'https://finantool.ai.studio',
      }
    );
    assert.equal(invalidResult.status, 'invalid');
    assert.equal(invalidResult.emailVerified, false);
    assert.equal(invalidResult.errorCode, 'auth/invalid-action-code');
    assert.equal(JSON.stringify(invalidResult).includes('INVALID_CODE_XYZ'), false);

    // If the link was already consumed by the same user, reload detects emailVerified=true
    const alreadyVerifiedMock = createMockMutableFirebaseUser({
      uid: 'uid_already_verified',
      email: 'ya@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: true,
    });
    const alreadyUsedResult = await processEmailVerificationAction(
      '?mode=verifyEmail&oobCode=ALREADY_USED_CODE',
      {
        applyActionCodeFn: async () => {
          const err = new Error('Already used') as Error & { code?: string };
          err.code = 'auth/invalid-action-code';
          throw err;
        },
        getCurrentUser: () => alreadyVerifiedMock.raw,
        currentOrigin: 'https://finantool.ai.studio',
      }
    );
    assert.equal(alreadyUsedResult.status, 'verified');
    assert.equal(alreadyUsedResult.emailVerified, true);
    assert.equal(alreadyUsedResult.sessionRefreshed, true);

    // Missing oobCode or wrong mode must never call applyActionCodeFn
    let applyCalledOnBadParams = false;
    const missingCodeResult = await processEmailVerificationAction(
      '?mode=verifyEmail',
      {
        applyActionCodeFn: async () => {
          applyCalledOnBadParams = true;
        },
        currentOrigin: 'https://finantool.ai.studio',
      }
    );
    assert.equal(applyCalledOnBadParams, false);
    assert.equal(missingCodeResult.status, 'invalid');

    const unsupportedModeResult = await processEmailVerificationAction(
      '?mode=recoverEmail&oobCode=abc',
      {
        applyActionCodeFn: async () => {
          applyCalledOnBadParams = true;
        },
        currentOrigin: 'https://finantool.ai.studio',
      }
    );
    assert.equal(applyCalledOnBadParams, false);
    assert.equal(unsupportedModeResult.status, 'invalid');
  }

  // ---------------------------------------------------------------------------
  // 4 & 5. Actualización de emailVerified tras reload() y renovación con getIdToken(true)
  // ---------------------------------------------------------------------------
  {
    const mock = createMockMutableFirebaseUser({
      uid: 'uid_reload_sync',
      email: 'sync@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: true,
    });

    assert.equal(mock.raw.emailVerified, false);
    const refreshed = await refreshUserVerificationSession<ReloadableAuthUser>(
      mock.raw,
      () => mock.raw
    );
    assert.equal(refreshed.emailVerified, true);
    assert.equal(
      refreshed.idToken,
      'fresh_verified_token_uid_reload_sync_v1'
    );
    assert.equal(mock.getStats().reloadCalls, 1);
    assert.deepEqual(mock.getStats().getIdTokenForceFlags, [true]);
  }

  // ---------------------------------------------------------------------------
  // 6, 7 & 8. Integración real con Express + Stripe LIVE (Checkout, Portal y bloqueo)
  // ---------------------------------------------------------------------------
  const tempDistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finantool-auth-dist-'));
  fs.writeFileSync(
    path.join(tempDistDir, 'index.html'),
    '<!doctype html><html><body><div id="root">FinanTool</div></body></html>',
    'utf8'
  );

  const userProfiles = new Map<
    string,
    {
      uid: string;
      email: string;
      stripeCustomerIdLive?: string;
      plan?: 'free' | 'premium';
      subscriptionStatus?: 'none' | 'active';
      hasPurchasedKit?: boolean;
    }
  >([
    [
      'uid_portal_verified',
      {
        uid: 'uid_portal_verified',
        email: 'portal@finantool.es',
        stripeCustomerIdLive: 'cus_live_portal_ok',
        plan: 'premium',
        subscriptionStatus: 'active',
      },
    ],
  ]);

  const mockStore: StripeUserStore = {
    async getUserProfile(uid) {
      return userProfiles.get(uid) ?? null;
    },
    async saveStripeCustomerIdIfMissing(uid, customerId, email) {
      const existing = userProfiles.get(uid);
      if (existing?.stripeCustomerIdLive) {
        return existing.stripeCustomerIdLive;
      }
      userProfiles.set(uid, {
        uid,
        email: email || `${uid}@finantool.es`,
        stripeCustomerIdLive: customerId,
        plan: existing?.plan ?? 'free',
        subscriptionStatus: existing?.subscriptionStatus ?? 'none',
      });
      return customerId;
    },
  };

  const mockStripeClient: StripeCheckoutApiClient = {
    customers: {
      async create() {
        return { id: 'cus_live_newly_verified' };
      },
      async retrieve(id) {
        return {
          id,
          livemode: true,
          metadata: {
            firebaseUid:
              id === 'cus_live_portal_ok'
                ? 'uid_portal_verified'
                : 'uid_checkout_after_verify',
          },
        };
      },
    },
    checkout: {
      sessions: {
        async create() {
          return {
            id: 'cs_live_after_verify_123',
            url: 'https://checkout.stripe.com/c/pay/cs_live_after_verify_123',
          };
        },
      },
    },
    billingPortal: {
      sessions: {
        async create() {
          return {
            url: 'https://billing.stripe.com/p/session/bps_live_after_verify_123',
          };
        },
      },
    },
    subscriptions: {
      async list() {
        return { data: [] };
      },
    },
  };

  const tokenClaims = new Map<
    string,
    { uid: string; email: string; emailVerified: boolean }
  >([
    [
      'stale_unverified_token_uid_checkout_after_verify',
      {
        uid: 'uid_checkout_after_verify',
        email: 'checkout@finantool.es',
        emailVerified: false,
      },
    ],
    [
      'fresh_verified_token_uid_checkout_after_verify_v1',
      {
        uid: 'uid_checkout_after_verify',
        email: 'checkout@finantool.es',
        emailVerified: true,
      },
    ],
    [
      'stale_unverified_token_uid_portal_verified',
      {
        uid: 'uid_portal_verified',
        email: 'portal@finantool.es',
        emailVerified: false,
      },
    ],
    [
      'fresh_verified_token_uid_portal_verified_v1',
      {
        uid: 'uid_portal_verified',
        email: 'portal@finantool.es',
        emailVerified: true,
      },
    ],
    [
      'stale_unverified_token_uid_spoofed_client',
      {
        uid: 'uid_spoofed_client',
        email: 'spoof@finantool.es',
        emailVerified: false,
      },
    ],
  ]);

  const verifyToken = async (idToken: string) => {
    const claims = tokenClaims.get(idToken);
    if (!claims) {
      throw new Error('Invalid token');
    }
    return claims;
  };

  const { httpServer } = await createApp({
    production: true,
    distDir: tempDistDir,
    accountDeps: {
      verifyToken,
      readEntitlements: async (uid) =>
        resolveServerEntitlementsFromUserData(
          uid,
          userProfiles.get(uid) as Record<string, unknown> | undefined,
          Date.now(),
          'live'
        ),
    },
    stripeDeps: {
      verifyToken,
      isStripeDisabled: () => false,
      store: mockStore,
      getStripe: () => ({
        stripe: mockStripeClient,
        config: {
          enabled: true,
          mode: 'live',
          secretKey: 'sk_live_test_placeholder',
          webhookSecret: 'whsec_live_placeholder',
          priceIdPremium: 'price_1UpWm2Jhtc1466YCLS3ESv4H',
          priceIdKit: 'price_1UpWm2Jhtc1466YCx87uThBl',
          appOrigin: 'https://finantool.ai.studio',
        },
      }),
    },
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Verify /auth/action route serves SPA HTML with Referrer-Policy: no-referrer & Cache-Control: no-store
    const authActionRes = await fetch(
      `${baseUrl}/auth/action?mode=verifyEmail&oobCode=demo_code`
    );
    assert.equal(authActionRes.status, 200);
    assert.equal(authActionRes.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(authActionRes.headers.get('cache-control'), 'no-store');
    const authActionHtml = await authActionRes.text();
    assert.ok(authActionHtml.includes('FinanTool'));

    // 6. Stripe Checkout succeeds immediately after verification (reload + getIdToken(true))
    const checkoutMock = createMockMutableFirebaseUser({
      uid: 'uid_checkout_after_verify',
      email: 'checkout@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: true,
    });
    let redirectedCheckoutUrl = '';
    const checkoutUrl = await startStripeCheckout(checkoutMock.user, 'premium', {
      fetchFn: (input, init) =>
        fetch(
          typeof input === 'string' && input.startsWith('/')
            ? `${baseUrl}${input}`
            : input,
          init
        ),
      redirectFn: (url) => {
        redirectedCheckoutUrl = url;
      },
    });
    assert.equal(
      checkoutUrl,
      'https://checkout.stripe.com/c/pay/cs_live_after_verify_123'
    );
    assert.equal(redirectedCheckoutUrl, checkoutUrl);
    assert.equal(checkoutMock.getStats().reloadCalls, 1);
    assert.deepEqual(checkoutMock.getStats().getIdTokenForceFlags, [true]);

    // 7. Stripe Customer Portal succeeds immediately after verification (reload + getIdToken(true))
    const portalMock = createMockMutableFirebaseUser({
      uid: 'uid_portal_verified',
      email: 'portal@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: true,
    });
    let redirectedPortalUrl = '';
    const portalUrl = await openStripePortal(portalMock.user, true, {
      fetchFn: (input, init) =>
        fetch(
          typeof input === 'string' && input.startsWith('/')
            ? `${baseUrl}${input}`
            : input,
          init
        ),
      redirectFn: (url) => {
        redirectedPortalUrl = url;
      },
    });
    assert.equal(
      portalUrl,
      'https://billing.stripe.com/p/session/bps_live_after_verify_123'
    );
    assert.equal(redirectedPortalUrl, portalUrl);
    assert.equal(portalMock.getStats().reloadCalls, 1);
    assert.deepEqual(portalMock.getStats().getIdTokenForceFlags, [true]);

    // 8a. Still-unverified user is blocked on the client AFTER attempting reload()
    const stillUnverifiedMock = createMockMutableFirebaseUser({
      uid: 'uid_still_unverified_billing',
      email: 'unverified@finantool.es',
      initialEmailVerified: false,
      verifyOnReload: false,
    });
    let networkCallsForUnverified = 0;
    await assert.rejects(
      () =>
        startStripeCheckout(stillUnverifiedMock.user, 'kit', {
          fetchFn: async () => {
            networkCallsForUnverified += 1;
            throw new Error('Should not have called backend');
          },
        }),
      (err: unknown) =>
        err instanceof BillingApiError &&
        err.code === 'EMAIL_NOT_VERIFIED' &&
        err.httpStatus === 403
    );
    assert.equal(stillUnverifiedMock.getStats().reloadCalls, 1);
    assert.equal(networkCallsForUnverified, 0);

    await assert.rejects(
      () =>
        openStripePortal(stillUnverifiedMock.user, true, {
          fetchFn: async () => {
            networkCallsForUnverified += 1;
            throw new Error('Should not have called backend');
          },
        }),
      (err: unknown) =>
        err instanceof BillingApiError &&
        err.code === 'EMAIL_NOT_VERIFIED' &&
        err.httpStatus === 403
    );
    assert.equal(networkCallsForUnverified, 0);

    // 8b. Backend anti-bypass: even if frontend state is tampered to emailVerified=true,
    // Express rejects Checkout and Portal with 403 EMAIL_NOT_VERIFIED when token claim is false!
    const checkoutBypassRes = await fetch(
      `${baseUrl}/api/stripe/create-checkout-session`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer stale_unverified_token_uid_spoofed_client',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ product: 'premium' }),
      }
    );
    assert.equal(checkoutBypassRes.status, 403);
    assert.equal(checkoutBypassRes.headers.get('cache-control'), 'no-store');
    const checkoutBypassJson = (await checkoutBypassRes.json()) as {
      code?: string;
    };
    assert.equal(checkoutBypassJson.code, 'EMAIL_NOT_VERIFIED');

    const portalBypassRes = await fetch(
      `${baseUrl}/api/stripe/create-portal-session`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer stale_unverified_token_uid_spoofed_client',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(portalBypassRes.status, 403);
    assert.equal(portalBypassRes.headers.get('cache-control'), 'no-store');
    const portalBypassJson = (await portalBypassRes.json()) as {
      code?: string;
    };
    assert.equal(portalBypassJson.code, 'EMAIL_NOT_VERIFIED');

    // Account entitlements reflects authoritative emailVerified from decoded ID token
    const unverifiedEntRes = await fetch(`${baseUrl}/api/account/entitlements`, {
      headers: {
        Authorization: 'Bearer stale_unverified_token_uid_spoofed_client',
      },
    });
    assert.equal(unverifiedEntRes.status, 200);
    assert.equal(unverifiedEntRes.headers.get('cache-control'), 'no-store');
    const unverifiedEntJson = (await unverifiedEntRes.json()) as {
      emailVerified?: boolean;
    };
    assert.equal(unverifiedEntJson.emailVerified, false);

    const verifiedEntRes = await fetch(`${baseUrl}/api/account/entitlements`, {
      headers: {
        Authorization: 'Bearer fresh_verified_token_uid_portal_verified_v1',
      },
    });
    assert.equal(verifiedEntRes.status, 200);
    assert.equal(verifiedEntRes.headers.get('cache-control'), 'no-store');
    const verifiedEntJson = (await verifiedEntRes.json()) as {
      emailVerified?: boolean;
    };
    assert.equal(verifiedEntJson.emailVerified, true);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    fs.rmSync(tempDistDir, { recursive: true, force: true });
  }

  console.log(
    '✅ All email verification, /auth/action, token refresh, and Stripe LIVE auth-gate tests passed!'
  );
}

runEmailVerificationTests().catch((err) => {
  console.error('❌ Email verification test suite failed:', err);
  process.exit(1);
});
