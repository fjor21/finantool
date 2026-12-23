import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applicationDefault,
  getApp,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getAppCheck, type AppCheck, type VerifyAppCheckTokenOptions } from 'firebase-admin/app-check';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type FirebaseTargetName = 'web' | 'android';

export interface FirebaseTargetConfig {
  target: FirebaseTargetName;
  projectId: string;
  firestoreDatabaseId: string;
}

export const WEB_FIREBASE_TARGET: Readonly<FirebaseTargetConfig> = {
  target: 'web',
  projectId: 'canvas-smile-8vg3r',
  firestoreDatabaseId: 'ai-studio-finantool-ed3fd040-1212-4181-9736-de5c621d3534',
};

export const ANDROID_FIREBASE_TARGET: Readonly<FirebaseTargetConfig> = {
  target: 'android',
  projectId: 'gen-lang-client-0722426543',
  firestoreDatabaseId: 'ai-studio-android-finantoo-673fe35e-26bf-43c0-8237-42e2cb4ed006',
};

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadAppletConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, '../../firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

const appletConfig = loadAppletConfig();

export class FirebaseTargetMismatchError extends Error {
  readonly code = 'FIREBASE_PROJECT_DATABASE_MISMATCH';

  constructor(message: string) {
    super(message);
    this.name = 'FirebaseTargetMismatchError';
  }
}

export function resolveFirebaseTargetConfig(
  env: NodeJS.ProcessEnv = process.env
): FirebaseTargetConfig {
  const rawTarget = (env.FIREBASE_TARGET || '').trim().toLowerCase();

  if (rawTarget === 'android') {
    const explicitAndroidProjectId = (env.FIREBASE_PROJECT_ID || '').trim();
    const explicitAndroidDatabaseId = (
      env.FIRESTORE_DATABASE_ID ||
      env.FIREBASE_DATABASE_ID ||
      ''
    ).trim();

    if (
      explicitAndroidProjectId === WEB_FIREBASE_TARGET.projectId ||
      explicitAndroidDatabaseId === WEB_FIREBASE_TARGET.firestoreDatabaseId
    ) {
      throw new FirebaseTargetMismatchError(
        'FIREBASE_TARGET=android no puede utilizar el proyecto ni la base Firestore web antiguos.'
      );
    }

    const projectId =
      explicitAndroidProjectId || ANDROID_FIREBASE_TARGET.projectId;
    const firestoreDatabaseId =
      explicitAndroidDatabaseId || ANDROID_FIREBASE_TARGET.firestoreDatabaseId;
    assertNoKnownProjectDatabaseMismatch(projectId, firestoreDatabaseId);
    return { target: 'android', projectId, firestoreDatabaseId };
  }

  const explicitProjectId = (
    env.FIREBASE_PROJECT_ID ||
    env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const explicitDatabaseId = (
    env.FIRESTORE_DATABASE_ID ||
    env.FIREBASE_DATABASE_ID ||
    env.VITE_FIREBASE_DATABASE_ID ||
    ''
  ).trim();

  if (rawTarget === 'web') {
    if (
      explicitProjectId === ANDROID_FIREBASE_TARGET.projectId ||
      explicitDatabaseId === ANDROID_FIREBASE_TARGET.firestoreDatabaseId
    ) {
      throw new FirebaseTargetMismatchError(
        'FIREBASE_TARGET=web no puede utilizar el proyecto ni la base Firestore de Android.'
      );
    }

    const projectId =
      explicitProjectId || appletConfig.projectId || WEB_FIREBASE_TARGET.projectId;
    const firestoreDatabaseId =
      explicitDatabaseId ||
      appletConfig.firestoreDatabaseId ||
      WEB_FIREBASE_TARGET.firestoreDatabaseId;
    assertNoKnownProjectDatabaseMismatch(projectId, firestoreDatabaseId);
    return { target: 'web', projectId, firestoreDatabaseId };
  }

  if (explicitProjectId && !explicitDatabaseId) {
    if (explicitProjectId === ANDROID_FIREBASE_TARGET.projectId) {
      throw new FirebaseTargetMismatchError(
        'Se configuró el projectId de Android sin FIRESTORE_DATABASE_ID compatible ni FIREBASE_TARGET=android.'
      );
    }
  }

  const projectId =
    explicitProjectId || appletConfig.projectId || WEB_FIREBASE_TARGET.projectId;
  const firestoreDatabaseId =
    explicitDatabaseId ||
    appletConfig.firestoreDatabaseId ||
    WEB_FIREBASE_TARGET.firestoreDatabaseId;

  assertNoKnownProjectDatabaseMismatch(projectId, firestoreDatabaseId);

  return {
    target:
      projectId === ANDROID_FIREBASE_TARGET.projectId ? 'android' : 'web',
    projectId,
    firestoreDatabaseId,
  };
}

function assertNoKnownProjectDatabaseMismatch(
  projectId: string,
  firestoreDatabaseId: string
): void {
  const isAndroidProject = projectId === ANDROID_FIREBASE_TARGET.projectId;
  const isWebProject = projectId === WEB_FIREBASE_TARGET.projectId;
  const isAndroidDb =
    firestoreDatabaseId === ANDROID_FIREBASE_TARGET.firestoreDatabaseId;
  const isWebDb =
    firestoreDatabaseId === WEB_FIREBASE_TARGET.firestoreDatabaseId;

  if ((isAndroidProject && isWebDb) || (isWebProject && isAndroidDb)) {
    throw new FirebaseTargetMismatchError(
      `Configuración incompatible entre proyecto Firebase (${projectId}) y base Firestore (${firestoreDatabaseId}).`
    );
  }
}

const resolvedTarget = resolveFirebaseTargetConfig();

export const FIREBASE_PROJECT_ID = resolvedTarget.projectId;
export const FIRESTORE_DATABASE_ID = resolvedTarget.firestoreDatabaseId;

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export interface VerifiedAppCheckClaims {
  appId: string;
  alreadyConsumed?: boolean;
}

export type ServerPlanId = 'free' | 'premium';
export type ServerPlanTier = 'FREE' | 'PREMIUM';

export type ServerSubscriptionStatus =
  | 'none'
  | 'active'
  | 'trialing'
  | 'grace_period'
  | 'past_due'
  | 'canceled'
  | 'paused'
  | 'on_hold'
  | 'incomplete'
  | 'expired'
  | 'revoked';

export interface ServerGooglePlaySubscriptionRecord {
  provider: 'google_play';
  packageName: string;
  productId: string;
  basePlanId: string;
  status:
    | 'active'
    | 'grace_period'
    | 'canceled'
    | 'paused'
    | 'on_hold'
    | 'pending'
    | 'expired'
    | 'revoked';
  googlePlayState: string;
  active: boolean;
  autoRenewEnabled: boolean;
  cancelAtPeriodEnd: boolean;
  acknowledgementState: string;
  startTime: string | null;
  expiryTime: string | null;
  currentPeriodEnd: string | null;
  latestOrderId: string | null;
  purchaseTokenHash: string;
  isTestPurchase: boolean;
  lastVerifiedAt: string;
  lastNotificationType: number | null;
  lastEventTimeMillis: number | null;
}

export interface ServerAccountEntitlements {
  uid: string;
  plan: ServerPlanId;
  planTier: ServerPlanTier;
  dailyAiLimit: number;
  subscriptionStatus: ServerSubscriptionStatus;
  hasPurchasedKit: boolean;
  hasBillingCustomer: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  entitlements: {
    propertyComparator: boolean;
    csvExport: boolean;
    scenarioHistory: boolean;
    homebuyerKit: boolean;
  };
  googlePlaySubscription?: ServerGooglePlaySubscriptionRecord | null;
  source: 'firestore_server';
}

function resolveAdcCredential() {
  // If GOOGLE_APPLICATION_CREDENTIALS points to a non-existent path in sandbox,
  // clear it so ADC cleanly uses Cloud Run / GCE Metadata Server when available.
  const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (gacPath && !fs.existsSync(gacPath)) {
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  }
  return applicationDefault();
}

export function getFirebaseAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  return initializeApp({
    credential: resolveAdcCredential(),
    projectId: FIREBASE_PROJECT_ID,
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}

export function getAdminAppCheck(): AppCheck {
  return getAppCheck(getFirebaseAdminApp());
}

export function getAdminDb(): Firestore {
  const app = getFirebaseAdminApp();
  if (FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)') {
    return getFirestore(app, FIRESTORE_DATABASE_ID);
  }
  return getFirestore(app);
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser> {
  const decoded: DecodedIdToken = await getAdminAuth().verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : null,
    emailVerified: Boolean(decoded.email_verified),
  };
}

export async function verifyFirebaseAppCheckToken(
  appCheckToken: string,
  options?: VerifyAppCheckTokenOptions
): Promise<VerifiedAppCheckClaims> {
  const trimmed = typeof appCheckToken === 'string' ? appCheckToken.trim() : '';
  if (!trimmed) {
    throw new Error('App check token must be a non-empty string.');
  }
  const verified = await getAdminAppCheck().verifyToken(trimmed, options);
  if (options?.consume && verified.alreadyConsumed) {
    const err = new Error('App check token has already been consumed.') as Error & {
      code?: string;
    };
    err.code = 'app-check/token-already-consumed';
    throw err;
  }
  return {
    appId: verified.appId,
    ...(typeof verified.alreadyConsumed === 'boolean'
      ? { alreadyConsumed: verified.alreadyConsumed }
      : {}),
  };
}

function normalizeSubscriptionStatus(raw: unknown): ServerSubscriptionStatus {
  if (typeof raw !== 'string') return 'none';
  switch (raw.trim().toLowerCase()) {
    case 'active':
    case 'trialing':
    case 'grace_period':
    case 'past_due':
    case 'canceled':
    case 'paused':
    case 'on_hold':
    case 'incomplete':
    case 'expired':
    case 'revoked':
    case 'none':
      return raw.trim().toLowerCase() as ServerSubscriptionStatus;
    case 'pending':
      return 'incomplete';
    default:
      return 'none';
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isGooglePlaySubscriptionCurrentlyActive(
  rawPlaySub: unknown,
  nowMs: number = Date.now()
): boolean {
  if (!isPlainRecord(rawPlaySub)) {
    return false;
  }

  const rawStatus =
    typeof rawPlaySub.status === 'string'
      ? rawPlaySub.status.trim().toLowerCase()
      : '';
  const nonEntitledStatuses = new Set([
    'paused',
    'on_hold',
    'pending',
    'incomplete',
    'expired',
    'revoked',
    'none',
  ]);
  if (nonEntitledStatuses.has(rawStatus)) {
    return false;
  }

  const rawExpiry =
    typeof rawPlaySub.expiryTime === 'string' && rawPlaySub.expiryTime.trim()
      ? rawPlaySub.expiryTime.trim()
      : typeof rawPlaySub.currentPeriodEnd === 'string' &&
          rawPlaySub.currentPeriodEnd.trim()
        ? rawPlaySub.currentPeriodEnd.trim()
        : null;

  if (rawExpiry) {
    const expiryMs = Date.parse(rawExpiry);
    if (!Number.isFinite(expiryMs) || expiryMs <= nowMs) {
      return false;
    }
  }

  if (rawPlaySub.active === true) {
    return true;
  }

  return rawStatus === 'active' || rawStatus === 'grace_period';
}

export interface ServerStripeUserProfileFields {
  uid?: string;
  email?: string;
  displayName?: string;
  stripeCustomerId?: string | null;
  stripeCustomerIdTest?: string | null;
  stripeCustomerIdLive?: string | null;
  stripeSubscriptionId?: string | null;
  plan?: ServerPlanId;
  planTier?: ServerPlanTier;
  subscriptionStatus?: ServerSubscriptionStatus;
  hasPurchasedKit?: boolean;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
  lastSubscriptionEventAt?: number;
  lastKitEventAt?: number;
  entitlements?: ServerAccountEntitlements['entitlements'];
  googlePlaySubscription?: ServerGooglePlaySubscriptionRecord | null;
}

export function computeEntitlementFlags(
  plan: ServerPlanId,
  hasPurchasedKit: boolean
): ServerAccountEntitlements['entitlements'] {
  const hasPremiumAccess = plan === 'premium';
  return {
    propertyComparator: hasPremiumAccess,
    csvExport: hasPremiumAccess,
    scenarioHistory: hasPremiumAccess,
    // Premium NO incluye el Kit; el Kit NO concede Premium.
    homebuyerKit: hasPurchasedKit,
  };
}

export function resolveServerEntitlementsFromUserData(
  uid: string,
  data: Record<string, unknown> | undefined,
  nowMs: number = Date.now(),
  stripeMode?: 'test' | 'live'
): ServerAccountEntitlements {
  const playSubRecord = isPlainRecord(data?.googlePlaySubscription)
    ? (data.googlePlaySubscription as unknown as ServerGooglePlaySubscriptionRecord)
    : isPlainRecord(data?.playSubscription)
      ? (data.playSubscription as unknown as ServerGooglePlaySubscriptionRecord)
      : null;

  const hasPlaySub = playSubRecord !== null;
  const playActive = isGooglePlaySubscriptionCurrentlyActive(playSubRecord, nowMs);

  let subscriptionStatus = normalizeSubscriptionStatus(data?.subscriptionStatus);
  if (hasPlaySub && subscriptionStatus === 'none' && playSubRecord?.status) {
    subscriptionStatus = normalizeSubscriptionStatus(playSubRecord.status);
  }

  // If a Play subscription's expiryTime has elapsed locally before RTDN arrived,
  // treat status as expired immediately rather than keeping stale active state.
  if (hasPlaySub && !playActive && (subscriptionStatus === 'active' || subscriptionStatus === 'grace_period' || (subscriptionStatus === 'canceled' && playSubRecord?.active === true))) {
    subscriptionStatus = 'expired';
  }

  const rawPlan = typeof data?.plan === 'string' ? data.plan.trim().toLowerCase() : 'free';
  const isStripeStatusActive =
    subscriptionStatus === 'active' || subscriptionStatus === 'trialing';
  const stripePremiumActive =
    !hasPlaySub &&
    (rawPlan === 'premium' || rawPlan === 'bundle') &&
    isStripeStatusActive;

  const hasPremium = playActive || stripePremiumActive;
  const plan: ServerPlanId = hasPremium ? 'premium' : 'free';
  const planTier: ServerPlanTier = hasPremium ? 'PREMIUM' : 'FREE';
  const dailyAiLimit = hasPremium ? 50 : 5;

  const playKitRecord = isPlainRecord(data?.googlePlayKit)
    ? data.googlePlayKit
    : isPlainRecord(data?.playKit)
      ? data.playKit
      : null;
  const hasPurchasedKit =
    Boolean(data?.hasPurchasedKit === true) ||
    Boolean(playKitRecord && playKitRecord.purchased === true && playKitRecord.refunded !== true);

  const effectiveStripeMode: 'test' | 'live' =
    stripeMode ??
    ((process.env.STRIPE_MODE || 'test').trim().toLowerCase() === 'live'
      ? 'live'
      : 'test');
  const liveCustomerId =
    typeof data?.stripeCustomerIdLive === 'string' &&
    data.stripeCustomerIdLive.trim().length > 0
      ? data.stripeCustomerIdLive.trim()
      : null;
  const testCustomerId =
    typeof data?.stripeCustomerIdTest === 'string' &&
    data.stripeCustomerIdTest.trim().length > 0
      ? data.stripeCustomerIdTest.trim()
      : null;
  const legacyCustomerId =
    typeof data?.stripeCustomerId === 'string' &&
    data.stripeCustomerId.trim().length > 0
      ? data.stripeCustomerId.trim()
      : null;

  const hasStripeCustomerForMode =
    effectiveStripeMode === 'live'
      ? Boolean(liveCustomerId) ||
        Boolean(legacyCustomerId && legacyCustomerId !== testCustomerId)
      : Boolean(testCustomerId) ||
        Boolean(legacyCustomerId && legacyCustomerId !== liveCustomerId);

  const hasBillingCustomer = hasStripeCustomerForMode || hasPlaySub;

  const cancelAtPeriodEnd = hasPlaySub
    ? Boolean(data?.cancelAtPeriodEnd ?? playSubRecord?.cancelAtPeriodEnd)
    : Boolean(data?.cancelAtPeriodEnd);

  const currentPeriodEnd =
    typeof data?.currentPeriodEnd === 'string' &&
    data.currentPeriodEnd.trim().length > 0
      ? data.currentPeriodEnd.trim()
      : typeof playSubRecord?.currentPeriodEnd === 'string' &&
          playSubRecord.currentPeriodEnd.trim().length > 0
        ? playSubRecord.currentPeriodEnd.trim()
        : typeof playSubRecord?.expiryTime === 'string' &&
            playSubRecord.expiryTime.trim().length > 0
          ? playSubRecord.expiryTime.trim()
          : null;

  return {
    uid,
    plan,
    planTier,
    dailyAiLimit,
    subscriptionStatus,
    hasPurchasedKit,
    hasBillingCustomer,
    cancelAtPeriodEnd,
    currentPeriodEnd,
    entitlements: computeEntitlementFlags(plan, hasPurchasedKit),
    googlePlaySubscription: playSubRecord,
    source: 'firestore_server',
  };
}

export async function readUserEntitlementsFromFirestore(
  uid: string
): Promise<ServerAccountEntitlements> {
  const db = getAdminDb();
  const snap = await db.collection('users').doc(uid).get();
  const data = snap.exists
    ? (snap.data() as Record<string, unknown> | undefined)
    : undefined;
  return resolveServerEntitlementsFromUserData(uid, data);
}

export function classifyFirestoreServerError(error: unknown): {
  isPermissionOrAdcError: boolean;
  code: string;
} {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : String(error);

  const isPermissionDenied =
    rawCode === '7' ||
    rawCode === 'permission-denied' ||
    rawCode === 'PERMISSION_DENIED' ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('Missing or insufficient permissions');

  const isAdcUnavailable =
    rawCode === '16' ||
    rawCode === 'unauthenticated' ||
    message.includes('Could not load the default credentials') ||
    message.includes('Unable to detect a Project Id');

  return {
    isPermissionOrAdcError: isPermissionDenied || isAdcUnavailable,
    code: isPermissionDenied
      ? 'FIRESTORE_PERMISSION_DENIED'
      : isAdcUnavailable
        ? 'ADC_UNAVAILABLE'
        : rawCode || 'FIRESTORE_ERROR',
  };
}
