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
  type Timestamp,
} from 'firebase/firestore';
import { type User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from './firebase';
import { ensureUserProfileDocument, sanitizeFirestoreId } from './firestoreSync';
import {
  AUTONOMOUS_COMMUNITIES,
  type AutonomousCommunity,
  getDefaultTargetDate,
} from '../utils/finance';
import {
  ACTIVE_CLOUD_SYNC_LIMITS,
  CloudSyncBlockedError,
  type CloudSyncBlockedField,
  isCloudSyncBlockedError,
  validatePurchasePlanForCloudSync,
  validateSavingsEntryForCloudSync,
} from './cloudSyncLimits';
import {
  FREE_PURCHASE_PLAN_TASK_IDS,
  MAX_FREE_COMPLETED_TASKS,
  MAX_PREMIUM_COMPLETED_TASKS,
  type PurchasePlanInputs,
  type PurchasePlanSavingsSnapshot,
  createDefaultPurchasePlanInputs,
} from '../utils/purchasePlanEngine';

const PLAN_SYNC_META_STORAGE_KEY = 'finantool_purchase_plan_sync_meta_v1';

export interface PurchasePlanSyncMeta {
  migratedPlanIds: string[];
  dirtyPlanIds: string[];
  blockedPlanIds: string[];
  pendingDeletedPlanIds: string[];
  dirtySnapshotsByPlanId: Record<string, PurchasePlanSavingsSnapshot[]>;
  lastSyncedAt: string;
}

const EMPTY_SYNC_META: PurchasePlanSyncMeta = {
  migratedPlanIds: [],
  dirtyPlanIds: [],
  blockedPlanIds: [],
  pendingDeletedPlanIds: [],
  dirtySnapshotsByPlanId: {},
  lastSyncedAt: '',
};

export function loadPurchasePlanSyncMeta(uid: string): PurchasePlanSyncMeta {
  if (typeof window === 'undefined' || !uid) {
    return { ...EMPTY_SYNC_META, dirtySnapshotsByPlanId: {} };
  }
  try {
    const raw = window.localStorage.getItem(PLAN_SYNC_META_STORAGE_KEY);
    if (!raw) return { ...EMPTY_SYNC_META, dirtySnapshotsByPlanId: {} };
    const parsed = JSON.parse(raw) as Record<string, Partial<PurchasePlanSyncMeta>>;
    const entry = parsed?.[uid];
    if (!entry || typeof entry !== 'object') {
      return { ...EMPTY_SYNC_META, dirtySnapshotsByPlanId: {} };
    }
    return {
      migratedPlanIds: Array.isArray(entry.migratedPlanIds)
        ? entry.migratedPlanIds.filter((x): x is string => typeof x === 'string')
        : [],
      dirtyPlanIds: Array.isArray(entry.dirtyPlanIds)
        ? entry.dirtyPlanIds.filter((x): x is string => typeof x === 'string')
        : [],
      blockedPlanIds: Array.isArray(entry.blockedPlanIds)
        ? entry.blockedPlanIds.filter((x): x is string => typeof x === 'string')
        : [],
      pendingDeletedPlanIds: Array.isArray(entry.pendingDeletedPlanIds)
        ? entry.pendingDeletedPlanIds.filter((x): x is string => typeof x === 'string')
        : [],
      dirtySnapshotsByPlanId:
        entry.dirtySnapshotsByPlanId &&
        typeof entry.dirtySnapshotsByPlanId === 'object'
          ? entry.dirtySnapshotsByPlanId
          : {},
      lastSyncedAt:
        typeof entry.lastSyncedAt === 'string' ? entry.lastSyncedAt : '',
    };
  } catch {
    return { ...EMPTY_SYNC_META, dirtySnapshotsByPlanId: {} };
  }
}

export function savePurchasePlanSyncMeta(
  uid: string,
  meta: PurchasePlanSyncMeta
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const raw = window.localStorage.getItem(PLAN_SYNC_META_STORAGE_KEY);
    const parsed = raw
      ? (JSON.parse(raw) as Record<string, PurchasePlanSyncMeta>)
      : {};
    window.localStorage.setItem(
      PLAN_SYNC_META_STORAGE_KEY,
      JSON.stringify({ ...(parsed || {}), [uid]: meta })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function markPurchasePlanDirty(uid: string, planId: string): void {
  if (!uid || !planId) return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(planId);
  const dirty = new Set(meta.dirtyPlanIds);
  dirty.add(planId);
  dirty.add(cleanId);
  meta.dirtyPlanIds = Array.from(dirty);
  meta.pendingDeletedPlanIds = meta.pendingDeletedPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  savePurchasePlanSyncMeta(uid, meta);
}

export function markPurchasePlanBlocked(uid: string, planId: string): void {
  if (!uid || !planId) return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(planId);
  const dirty = new Set(meta.dirtyPlanIds);
  dirty.add(planId);
  dirty.add(cleanId);
  meta.dirtyPlanIds = Array.from(dirty);
  const blocked = new Set(meta.blockedPlanIds);
  blocked.add(planId);
  blocked.add(cleanId);
  meta.blockedPlanIds = Array.from(blocked);
  savePurchasePlanSyncMeta(uid, meta);
}

export function markPurchasePlanSynced(uid: string, planId: string): void {
  if (!uid || !planId) return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(planId);
  const migrated = new Set(meta.migratedPlanIds);
  migrated.add(planId);
  migrated.add(cleanId);
  meta.migratedPlanIds = Array.from(migrated);
  meta.dirtyPlanIds = meta.dirtyPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  meta.blockedPlanIds = meta.blockedPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  meta.pendingDeletedPlanIds = meta.pendingDeletedPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  meta.lastSyncedAt = new Date().toISOString();
  savePurchasePlanSyncMeta(uid, meta);
}

export function markPurchasePlanPendingDelete(uid: string, planId: string): void {
  if (!uid || !planId || planId === 'primary') return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(planId);
  const pendingDelete = new Set(meta.pendingDeletedPlanIds);
  pendingDelete.add(cleanId);
  meta.pendingDeletedPlanIds = Array.from(pendingDelete);
  meta.dirtyPlanIds = meta.dirtyPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  savePurchasePlanSyncMeta(uid, meta);
}

export function markPurchasePlanDeletedInCloud(uid: string, planId: string): void {
  if (!uid || !planId) return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanId = sanitizeFirestoreId(planId);
  meta.pendingDeletedPlanIds = meta.pendingDeletedPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  meta.migratedPlanIds = meta.migratedPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  meta.dirtyPlanIds = meta.dirtyPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  meta.blockedPlanIds = meta.blockedPlanIds.filter(
    (id) => id !== planId && id !== cleanId
  );
  delete meta.dirtySnapshotsByPlanId[planId];
  delete meta.dirtySnapshotsByPlanId[cleanId];
  savePurchasePlanSyncMeta(uid, meta);
}

export function addDirtySavingsSnapshot(
  uid: string,
  planId: string,
  entry: PurchasePlanSavingsSnapshot
): void {
  if (!uid || !planId) return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanPlanId = sanitizeFirestoreId(planId);
  const existing = meta.dirtySnapshotsByPlanId[cleanPlanId] ?? [];
  if (!existing.some((e) => e.id === entry.id)) {
    meta.dirtySnapshotsByPlanId[cleanPlanId] = [...existing, entry];
    savePurchasePlanSyncMeta(uid, meta);
  }
}

export function clearDirtySavingsSnapshot(
  uid: string,
  planId: string,
  entryId: string
): void {
  if (!uid || !planId) return;
  const meta = loadPurchasePlanSyncMeta(uid);
  const cleanPlanId = sanitizeFirestoreId(planId);
  const existing = meta.dirtySnapshotsByPlanId[cleanPlanId];
  if (!existing) return;
  const next = existing.filter((e) => e.id !== entryId);
  if (next.length === 0) {
    delete meta.dirtySnapshotsByPlanId[cleanPlanId];
  } else {
    meta.dirtySnapshotsByPlanId[cleanPlanId] = next;
  }
  savePurchasePlanSyncMeta(uid, meta);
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
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return fallbackIso;
}

function normalizeCommunity(raw: unknown): AutonomousCommunity {
  if (
    typeof raw === 'string' &&
    AUTONOMOUS_COMMUNITIES.includes(raw as AutonomousCommunity)
  ) {
    return raw as AutonomousCommunity;
  }
  return 'Madrid (Comunidad de)';
}

export function sanitizeCompletedTasksForTier(
  completedTaskIds: unknown,
  isPremium: boolean
): string[] {
  const maxTasks = isPremium
    ? MAX_PREMIUM_COMPLETED_TASKS
    : MAX_FREE_COMPLETED_TASKS;
  if (!Array.isArray(completedTaskIds)) return [];

  const deduped = Array.from(
    new Set(
      completedTaskIds
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 64))
    )
  );

  if (!isPremium) {
    deduped.sort((a, b) => {
      const aFree = FREE_PURCHASE_PLAN_TASK_IDS.includes(a) ? 0 : 1;
      const bFree = FREE_PURCHASE_PLAN_TASK_IDS.includes(b) ? 0 : 1;
      return aFree - bFree;
    });
  }

  return deduped.slice(0, maxTasks);
}

function buildValidatedPlanPayload(
  plan: PurchasePlanInputs,
  uid: string,
  planId: string,
  isPremium: boolean
) {
  const validation = validatePurchasePlanForCloudSync(
    plan,
    ACTIVE_CLOUD_SYNC_LIMITS
  );
  if (!validation.ok) {
    throw new CloudSyncBlockedError(
      'purchasePlan',
      plan.id,
      validation.blockedFields
    );
  }

  const safeName =
    (plan.name || 'Mi plan de compra').trim().slice(0, 100) ||
    'Mi plan de compra';
  const safeCommunity = normalizeCommunity(plan.community);
  const safeTargetDate = /^\d{4}-(0[1-9]|1[0-2])$/.test(plan.targetPurchaseDate)
    ? plan.targetPurchaseDate
    : getDefaultTargetDate(30);
  const safeTasks = sanitizeCompletedTasksForTier(plan.completedTaskIds, isPremium);

  return {
    id: planId,
    uid,
    name: safeName,
    monthlyNetHouseholdIncome: plan.monthlyNetHouseholdIncome,
    currentSavings: plan.currentSavings,
    monthlyHabitualExpenses: plan.monthlyHabitualExpenses,
    plannedMonthlySavings: plan.plannedMonthlySavings,
    buyersCount: plan.buyersCount === 2 ? 2 : 1,
    community: safeCommunity,
    targetPropertyPrice: plan.targetPropertyPrice,
    propertyType: plan.propertyType === 'new' ? 'new' : 'second-hand',
    targetPurchaseDate: safeTargetDate,
    desiredFinancingPercent:
      plan.desiredFinancingPercent === null ||
      plan.desiredFinancingPercent === undefined
        ? null
        : plan.desiredFinancingPercent,
    annualInterestRate: plan.annualInterestRate,
    durationYears: plan.durationYears,
    annualSavingsYieldPercent: plan.annualSavingsYieldPercent,
    itpRatePercent: plan.itpRatePercent,
    ivaRatePercent: plan.ivaRatePercent,
    ajdRatePercent: plan.ajdRatePercent,
    notaryFee: plan.notaryFee,
    registryFee: plan.registryFee,
    agencyFee: plan.agencyFee,
    appraisalFee: plan.appraisalFee,
    otherFees: plan.otherFees,
    completedTaskIds: safeTasks,
    wizardCompleted: Boolean(plan.wizardCompleted),
  };
}

function hydratePlanFromFirestoreDoc(
  docId: string,
  data: Record<string, unknown>
): PurchasePlanInputs {
  const nowIso = new Date().toISOString();
  return createDefaultPurchasePlanInputs({
    id: docId,
    name: typeof data.name === 'string' ? data.name : 'Mi plan de compra',
    monthlyNetHouseholdIncome: Number(data.monthlyNetHouseholdIncome) || 3000,
    currentSavings: Number(data.currentSavings) || 0,
    monthlyHabitualExpenses: Number(data.monthlyHabitualExpenses) || 0,
    plannedMonthlySavings: Number(data.plannedMonthlySavings) || 0,
    buyersCount: Number(data.buyersCount) === 2 ? 2 : 1,
    community: normalizeCommunity(data.community),
    targetPropertyPrice: Number(data.targetPropertyPrice) || 230000,
    propertyType: data.propertyType === 'new' ? 'new' : 'second-hand',
    targetPurchaseDate:
      typeof data.targetPurchaseDate === 'string' &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(data.targetPurchaseDate)
        ? data.targetPurchaseDate
        : getDefaultTargetDate(30),
    desiredFinancingPercent:
      data.desiredFinancingPercent === null ||
      data.desiredFinancingPercent === undefined
        ? null
        : Number(data.desiredFinancingPercent),
    annualInterestRate:
      typeof data.annualInterestRate === 'number'
        ? data.annualInterestRate
        : 3.1,
    durationYears: Math.round(Number(data.durationYears) || 30),
    annualSavingsYieldPercent: Number(data.annualSavingsYieldPercent) || 0,
    itpRatePercent:
      typeof data.itpRatePercent === 'number' ? data.itpRatePercent : 8,
    ivaRatePercent:
      typeof data.ivaRatePercent === 'number' ? data.ivaRatePercent : 10,
    ajdRatePercent:
      typeof data.ajdRatePercent === 'number' ? data.ajdRatePercent : 1,
    notaryFee: typeof data.notaryFee === 'number' ? data.notaryFee : 950,
    registryFee: typeof data.registryFee === 'number' ? data.registryFee : 600,
    agencyFee: typeof data.agencyFee === 'number' ? data.agencyFee : 450,
    appraisalFee:
      typeof data.appraisalFee === 'number' ? data.appraisalFee : 400,
    otherFees: typeof data.otherFees === 'number' ? data.otherFees : 150,
    completedTaskIds: Array.isArray(data.completedTaskIds)
      ? data.completedTaskIds.filter((x): x is string => typeof x === 'string')
      : [],
    wizardCompleted: Boolean(data.wizardCompleted),
    createdAt: timestampToIso(data.createdAt, nowIso),
    updatedAt: timestampToIso(data.updatedAt, nowIso),
  });
}

export function isPermissionDeniedDiagnostic(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message.includes('permission-denied')) return true;
  try {
    const parsed = JSON.parse(error.message) as { code?: string };
    return parsed?.code === 'permission-denied';
  } catch {
    return false;
  }
}

export interface MergePurchasePlansInput {
  cloudPlans: PurchasePlanInputs[];
  localPlans: PurchasePlanInputs[];
  isPremium: boolean;
  syncMeta: PurchasePlanSyncMeta;
}

export interface MergePurchasePlansResult {
  mergedPlans: PurchasePlanInputs[];
  plansToUpload: Array<{ plan: PurchasePlanInputs; isNew: boolean }>;
  planIdsToDelete: string[];
}

/**
 * Fusión determinista sin duplicados ni pérdida de ediciones locales pendientes
 * (p. ej. borradores o cambios guardados en localStorage mientras rules_pending / offline).
 */
export function mergePurchasePlansSnapshot({
  cloudPlans,
  localPlans,
  isPremium,
  syncMeta,
}: MergePurchasePlansInput): MergePurchasePlansResult {
  const dirtySet = new Set(syncMeta.dirtyPlanIds);
  const blockedSet = new Set(syncMeta.blockedPlanIds ?? []);
  const protectedSet = new Set([...dirtySet, ...blockedSet]);
  const migratedSet = new Set(syncMeta.migratedPlanIds);
  const pendingDeleteSet = new Set(syncMeta.pendingDeletedPlanIds);

  const cloudById = new Map<string, PurchasePlanInputs>();
  for (const cp of cloudPlans) {
    cloudById.set(cp.id, cp);
  }

  const localById = new Map<string, PurchasePlanInputs>();
  for (const lp of localPlans) {
    const normalizedId =
      lp.id === 'primary' ? 'primary' : sanitizeFirestoreId(lp.id);
    localById.set(normalizedId, { ...lp, id: normalizedId });
  }

  const planIdsToDelete: string[] = [];
  if (isPremium) {
    for (const delId of pendingDeleteSet) {
      if (delId !== 'primary' && cloudById.has(delId)) {
        planIdsToDelete.push(delId);
        cloudById.delete(delId);
      }
    }
  }

  const mergedById = new Map<string, PurchasePlanInputs>();
  const plansToUpload: Array<{ plan: PurchasePlanInputs; isNew: boolean }> = [];

  // 1. Plan principal ('primary')
  const cloudPrimary = cloudById.get('primary');
  const localPrimary = localById.get('primary') ?? localPlans[0];
  if (cloudPrimary) {
    if (localPrimary && localPrimary.id === 'primary' && protectedSet.has('primary')) {
      mergedById.set('primary', localPrimary);
      plansToUpload.push({ plan: localPrimary, isNew: false });
    } else {
      mergedById.set('primary', cloudPrimary);
    }
  } else if (localPrimary) {
    const normalizedPrimary = { ...localPrimary, id: 'primary' };
    const shouldMigratePrimary =
      normalizedPrimary.wizardCompleted ||
      protectedSet.has('primary') ||
      normalizedPrimary.createdAt !== normalizedPrimary.updatedAt;
    if (shouldMigratePrimary) {
      mergedById.set('primary', normalizedPrimary);
      plansToUpload.push({ plan: normalizedPrimary, isNew: true });
    } else {
      mergedById.set('primary', normalizedPrimary);
    }
  }

  // 2. Escenarios adicionales (solo Premium)
  if (isPremium) {
    for (const [id, cloudPlan] of cloudById.entries()) {
      if (id === 'primary') continue;
      const localMatch = localById.get(id);
      if (localMatch && protectedSet.has(id)) {
        mergedById.set(id, localMatch);
        plansToUpload.push({ plan: localMatch, isNew: false });
      } else {
        mergedById.set(id, cloudPlan);
      }
    }

    for (const [id, localPlan] of localById.entries()) {
      if (id === 'primary' || mergedById.has(id) || pendingDeleteSet.has(id)) {
        continue;
      }
      const isDirtyOrNeverMigrated = protectedSet.has(id) || !migratedSet.has(id);
      if (isDirtyOrNeverMigrated) {
        mergedById.set(id, localPlan);
        plansToUpload.push({ plan: localPlan, isNew: true });
      }
    }
  }

  const mergedPlans = Array.from(mergedById.values()).sort((a, b) => {
    if (a.id === 'primary') return -1;
    if (b.id === 'primary') return 1;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  return {
    mergedPlans,
    plansToUpload,
    planIdsToDelete,
  };
}

export function mergeSavingsSnapshots(
  cloudEntries: PurchasePlanSavingsSnapshot[],
  localEntries: PurchasePlanSavingsSnapshot[],
  dirtyEntries: PurchasePlanSavingsSnapshot[]
): {
  merged: PurchasePlanSavingsSnapshot[];
  entriesToUpload: PurchasePlanSavingsSnapshot[];
} {
  const cloudIds = new Set(cloudEntries.map((e) => e.id));
  const byId = new Map<string, PurchasePlanSavingsSnapshot>();
  for (const c of cloudEntries) {
    byId.set(c.id, c);
  }
  const entriesToUpload: PurchasePlanSavingsSnapshot[] = [];
  for (const d of dirtyEntries) {
    if (!cloudIds.has(d.id)) {
      byId.set(d.id, d);
      entriesToUpload.push(d);
    }
  }
  for (const l of localEntries) {
    if (!byId.has(l.id) && dirtyEntries.some((d) => d.id === l.id)) {
      byId.set(l.id, l);
    }
  }
  const merged = Array.from(byId.values()).sort((a, b) =>
    a.monthLabel.localeCompare(b.monthLabel)
  );
  return { merged, entriesToUpload };
}

export interface BlockedPlanSummary {
  planId: string;
  name: string;
  blockedFields: CloudSyncBlockedField[];
}

export interface LoadAndMergePurchasePlansResult {
  mergedPlans: PurchasePlanInputs[];
  blockedPlans: BlockedPlanSummary[];
}

export async function loadAndMergePurchasePlansWithMeta(
  user: User,
  localPlans: PurchasePlanInputs[],
  isPremium: boolean
): Promise<LoadAndMergePurchasePlansResult> {
  if (!user.emailVerified) {
    return { mergedPlans: localPlans, blockedPlans: [] };
  }

  await ensureUserProfileDocument(user);

  const cloudPlans: PurchasePlanInputs[] = [];
  if (isPremium) {
    const colPath = `users/${user.uid}/purchasePlans`;
    const colRef = collection(db, 'users', user.uid, 'purchasePlans');
    try {
      const q = query(colRef, where('uid', '==', user.uid), limit(20));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        cloudPlans.push(hydratePlanFromFirestoreDoc(d.id, d.data()));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  } else {
    const primaryPath = `users/${user.uid}/purchasePlans/primary`;
    const primaryRef = doc(db, 'users', user.uid, 'purchasePlans', 'primary');
    try {
      const snap = await getDoc(primaryRef);
      if (snap.exists()) {
        cloudPlans.push(hydratePlanFromFirestoreDoc('primary', snap.data()));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, primaryPath);
    }
  }

  const syncMeta = loadPurchasePlanSyncMeta(user.uid);
  const { mergedPlans, plansToUpload, planIdsToDelete } =
    mergePurchasePlansSnapshot({
      cloudPlans,
      localPlans,
      isPremium,
      syncMeta,
    });

  for (const delId of planIdsToDelete) {
    await deletePurchasePlanInCloud(user, delId);
  }

  const blockedPlans: BlockedPlanSummary[] = [];
  for (const item of plansToUpload) {
    try {
      await upsertPurchasePlanInCloud(user, item.plan, item.isNew, isPremium);
    } catch (error) {
      if (isCloudSyncBlockedError(error)) {
        blockedPlans.push({
          planId: item.plan.id,
          name: item.plan.name || 'Mi plan de compra',
          blockedFields: error.blockedFields,
        });
        continue;
      }
      throw error;
    }
  }

  // Registrar los planes ya presentes en la nube como migrados para respetar futuras eliminaciones remotas
  const updatedMeta = loadPurchasePlanSyncMeta(user.uid);
  const migratedSet = new Set(updatedMeta.migratedPlanIds);
  for (const cp of cloudPlans) {
    if (!planIdsToDelete.includes(cp.id)) {
      migratedSet.add(cp.id);
    }
  }
  updatedMeta.migratedPlanIds = Array.from(migratedSet);
  updatedMeta.lastSyncedAt = new Date().toISOString();
  savePurchasePlanSyncMeta(user.uid, updatedMeta);

  return { mergedPlans, blockedPlans };
}

export async function loadAndMergePurchasePlansFromCloud(
  user: User,
  localPlans: PurchasePlanInputs[],
  isPremium: boolean
): Promise<PurchasePlanInputs[]> {
  const result = await loadAndMergePurchasePlansWithMeta(
    user,
    localPlans,
    isPremium
  );
  return result.mergedPlans;
}

export async function upsertPurchasePlanInCloud(
  user: User,
  plan: PurchasePlanInputs,
  isNew: boolean,
  isPremium: boolean
): Promise<void> {
  if (!user.emailVerified) return;

  const targetId = isPremium ? sanitizeFirestoreId(plan.id) : 'primary';
  let payload;
  try {
    payload = buildValidatedPlanPayload(plan, user.uid, targetId, isPremium);
  } catch (error) {
    if (isCloudSyncBlockedError(error)) {
      markPurchasePlanBlocked(user.uid, targetId);
    }
    throw error;
  }

  const docPath = `users/${user.uid}/purchasePlans/${targetId}`;
  const docRef = doc(db, 'users', user.uid, 'purchasePlans', targetId);

  try {
    await ensureUserProfileDocument(user);
    const snap = isNew ? null : await getDoc(docRef);
    if (isNew || !snap?.exists()) {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { id: _id, uid: _uid, ...mutableFields } = payload;
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
    markPurchasePlanSynced(user.uid, targetId);
  } catch (error) {
    markPurchasePlanDirty(user.uid, targetId);
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      docPath
    );
  }
}

export async function deletePurchasePlanInCloud(
  user: User,
  planId: string
): Promise<void> {
  if (!user.emailVerified) return;
  const cleanId = sanitizeFirestoreId(planId);
  const docPath = `users/${user.uid}/purchasePlans/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'purchasePlans', cleanId));
    markPurchasePlanDeletedInCloud(user.uid, cleanId);
  } catch (error) {
    markPurchasePlanPendingDelete(user.uid, cleanId);
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function loadSavingsHistoryFromCloud(
  user: User,
  planId: string,
  localEntries: PurchasePlanSavingsSnapshot[] = []
): Promise<PurchasePlanSavingsSnapshot[]> {
  if (!user.emailVerified) return localEntries;
  const cleanPlanId = sanitizeFirestoreId(planId);
  const colPath = `users/${user.uid}/purchasePlans/${cleanPlanId}/savingsHistory`;
  const colRef = collection(
    db,
    'users',
    user.uid,
    'purchasePlans',
    cleanPlanId,
    'savingsHistory'
  );
  try {
    const q = query(colRef, where('uid', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    const nowIso = new Date().toISOString();
    const cloudEntries = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          monthLabel:
            typeof data.monthLabel === 'string' &&
            /^\d{4}-(0[1-9]|1[0-2])$/.test(data.monthLabel)
              ? data.monthLabel
              : nowIso.slice(0, 7),
          amountEur: Number(data.amountEur),
          note: typeof data.note === 'string' ? data.note.slice(0, 120) : '',
          recordedAt: timestampToIso(data.recordedAt, nowIso),
        } satisfies PurchasePlanSavingsSnapshot;
      })
      .sort((a, b) => a.monthLabel.localeCompare(b.monthLabel));

    const meta = loadPurchasePlanSyncMeta(user.uid);
    const dirtyEntries = meta.dirtySnapshotsByPlanId[cleanPlanId] ?? [];
    const { merged, entriesToUpload } = mergeSavingsSnapshots(
      cloudEntries,
      localEntries,
      dirtyEntries
    );

    for (const pendingEntry of entriesToUpload) {
      try {
        await addSavingsSnapshotInCloud(user, cleanPlanId, pendingEntry);
      } catch (error) {
        if (isCloudSyncBlockedError(error)) {
          continue;
        }
        throw error;
      }
    }

    return merged;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function addSavingsSnapshotInCloud(
  user: User,
  planId: string,
  entry: PurchasePlanSavingsSnapshot
): Promise<void> {
  if (!user.emailVerified) return;
  const cleanPlanId = sanitizeFirestoreId(planId);
  const cleanEntryId = sanitizeFirestoreId(entry.id);

  const validation = validateSavingsEntryForCloudSync(
    entry,
    ACTIVE_CLOUD_SYNC_LIMITS
  );
  if (!validation.ok) {
    addDirtySavingsSnapshot(user.uid, cleanPlanId, entry);
    throw new CloudSyncBlockedError(
      'savingsSnapshot',
      entry.id,
      validation.blockedFields
    );
  }

  const docPath = `users/${user.uid}/purchasePlans/${cleanPlanId}/savingsHistory/${cleanEntryId}`;
  const docRef = doc(
    db,
    'users',
    user.uid,
    'purchasePlans',
    cleanPlanId,
    'savingsHistory',
    cleanEntryId
  );
  try {
    await setDoc(docRef, {
      id: cleanEntryId,
      uid: user.uid,
      planId: cleanPlanId,
      monthLabel: /^\d{4}-(0[1-9]|1[0-2])$/.test(entry.monthLabel)
        ? entry.monthLabel
        : new Date().toISOString().slice(0, 7),
      amountEur: entry.amountEur,
      note: (entry.note || '').trim().slice(0, 120),
      recordedAt: serverTimestamp(),
    });
    clearDirtySavingsSnapshot(user.uid, cleanPlanId, cleanEntryId);
  } catch (error) {
    addDirtySavingsSnapshot(user.uid, cleanPlanId, entry);
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteSavingsSnapshotInCloud(
  user: User,
  planId: string,
  entryId: string
): Promise<void> {
  if (!user.emailVerified) return;
  const cleanPlanId = sanitizeFirestoreId(planId);
  const cleanEntryId = sanitizeFirestoreId(entryId);
  clearDirtySavingsSnapshot(user.uid, cleanPlanId, cleanEntryId);
  const docPath = `users/${user.uid}/purchasePlans/${cleanPlanId}/savingsHistory/${cleanEntryId}`;
  try {
    await deleteDoc(
      doc(
        db,
        'users',
        user.uid,
        'purchasePlans',
        cleanPlanId,
        'savingsHistory',
        cleanEntryId
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
