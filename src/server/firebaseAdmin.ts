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

  if (rawTarget === 'android') {
    const projectId = explicitProjectId || ANDROID_FIREBASE_TARGET.projectId;
    const firestoreDatabaseId =
      explicitDatabaseId || ANDROID_FIREBASE_TARGET.firestoreDatabaseId;
    assertNoKnownProjectDatabaseMismatch(projectId, firestoreDatabaseId);
    return { target: 'android', projectId, firestoreDatabaseId };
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
}

export type ServerPlanId = 'free' | 'premium';

export type ServerSubscriptionStatus =
  | 'none'
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete';

export interface ServerAccountEntitlements {
  uid: string;
  plan: ServerPlanId;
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
  const verified = await getAdminAppCheck().verifyToken(appCheckToken, options);
  return {
    appId: verified.appId,
  };
}

function normalizeSubscriptionStatus(raw: unknown): ServerSubscriptionStatus {
  switch (raw) {
    case 'active':
    case 'trialing':
    case 'past_due':
    case 'canceled':
    case 'incomplete':
    case 'none':
      return raw;
    default:
      return 'none';
  }
}

export interface ServerStripeUserProfileFields {
  uid?: string;
  email?: string;
  displayName?: string;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  plan?: ServerPlanId;
  subscriptionStatus?: ServerSubscriptionStatus;
  hasPurchasedKit?: boolean;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
  lastSubscriptionEventAt?: number;
  lastKitEventAt?: number;
  entitlements?: ServerAccountEntitlements['entitlements'];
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
  data: Record<string, unknown> | undefined
): ServerAccountEntitlements {
  const subscriptionStatus = normalizeSubscriptionStatus(
    data?.subscriptionStatus
  );
  const isSubscriptionActive =
    subscriptionStatus === 'active' || subscriptionStatus === 'trialing';
  const plan: ServerPlanId =
    data?.plan === 'premium' && isSubscriptionActive ? 'premium' : 'free';
  const hasPurchasedKit = Boolean(data?.hasPurchasedKit);
  const hasBillingCustomer =
    typeof data?.stripeCustomerId === 'string' &&
    data.stripeCustomerId.trim().length > 0;
  const cancelAtPeriodEnd = Boolean(data?.cancelAtPeriodEnd);
  const currentPeriodEnd =
    typeof data?.currentPeriodEnd === 'string' &&
    data.currentPeriodEnd.trim().length > 0
      ? data.currentPeriodEnd.trim()
      : null;

  return {
    uid,
    plan,
    subscriptionStatus,
    hasPurchasedKit,
    hasBillingCustomer,
    cancelAtPeriodEnd,
    currentPeriodEnd,
    entitlements: computeEntitlementFlags(plan, hasPurchasedKit),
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
