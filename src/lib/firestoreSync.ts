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
import { clampNumber } from '../utils/finance';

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

interface SyncMetaByUid {
  migratedOriginIds: string[];
  lastSyncedAt: string;
}

function loadSyncMeta(uid: string): SyncMetaByUid {
  if (typeof window === 'undefined') {
    return { migratedOriginIds: [], lastSyncedAt: '' };
  }
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) return { migratedOriginIds: [], lastSyncedAt: '' };
    const parsed = JSON.parse(raw) as Record<string, SyncMetaByUid>;
    const entry = parsed?.[uid];
    if (!entry || !Array.isArray(entry.migratedOriginIds)) {
      return { migratedOriginIds: [], lastSyncedAt: '' };
    }
    return entry;
  } catch {
    return { migratedOriginIds: [], lastSyncedAt: '' };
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

export async function syncAndLoadScenariosFromCloud(
  user: User,
  localScenarios: SavedScenarioRecord[]
): Promise<SavedScenarioRecord[]> {
  if (!user.emailVerified) {
    return localScenarios;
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
            propertyPrice: Number(data.propertyPrice) || 200000,
            downPaymentAvailable: Number(data.downPaymentAvailable) || 0,
            expenseRatePercent: Number(data.expenseRatePercent) || 0,
            annualInterestRate: Number(data.annualInterestRate) || 0,
            durationYears: Math.round(Number(data.durationYears) || 25),
          },
          inComparator: Boolean(data.inComparator),
          createdAt: timestampToIso(data.createdAt, nowIso),
          updatedAt: timestampToIso(data.updatedAt, nowIso),
          localOriginId:
            typeof data.localOriginId === 'string' ? data.localOriginId : null,
        };
      });

    const syncMeta = loadSyncMeta(user.uid);
    const migratedSet = new Set(syncMeta.migratedOriginIds);

    const cloudById = new Map(cloudList.map((c) => [c.id, c]));
    const cloudByOrigin = new Map<string, (typeof cloudList)[number]>();
    for (const c of cloudList) {
      if (c.localOriginId) {
        cloudByOrigin.set(c.localOriginId, c);
      }
    }

    const batch = writeBatch(db);
    let batchCount = 0;

    // Deduplicate and migrate only non-migrated / modified local scenarios
    for (const localRec of localScenarios) {
      const cleanId = sanitizeFirestoreId(localRec.id);
      const originKey = localRec.id;

      const matchedCloud =
        cloudById.get(cleanId) ?? cloudByOrigin.get(originKey);

      if (matchedCloud) {
        migratedSet.add(originKey);
        continue;
      }

      // Skip unmodified default example rows if the cloud account already has scenarios
      const isUnmodifiedDefault =
        DEFAULT_SEED_IDS.has(originKey) &&
        localRec.createdAt === localRec.updatedAt;
      if (cloudList.length > 0 && isUnmodifiedDefault) {
        migratedSet.add(originKey);
        continue;
      }

      // If this localOriginId was already migrated before and deleted in cloud on another device, do not resurrect
      if (migratedSet.has(originKey)) {
        continue;
      }

      const safePrice = clampNumber(localRec.input.propertyPrice || 1000, 1, 10000000);
      const safeDown = clampNumber(localRec.input.downPaymentAvailable || 0, 0, safePrice);
      const safeExpense = clampNumber(localRec.input.expenseRatePercent || 0, 0, 30);
      const safeRate = clampNumber(localRec.input.annualInterestRate || 0, 0, 25);
      const safeYears = clampNumber(Math.round(localRec.input.durationYears || 25), 1, 40);
      const safeName = (localRec.input.name || 'Escenario').trim().slice(0, 120) || 'Escenario';

      const docRef = doc(db, 'users', user.uid, 'scenarios', cleanId);
      batch.set(docRef, {
        id: cleanId,
        uid: user.uid,
        name: safeName,
        propertyPrice: safePrice,
        downPaymentAvailable: safeDown,
        expenseRatePercent: safeExpense,
        annualInterestRate: safeRate,
        durationYears: safeYears,
        inComparator: Boolean(localRec.inComparator),
        localOriginId: originKey.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batchCount++;
      migratedSet.add(originKey);

      cloudList.push({
        id: cleanId,
        input: {
          name: safeName,
          propertyPrice: safePrice,
          downPaymentAvailable: safeDown,
          expenseRatePercent: safeExpense,
          annualInterestRate: safeRate,
          durationYears: safeYears,
        },
        inComparator: Boolean(localRec.inComparator),
        createdAt: localRec.createdAt,
        updatedAt: localRec.updatedAt,
        localOriginId: originKey,
      });
    }

    if (batchCount > 0) {
      await batch.commit();
    }

    saveSyncMeta(user.uid, {
      migratedOriginIds: Array.from(migratedSet),
      lastSyncedAt: new Date().toISOString(),
    });

    // Enforce max 5 active in comparator deterministically
    let activeCount = 0;
    const normalized: SavedScenarioRecord[] = cloudList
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
          id: item.id,
          input: item.input,
          inComparator: active,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        };
      });

    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

export async function upsertScenarioInCloud(
  user: User,
  record: SavedScenarioRecord,
  isNew: boolean
): Promise<void> {
  if (!user.emailVerified) return;

  const cleanId = sanitizeFirestoreId(record.id);
  const docPath = `users/${user.uid}/scenarios/${cleanId}`;
  const docRef = doc(db, 'users', user.uid, 'scenarios', cleanId);

  const safePrice = clampNumber(record.input.propertyPrice || 1000, 1, 10000000);
  const safeDown = clampNumber(record.input.downPaymentAvailable || 0, 0, safePrice);
  const safeExpense = clampNumber(record.input.expenseRatePercent || 0, 0, 30);
  const safeRate = clampNumber(record.input.annualInterestRate || 0, 0, 25);
  const safeYears = clampNumber(Math.round(record.input.durationYears || 25), 1, 40);
  const safeName = (record.input.name || 'Escenario').trim().slice(0, 120) || 'Escenario';

  try {
    const snap = isNew ? null : await getDoc(docRef);
    if (isNew || !snap?.exists()) {
      await setDoc(docRef, {
        id: cleanId,
        uid: user.uid,
        name: safeName,
        propertyPrice: safePrice,
        downPaymentAvailable: safeDown,
        expenseRatePercent: safeExpense,
        annualInterestRate: safeRate,
        durationYears: safeYears,
        inComparator: Boolean(record.inComparator),
        localOriginId: record.id.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        name: safeName,
        propertyPrice: safePrice,
        downPaymentAvailable: safeDown,
        expenseRatePercent: safeExpense,
        annualInterestRate: safeRate,
        durationYears: safeYears,
        inComparator: Boolean(record.inComparator),
        localOriginId: record.id.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }

    const meta = loadSyncMeta(user.uid);
    if (!meta.migratedOriginIds.includes(record.id)) {
      meta.migratedOriginIds.push(record.id);
      meta.lastSyncedAt = new Date().toISOString();
      saveSyncMeta(user.uid, meta);
    }
  } catch (error) {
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
