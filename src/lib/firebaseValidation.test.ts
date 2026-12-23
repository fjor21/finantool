import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import 'dotenv/config';
import { doc, getDocFromServer, terminate } from 'firebase/firestore';
import { signInWithEmailAndPassword } from 'firebase/auth';
import appletConfig from '../../firebase-applet-config.json';
import {
  auth,
  db,
  firebaseApp,
  firestoreDatabaseId,
  isFirebaseConfigured,
  translateFirebaseAuthError,
} from './firebase';
import { sanitizeFirestoreId } from './firestoreSync';
import {
  mergePurchasePlansSnapshot,
  mergeSavingsSnapshots,
  sanitizeCompletedTasksForTier,
} from './purchasePlanSync';
import { createDefaultPurchasePlanInputs } from '../utils/purchasePlanEngine';

const EXPECTED_PROJECT_ID = 'canvas-smile-8vg3r';
const EXPECTED_AUTH_DOMAIN = 'canvas-smile-8vg3r.firebaseapp.com';
const EXPECTED_DATABASE_ID = 'ai-studio-finantool-ed3fd040-1212-4181-9736-de5c621d3534';

async function run() {
  // 1. Validate .env variables match firebase-applet-config.json
  assert.equal(process.env.VITE_FIREBASE_API_KEY, appletConfig.apiKey);
  assert.equal(process.env.VITE_FIREBASE_AUTH_DOMAIN, EXPECTED_AUTH_DOMAIN);
  assert.equal(process.env.VITE_FIREBASE_PROJECT_ID, EXPECTED_PROJECT_ID);
  assert.equal(process.env.VITE_FIREBASE_STORAGE_BUCKET, appletConfig.storageBucket);
  assert.equal(process.env.VITE_FIREBASE_MESSAGING_SENDER_ID, appletConfig.messagingSenderId);
  assert.equal(process.env.VITE_FIREBASE_APP_ID, appletConfig.appId);
  assert.equal(process.env.VITE_FIREBASE_DATABASE_ID, EXPECTED_DATABASE_ID);
  assert.equal(appletConfig.firestoreDatabaseId, EXPECTED_DATABASE_ID);

  // 2. Validate Firebase App, Auth, and Firestore initialization & separation of projectId / databaseId
  assert.equal(isFirebaseConfigured, true);
  assert.equal(firebaseApp.options.projectId, EXPECTED_PROJECT_ID);
  assert.equal(firebaseApp.options.authDomain, EXPECTED_AUTH_DOMAIN);
  assert.equal(auth.app.options.projectId, EXPECTED_PROJECT_ID);
  assert.equal(auth.app.options.authDomain, EXPECTED_AUTH_DOMAIN);
  assert.equal(db.app.options.projectId, EXPECTED_PROJECT_ID);
  assert.equal(firestoreDatabaseId, EXPECTED_DATABASE_ID);

  const internalDbId = (db as unknown as { _databaseId?: { projectId?: string; database?: string } })._databaseId;
  assert.ok(internalDbId, 'Firestore internal _databaseId must be initialized');
  assert.equal(internalDbId.projectId, EXPECTED_PROJECT_ID);
  assert.equal(internalDbId.database, EXPECTED_DATABASE_ID);

  // 3. Validate helper sanitization and Spanish error translation
  assert.equal(sanitizeFirestoreId('default-piso-a'), 'default-piso-a');
  assert.equal(sanitizeFirestoreId('bad/id?with spaces'), 'bad_id_with_spaces');
  assert.ok(translateFirebaseAuthError({ code: 'auth/operation-not-allowed' }).includes('Firebase'));

  // 4. Validate firestore.rules security invariants
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes("'stripeCustomerId'"));
  assert.ok(rulesText.includes("'entitlements'"));
  assert.ok(rulesText.includes("'subscriptionStatus'"));
  assert.ok(rulesText.includes("'hasPurchasedKit'"));
  assert.ok(rulesText.includes('match /stripeEvents/{eventId}'));
  assert.ok(rulesText.includes('allow get: if isValidId(userId) && isOwner(userId);'));
  assert.ok(rulesText.includes('resource.data.uid == request.auth.uid'));
  assert.ok(rulesText.includes('hasActiveServerPremium(userId)'));
  assert.ok(rulesText.includes('hasServerPurchasedKit(userId)'));
  assert.ok(rulesText.includes('match /purchasePlans/{planId}'));
  assert.ok(rulesText.includes('match /savingsHistory/{entryId}'));
  assert.ok(rulesText.includes("planId == 'primary' || hasActiveServerPremium(userId)"));
  assert.ok(rulesText.includes('incoming().completedTaskIds.size() <= 3 || hasActiveServerPremium(userId)'));

  // 5. Validate firestoreSync.ts and purchasePlanSync.ts query enforcement & isolation
  const syncText = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firestoreSync.ts'), 'utf8');
  assert.ok(syncText.includes("where('uid', '==', user.uid)"));
  assert.ok(syncText.includes('inFlightProfileEnsures'));

  const planSyncText = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/purchasePlanSync.ts'), 'utf8');
  assert.ok(planSyncText.includes("where('uid', '==', user.uid)"));
  assert.ok(planSyncText.includes("doc(db, 'users', user.uid, 'purchasePlans', 'primary')"));

  // 5b. Safe purchasePlanSync local-to-cloud migration & deduplication invariants
  const localPrimary = createDefaultPurchasePlanInputs({
    id: 'primary',
    name: 'Plan local editado',
    targetPropertyPrice: 265000,
    wizardCompleted: true,
    updatedAt: '2026-12-02T10:00:00.000Z',
  });
  const localDraftOnly = createDefaultPurchasePlanInputs({
    id: 'primary',
    name: 'Borrador editado',
    wizardCompleted: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:05:00.000Z',
  });
  const emptyCloudFirstSync = mergePurchasePlansSnapshot({
    cloudPlans: [],
    localPlans: [localDraftOnly],
    isPremium: false,
    syncMeta: {
      migratedPlanIds: [],
      dirtyPlanIds: [],
      blockedPlanIds: [],
      pendingDeletedPlanIds: [],
      dirtySnapshotsByPlanId: {},
      lastSyncedAt: '',
    },
  });
  assert.equal(emptyCloudFirstSync.mergedPlans.length, 1);
  assert.equal(emptyCloudFirstSync.plansToUpload.length, 1);
  assert.equal(emptyCloudFirstSync.plansToUpload[0].plan.id, 'primary');

  // Preserve dirty local edits made during rules_pending even if cloud already has older doc, without duplicating
  const cloudPrimaryOld = createDefaultPurchasePlanInputs({
    id: 'primary',
    name: 'Plan antiguo en nube',
    targetPropertyPrice: 220000,
    wizardCompleted: true,
    updatedAt: '2026-12-01T08:00:00.000Z',
  });
  const localSecondaryPending = createDefaultPurchasePlanInputs({
    id: 'plan_local_sec',
    name: 'Piso secundario creado en rules_pending',
    targetPropertyPrice: 310000,
    wizardCompleted: true,
  });
  const alreadyDeletedSec = createDefaultPurchasePlanInputs({
    id: 'plan_deleted_elsewhere',
    name: 'Eliminado en otro dispositivo',
    wizardCompleted: true,
  });
  const rulesPendingRecovery = mergePurchasePlansSnapshot({
    cloudPlans: [cloudPrimaryOld],
    localPlans: [localPrimary, localSecondaryPending, alreadyDeletedSec],
    isPremium: true,
    syncMeta: {
      migratedPlanIds: ['primary', 'plan_deleted_elsewhere'],
      dirtyPlanIds: ['primary', 'plan_local_sec'],
      blockedPlanIds: [],
      pendingDeletedPlanIds: [],
      dirtySnapshotsByPlanId: {},
      lastSyncedAt: '2026-12-01T09:00:00.000Z',
    },
  });
  assert.equal(rulesPendingRecovery.mergedPlans.length, 2);
  assert.equal(rulesPendingRecovery.mergedPlans[0].targetPropertyPrice, 265000);
  assert.ok(rulesPendingRecovery.mergedPlans.some((p) => p.id === 'plan_local_sec'));
  assert.ok(!rulesPendingRecovery.mergedPlans.some((p) => p.id === 'plan_deleted_elsewhere'));
  assert.equal(rulesPendingRecovery.plansToUpload.length, 2);

  // Merge savings snapshots without duplicates or losing pending rules_pending snapshots
  const mergedSnaps = mergeSavingsSnapshots(
    [{ id: 'sav_1', monthLabel: '2026-10', amountEur: 20000, note: 'Oct', recordedAt: '2026-10-01T00:00:00.000Z' }],
    [],
    [
      { id: 'sav_1', monthLabel: '2026-10', amountEur: 20000, note: 'Oct', recordedAt: '2026-10-01T00:00:00.000Z' },
      { id: 'sav_2', monthLabel: '2026-11', amountEur: 21500, note: 'Nov', recordedAt: '2026-11-01T00:00:00.000Z' },
    ]
  );
  assert.equal(mergedSnaps.merged.length, 2);
  assert.equal(mergedSnaps.entriesToUpload.length, 1);
  assert.equal(mergedSnaps.entriesToUpload[0].id, 'sav_2');

  // Downgrade task sanitization prioritizes free tasks so Free user keeps valid <=3 tasks
  const downgradedTasks = sanitizeCompletedTasksForTier(
    ['task-compare-mortgages', 'task-savings-goal', 'task-verify-regional-tax', 'task-financing-capacity', 'task-documentation-base'],
    false
  );
  assert.equal(downgradedTasks.length, 3);
  assert.deepEqual(downgradedTasks, [
    'task-savings-goal',
    'task-financing-capacity',
    'task-documentation-base',
  ]);

  // 5. Non-destructive live Firestore probe (expects permission-denied on /test/connection due to default-deny rule)
  let firestoreProbeResult = 'unknown';
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    firestoreProbeResult = 'unexpected-allow';
  } catch (err: unknown) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
    const msg = err instanceof Error ? err.message : String(err);
    firestoreProbeResult = `${code || 'error'}: ${msg}`;
    assert.equal(code, 'permission-denied', `Expected permission-denied from live Firestore default-deny rule, got: ${firestoreProbeResult}`);
  }

  // 6. Non-destructive live Auth probe (checks if Email/Password provider is enabled in Firebase Console)
  let authProbeCode = 'unknown';
  try {
    await signInWithEmailAndPassword(auth, 'nonexistent-probe@finantool.invalid', 'ProbePass123!');
  } catch (err: unknown) {
    authProbeCode = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : 'unknown';
  }

  console.log('FIREBASE_CONFIG_VALIDATION_PASSED');
  console.log(`PROJECT_ID=${firebaseApp.options.projectId}`);
  console.log(`DATABASE_ID=${internalDbId.database}`);
  console.log(`FIRESTORE_PROBE=${firestoreProbeResult}`);
  console.log(`AUTH_EMAIL_PASSWORD_PROBE=${authProbeCode}`);

  await terminate(db);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('FIREBASE_CONFIG_VALIDATION_FAILED:', err);
    process.exit(1);
  });
