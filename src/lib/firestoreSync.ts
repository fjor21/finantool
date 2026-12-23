import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { type User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  MAX_COMPARED_PROPERTIES,
  SavedScenarioRecord,
} from '../utils/scenarios';
import {
  ACTIVE_CLOUD_SYNC_LIMITS,
  CloudSyncBlockedError,
  type CloudSyncBlockedField,
  type CloudSyncLimitSet,
  validateScenarioForCloudSync,
} from './cloudSyncLimits';

const SYNC_META_STORAGE_KEY = 'finantool_cloud_sync_meta_v1';
const DEFAULT_SEED_IDS = new Set([
  'default-piso-a',
  'default-piso-b',
  'default-piso-c',
]);

export interface CloudUserProfile {
  uid: string;
  email: string;
  displayName: string;
  // Campos comerciales preparados para fase de Stripe (solo lectura en cliente)
  stripeCustomerId?: string | null;
  stripeCustomerIdTest?: string | null;
  stripeCustomerIdLive?: string | null;
  subscriptionStatus?: string;
  hasPurchasedKit?: boolean;
  entitlements?: Record<string, unknown>;
}

export interface BlockedScenarioSummary {
  id: string;
  name: string;
  blockedFields: CloudSyncBlockedField[];
}

export interface SyncScenariosResult {
  scenarios: SavedScenarioRecord[];
  blockedItems: BlockedScenarioSummary[];
}

interface SyncMetaByUid {
  migratedOriginIds: string[];
  dirtyOriginIds: string[];
  blockedOriginIds: string[];
  lastSyncedAt: string;
}

function loadSyncMeta(uid: string): SyncMetaByUid {
  if (typeof window === 'undefined') {
    return {
      migratedOriginIds: [],
      dirtyOriginIds: [],
      blockedOriginIds: [],
      lastSyncedAt: '',
    };
  }
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) {
      return {
        migratedOriginIds: [],
        dirtyOriginIds: [],
        blockedOriginIds: [],
        lastSyncedAt: '',
      };
    }
    const parsed = JSON.parse(raw) as Record<string, Partial<SyncMetaByUid>>;
    const entry = parsed?.[uid];
    if (!entry || typeof entry !== 'object') {
      return {
        migratedOriginIds: [],
        dirtyOriginIds: [],
        blockedOriginIds: [],
        lastSyncedAt: '',
      };
    }
    return {
      migratedOriginIds: Array.isArray(entry.migratedOriginIds)
        ? entry.migratedOriginIds.filter((x): x is string => typeof x === 'string')
        : [],
      dirtyOriginIds: Array.isArray(entry.dirtyOriginIds)
        ? entry.dirtyOriginIds.filter((x): x is string => typeof x === 'string')
        : [],
      blockedOriginIds: Array.isArray(entry.blockedOriginIds)
        ? entry.blockedOriginIds.filter((x): x is string => typeof x === 'string')
        : [],
      lastSyncedAt:
        typeof entry.lastSyncedAt === 'string' ? entry.lastSyncedAt : '',
    };
  } catch {
    return {
      migratedOriginIds: [],
      dirtyOriginIds: [],
      blockedOriginIds: [],
      lastSyncedAt: '',
    };
  }
}

function saveSyncMeta(uid: string, meta: SyncMetaByUid): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, SyncMetaByUid>) : {};
    const next = { ...(parsed || {}), [uid]: meta };
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function markScenarioDirtyOrBlocked(
  uid: string,
  scenarioId: string,
  blocked: boolean
): void {
  if (!uid || !scenarioId) return;
  const meta = loadSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(scenarioId);
  const dirty = new Set(meta.dirtyOriginIds);
  dirty.add(scenarioId);
  dirty.add(cleanId);
  meta.dirtyOriginIds = Array.from(dirty);

  const blockedSet = new Set(meta.blockedOriginIds);
  if (blocked) {
    blockedSet.add(scenarioId);
    blockedSet.add(cleanId);
  } else {
    blockedSet.delete(scenarioId);
    blockedSet.delete(cleanId);
  }
  meta.blockedOriginIds = Array.from(blockedSet);
  saveSyncMeta(uid, meta);
}

export function markScenarioSynced(uid: string, scenarioId: string): void {
  if (!uid || !scenarioId) return;
  const meta = loadSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(scenarioId);
  const migrated = new Set(meta.migratedOriginIds);
  migrated.add(scenarioId);
  migrated.add(cleanId);
  meta.migratedOriginIds = Array.from(migrated);
  meta.dirtyOriginIds = meta.dirtyOriginIds.filter(
    (id) => id !== scenarioId && id !== cleanId
  );
  meta.blockedOriginIds = meta.blockedOriginIds.filter(
    (id) => id !== scenarioId && id !== cleanId
  );
  meta.lastSyncedAt = new Date().toISOString();
  saveSyncMeta(uid, meta);
}

export function sanitizeFirestoreId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `scn_${Date.now()}`;
}

function timestampToIso(value: unknown, fallbackIso: string): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as Timestamp).toDate === 'function'
  ) {
    return (value as Timestamp).toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return fallbackIso;
}

const inFlightProfileEnsures = new Map<
  string,
  Promise<CloudUserProfile | null>
>();

async function ensureUserProfileDocumentInternal(
  user: User,
  preferredDisplayName?: string
): Promise<CloudUserProfile | null> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    const fallbackProviderEmail =
      user.providerData?.find((p) => Boolean(p?.email))?.email || '';
    const email = (user.email || fallbackProviderEmail).trim().slice(0, 320);
    const displayName = (
      preferredDisplayName ||
      user.displayName ||
      email.split('@')[0] ||
      'Usuario'
    )
      .trim()
      .slice(0, 100);

    try {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }

    return {
      uid: user.uid,
      email,
      displayName,
    };
  }

  const data = snap.data();
  return {
    uid: String(data.uid || user.uid),
    email: String(data.email || user.email || ''),
    displayName: String(data.displayName || user.displayName || ''),
    stripeCustomerId:
      typeof data.stripeCustomerId === 'string' ? data.stripeCustomerId : null,
    stripeCustomerIdTest:
      typeof data.stripeCustomerIdTest === 'string'
        ? data.stripeCustomerIdTest
        : null,
    stripeCustomerIdLive:
      typeof data.stripeCustomerIdLive === 'string'
        ? data.stripeCustomerIdLive
        : null,
    subscriptionStatus:
      typeof data.subscriptionStatus === 'string'
        ? data.subscriptionStatus
        : undefined,
    hasPurchasedKit:
      typeof data.hasPurchasedKit === 'boolean'
        ? data.hasPurchasedKit
        : undefined,
    entitlements:
      data.entitlements && typeof data.entitlements === 'object'
        ? (data.entitlements as Record<string, unknown>)
        : undefined,
  };
}

export async function ensureUserProfileDocument(
  user: User,
  preferredDisplayName?: string
): Promise<CloudUserProfile | null> {
  const existingPromise = inFlightProfileEnsures.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = ensureUserProfileDocumentInternal(user, preferredDisplayName).finally(
    () => {
      inFlightProfileEnsures.delete(user.uid);
    }
  );
  inFlightProfileEnsures.set(user.uid, task);
  return task;
}

export interface MergeScenariosInput {
  cloudScenarios: (SavedScenarioRecord & { localOriginId?: string | null })[];
  localScenarios: SavedScenarioRecord[];
  migratedOriginIds: string[];
  dirtyOriginIds: string[];
  blockedOriginIds: string[];
  limits?: CloudSyncLimitSet;
}

export interface MergeScenariosOutput {
  merged: SavedScenarioRecord[];
  toUpload: Array<{ record: SavedScenarioRecord; cleanId: string; isUpdate: boolean }>;
  blockedItems: BlockedScenarioSummary[];
  migratedOriginIds: string[];
  blockedOriginIds: string[];
}

/**
 * Fusión pura sin recortes silenciosos:
 * - Nunca modifica un valor local del usuario para adaptarlo a límites de Firestore.
 * - Si un escenario local incumple los límites de nube, se conserva íntegro y se marca bloqueado.
 * - Un documento en la nube jamás sobrescribe un escenario local dirty o bloqueado.
 */
export function mergeScenariosForCloudSync({
  cloudScenarios,
  localScenarios,
  migratedOriginIds,
  dirtyOriginIds,
  blockedOriginIds,
  limits = ACTIVE_CLOUD_SYNC_LIMITS,
}: MergeScenariosInput): MergeScenariosOutput {
  const migratedSet = new Set(migratedOriginIds);
  const dirtySet = new Set(dirtyOriginIds);
  const blockedSet = new Set(blockedOriginIds);

  const cloudById = new Map(cloudScenarios.map((c) => [c.id, c]));
  const cloudByOrigin = new Map<string, (typeof cloudScenarios)[number]>();
  for (const c of cloudScenarios) {
    if (c.localOriginId) {
      cloudByOrigin.set(c.localOriginId, c);
    }
  }

  const mergedById = new Map<string, SavedScenarioRecord>();
  for (const c of cloudScenarios) {
    mergedById.set(c.id, {
      id: c.id,
      input: c.input,
      inComparator: c.inComparator,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    });
  }

  const toUpload: Array<{
    record: SavedScenarioRecord;
    cleanId: string;
    isUpdate: boolean;
  }> = [];
  const blockedItems: BlockedScenarioSummary[] = [];
  const nextBlockedSet = new Set<string>();

  for (const localRec of localScenarios) {
    const cleanId = sanitizeFirestoreId(localRec.id);
    const originKey = localRec.id;
    const matchedCloud =
      cloudById.get(cleanId) ?? cloudByOrigin.get(originKey);
    const isDirtyOrBlocked =
      dirtySet.has(originKey) ||
      dirtySet.has(cleanId) ||
      blockedSet.has(originKey) ||
      blockedSet.has(cleanId);

    // Si existe en nube y el local NO está dirty ni bloqueado, manda la nube (excepto si el local tiene valores fuera de límite)
    const validation = validateScenarioForCloudSync(localRec, limits);

    if (matchedCloud) {
      if (isDirtyOrBlocked) {
        if (!validation.ok) {
          // Proteger íntegramente el valor local aunque la nube tenga una copia previa más pequeña
          mergedById.set(matchedCloud.id, { ...localRec, id: matchedCloud.id });
          blockedItems.push({
            id: localRec.id,
            name: localRec.input.name || 'Escenario sin título',
            blockedFields: validation.blockedFields,
          });
          nextBlockedSet.add(originKey);
          nextBlockedSet.add(matchedCloud.id);
        } else {
          mergedById.set(matchedCloud.id, { ...localRec, id: matchedCloud.id });
          toUpload.push({
            record: localRec,
            cleanId: matchedCloud.id,
            isUpdate: true,
          });
        }
      }
      migratedSet.add(originKey);
      continue;
    }

    // No existe en nube
    const isUnmodifiedDefault =
      DEFAULT_SEED_IDS.has(originKey) &&
      localRec.createdAt === localRec.updatedAt;
    if (cloudScenarios.length > 0 && isUnmodifiedDefault) {
      migratedSet.add(originKey);
      continue;
    }

    // Si ya se migró antes y se borró en otro dispositivo (sin cambios locales pendientes), no resucitar
    if (migratedSet.has(originKey) && !isDirtyOrBlocked) {
      continue;
    }

    if (!validation.ok) {
      // Conservar íntegro en local, no subir, no recortar
      mergedById.set(cleanId, localRec);
      blockedItems.push({
        id: localRec.id,
        name: localRec.input.name || 'Escenario sin título',
        blockedFields: validation.blockedFields,
      });
      nextBlockedSet.add(originKey);
      nextBlockedSet.add(cleanId);
      continue;
    }

    mergedById.set(cleanId, { ...localRec, id: cleanId });
    toUpload.push({ record: localRec, cleanId, isUpdate: false });
    migratedSet.add(originKey);
  }

  let activeCount = 0;
  const merged: SavedScenarioRecord[] = Array.from(mergedById.values())
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    )
    .map((item) => {
      let active = item.inComparator;
      if (active) {
        if (activeCount < MAX_COMPARED_PROPERTIES) {
          activeCount++;
        } else {
          active = false;
        }
      }
      return {
        ...item,
        inComparator: active,
      };
    });

  return {
    merged,
    toUpload,
    blockedItems,
    migratedOriginIds: Array.from(migratedSet),
    blockedOriginIds: Array.from(nextBlockedSet),
  };
}

export async function syncAndLoadScenariosWithMeta(
  user: User,
  localScenarios: SavedScenarioRecord[]
): Promise<SyncScenariosResult> {
  if (!user.emailVerified) {
    return { scenarios: localScenarios, blockedItems: [] };
  }

  const colPath = `users/${user.uid}/scenarios`;
  const colRef = collection(db, 'users', user.uid, 'scenarios');

  await ensureUserProfileDocument(user);

  let snapshot;
  try {
    // Must filter by uid == user.uid to satisfy Firestore rules query enforcement
    const q = query(colRef, where('uid', '==', user.uid), limit(50));
    snapshot = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }

  try {
    const nowIso = new Date().toISOString();
    const cloudList: (SavedScenarioRecord & { localOriginId?: string | null })[] =
      snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          input: {
            name: String(data.name || 'Escenario sin título'),
            propertyPrice: Number(data.propertyPrice),
            downPaymentAvailable: Number(data.downPaymentAvailable),
            expenseRatePercent: Number(data.expenseRatePercent),
            annualInterestRate: Number(data.annualInterestRate),
            durationYears: Math.round(Number(data.durationYears)),
          },
          inComparator: Boolean(data.inComparator),
          createdAt: timestampToIso(data.createdAt, nowIso),
          updatedAt: timestampToIso(data.updatedAt, nowIso),
          localOriginId:
            typeof data.localOriginId === 'string' ? data.localOriginId : null,
        };
      });

    const syncMeta = loadSyncMeta(user.uid);
    const {
      merged,
      toUpload,
      blockedItems,
      migratedOriginIds,
      blockedOriginIds,
    } = mergeScenariosForCloudSync({
      cloudScenarios: cloudList,
      localScenarios,
      migratedOriginIds: syncMeta.migratedOriginIds,
      dirtyOriginIds: syncMeta.dirtyOriginIds,
      blockedOriginIds: syncMeta.blockedOriginIds,
    });

    const batch = writeBatch(db);
    let batchCount = 0;
    const syncedOriginIds = new Set(migratedOriginIds);
    const uploadedIds = new Set<string>();

    for (const item of toUpload) {
      const safeName =
        (item.record.input.name || 'Escenario').trim().slice(0, 120) ||
        'Escenario';
      const docRef = doc(db, 'users', user.uid, 'scenarios', item.cleanId);
      if (item.isUpdate) {
        batch.update(docRef, {
          name: safeName,
          propertyPrice: item.record.input.propertyPrice,
          downPaymentAvailable: item.record.input.downPaymentAvailable,
          expenseRatePercent: item.record.input.expenseRatePercent,
          annualInterestRate: item.record.input.annualInterestRate,
          durationYears: item.record.input.durationYears,
          inComparator: Boolean(item.record.inComparator),
          localOriginId: item.record.id.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(docRef, {
          id: item.cleanId,
          uid: user.uid,
          name: safeName,
          propertyPrice: item.record.input.propertyPrice,
          downPaymentAvailable: item.record.input.downPaymentAvailable,
          expenseRatePercent: item.record.input.expenseRatePercent,
          annualInterestRate: item.record.input.annualInterestRate,
          durationYears: item.record.input.durationYears,
          inComparator: Boolean(item.record.inComparator),
          localOriginId: item.record.id.slice(0, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batchCount++;
      uploadedIds.add(item.record.id);
      uploadedIds.add(item.cleanId);
      syncedOriginIds.add(item.record.id);
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    saveSyncMeta(user.uid, {
      migratedOriginIds: Array.from(syncedOriginIds),
      dirtyOriginIds: syncMeta.dirtyOriginIds.filter(
        (id) => !uploadedIds.has(id)
      ),
      blockedOriginIds,
      lastSyncedAt: new Date().toISOString(),
    });

    return { scenarios: merged, blockedItems };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function syncAndLoadScenariosFromCloud(
  user: User,
  localScenarios: SavedScenarioRecord[]
): Promise<SavedScenarioRecord[]> {
  const result = await syncAndLoadScenariosWithMeta(user, localScenarios);
  return result.scenarios;
}

export async function upsertScenarioInCloud(
  user: User,
  record: SavedScenarioRecord,
  isNew: boolean
): Promise<void> {
  if (!user.emailVerified) return;

  const validation = validateScenarioForCloudSync(
    record,
    ACTIVE_CLOUD_SYNC_LIMITS
  );
  if (!validation.ok) {
    markScenarioDirtyOrBlocked(user.uid, record.id, true);
    throw new CloudSyncBlockedError(
      'scenario',
      record.id,
      validation.blockedFields
    );
  }

  const cleanId = sanitizeFirestoreId(record.id);
  const docPath = `users/${user.uid}/scenarios/${cleanId}`;
  const docRef = doc(db, 'users', user.uid, 'scenarios', cleanId);
  const safeName =
    (record.input.name || 'Escenario').trim().slice(0, 120) || 'Escenario';

  try {
    const snap = isNew ? null : await getDoc(docRef);
    if (isNew || !snap?.exists()) {
      await setDoc(docRef, {
        id: cleanId,
        uid: user.uid,
        name: safeName,
        propertyPrice: record.input.propertyPrice,
        downPaymentAvailable: record.input.downPaymentAvailable,
        expenseRatePercent: record.input.expenseRatePercent,
        annualInterestRate: record.input.annualInterestRate,
        durationYears: record.input.durationYears,
        inComparator: Boolean(record.inComparator),
        localOriginId: record.id.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        name: safeName,
        propertyPrice: record.input.propertyPrice,
        downPaymentAvailable: record.input.downPaymentAvailable,
        expenseRatePercent: record.input.expenseRatePercent,
        annualInterestRate: record.input.annualInterestRate,
        durationYears: record.input.durationYears,
        inComparator: Boolean(record.inComparator),
        localOriginId: record.id.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }

    markScenarioSynced(user.uid, record.id);
  } catch (error) {
    markScenarioDirtyOrBlocked(user.uid, record.id, false);
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      docPath
    );
  }
}

export async function deleteScenarioInCloud(
  user: User,
  scenarioId: string
): Promise<void> {
  if (!user.emailVerified) return;

  const cleanId = sanitizeFirestoreId(scenarioId);
  const docPath = `users/${user.uid}/scenarios/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'scenarios', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncKitProgressFromCloud(
  user: User,
  localCheckedIds: Record<string, boolean>
): Promise<Record<string, boolean>> {
  if (!user.emailVerified) {
    return localCheckedIds;
  }

  const docPath = `users/${user.uid}/kitProgress/default`;
  const ref = doc(db, 'users', user.uid, 'kitProgress', 'default');

  await ensureUserProfileDocument(user);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!snap.exists()) {
    const sanitized: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(localCheckedIds).slice(0, 100)) {
      if (v) sanitized[k] = true;
    }
    try {
      await setDoc(ref, {
        uid: user.uid,
        checkedIds: sanitized,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
    return sanitized;
  }

  const cloudRaw = snap.data().checkedIds;
  const cloudMap: Record<string, boolean> =
    cloudRaw && typeof cloudRaw === 'object'
      ? (cloudRaw as Record<string, boolean>)
      : {};

  // Conservative boolean union so neither device loses checked items on login
  const merged: Record<string, boolean> = { ...cloudMap };
  let hasLocalAdditions = false;
  for (const [key, val] of Object.entries(localCheckedIds)) {
    if (val && !merged[key] && Object.keys(merged).length < 100) {
      merged[key] = true;
      hasLocalAdditions = true;
    }
  }

  if (hasLocalAdditions) {
    try {
      await updateDoc(ref, {
        checkedIds: merged,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  return merged;
}

export async function saveKitProgressInCloud(
  user: User,
  checkedIds: Record<string, boolean>
): Promise<void> {
  if (!user.emailVerified) return;

  const docPath = `users/${user.uid}/kitProgress/default`;
  const ref = doc(db, 'users', user.uid, 'kitProgress', 'default');
  const sanitized: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(checkedIds).slice(0, 100)) {
    if (v) sanitized[k] = true;
  }

  try {
    await ensureUserProfileDocument(user);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        checkedIds: sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        checkedIds: sanitized,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
