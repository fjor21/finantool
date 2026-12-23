import { useCallback, useEffect, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import { type FinanToolPersistedState } from './useFinanToolState';
import {
  MAX_FREE_COMPLETED_TASKS,
  MAX_PREMIUM_COMPLETED_TASKS,
  type PurchasePlanInputs,
  type PurchasePlanSavingsSnapshot,
  createDefaultPurchasePlanInputs,
} from '../utils/purchasePlanEngine';
import {
  addDirtySavingsSnapshot,
  addSavingsSnapshotInCloud,
  deletePurchasePlanInCloud,
  deleteSavingsSnapshotInCloud,
  isPermissionDeniedDiagnostic,
  loadAndMergePurchasePlansWithMeta,
  loadSavingsHistoryFromCloud,
  markPurchasePlanDirty,
  markPurchasePlanPendingDelete,
  sanitizeCompletedTasksForTier,
  upsertPurchasePlanInCloud,
} from '../lib/purchasePlanSync';
import {
  type CloudSyncBlockedField,
  isCloudSyncBlockedError,
} from '../lib/cloudSyncLimits';
import { getDefaultClosingCostOverrides } from '../utils/regionalTaxes';

const PLANS_STORAGE_PREFIX = 'finantool_purchase_plans_v1';
const SNAPSHOTS_STORAGE_PREFIX = 'finantool_purchase_plan_snapshots_v1';

export type PurchasePlanSyncStatus =
  | 'local'
  | 'unverified'
  | 'loading'
  | 'syncing'
  | 'synced'
  | 'blocked'
  | 'rules_pending'
  | 'error';

function storageKeyForPlans(uid: string | null | undefined): string {
  return `${PLANS_STORAGE_PREFIX}:${uid || 'guest'}`;
}

function storageKeyForSnapshots(uid: string | null | undefined): string {
  return `${SNAPSHOTS_STORAGE_PREFIX}:${uid || 'guest'}`;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parsePlansArray(raw: string | null): PurchasePlanInputs[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const valid = parsed
      .filter(
        (item): item is PurchasePlanInputs =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.targetPropertyPrice === 'number'
      )
      .map((item) => createDefaultPurchasePlanInputs(item));
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

function loadLocalPlans(uid: string | null | undefined): PurchasePlanInputs[] {
  const fallback = [createDefaultPurchasePlanInputs({ id: 'primary' })];
  if (typeof window === 'undefined') return fallback;

  const accountPlans = parsePlansArray(
    window.localStorage.getItem(storageKeyForPlans(uid))
  );
  if (accountPlans) return accountPlans;

  if (uid) {
    const guestPlans = parsePlansArray(
      window.localStorage.getItem(storageKeyForPlans(null))
    );
    if (guestPlans) {
      const hasGuestEdits = guestPlans.some(
        (p) => p.wizardCompleted || p.createdAt !== p.updatedAt
      );
      if (hasGuestEdits) {
        return guestPlans;
      }
    }
  }

  return fallback;
}

function loadLocalSnapshots(
  uid: string | null | undefined
): Record<string, PurchasePlanSavingsSnapshot[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKeyForSnapshots(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, PurchasePlanSavingsSnapshot[]>)
      : {};
  } catch {
    return {};
  }
}

interface OwnedState<T> {
  ownerUid: string | null;
  data: T;
}

export function usePurchasePlansStore(
  user: User | null = null,
  authReady = true,
  isPremium = false
) {
  const uid = user?.uid ?? null;

  const [plansState, setPlansState] = useState<OwnedState<PurchasePlanInputs[]>>(
    () => ({
      ownerUid: uid,
      data: loadLocalPlans(uid),
    })
  );
  const [activePlanId, setActivePlanId] = useState<string>('primary');
  const [snapshotsState, setSnapshotsState] = useState<
    OwnedState<Record<string, PurchasePlanSavingsSnapshot[]>>
  >(() => ({
    ownerUid: uid,
    data: loadLocalSnapshots(uid),
  }));
  const [syncStatus, setSyncStatus] = useState<PurchasePlanSyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [blockedFields, setBlockedFields] = useState<CloudSyncBlockedField[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [syncAttemptNonce, setSyncAttemptNonce] = useState(0);

  const plans = plansState.ownerUid === uid ? plansState.data : loadLocalPlans(uid);
  const snapshotsByPlanId =
    snapshotsState.ownerUid === uid ? snapshotsState.data : loadLocalSnapshots(uid);

  const plansRef = useRef<PurchasePlanInputs[]>(plans);
  plansRef.current = plans;
  const snapshotsRef = useRef<Record<string, PurchasePlanSavingsSnapshot[]>>(
    snapshotsByPlanId
  );
  snapshotsRef.current = snapshotsByPlanId;
  const uidRef = useRef<string | null>(uid);
  uidRef.current = uid;

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionKeyRef = useRef<string | null>(null);
  const loadedHistoryPlanIdsRef = useRef<Set<string>>(new Set());

  // Recargar cache aislada por cuenta cuando cambia el usuario y cancelar autosaves pendientes del usuario anterior
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const loaded = loadLocalPlans(uid);
    const loadedSnaps = loadLocalSnapshots(uid);
    plansRef.current = loaded;
    snapshotsRef.current = loadedSnaps;
    setPlansState({ ownerUid: uid, data: loaded });
    setActivePlanId((prev) =>
      loaded.some((p) => p.id === prev) ? prev : loaded[0]?.id || 'primary'
    );
    setSnapshotsState({ ownerUid: uid, data: loadedSnaps });
    loadedHistoryPlanIdsRef.current.clear();
  }, [uid]);

  // Solo persistir en localStorage cuando el estado pertenece realmente al uid actual
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (plansState.ownerUid !== uid) return;
    try {
      window.localStorage.setItem(
        storageKeyForPlans(uid),
        JSON.stringify(plansState.data)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [plansState, uid]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (snapshotsState.ownerUid !== uid) return;
    try {
      window.localStorage.setItem(
        storageKeyForSnapshots(uid),
        JSON.stringify(snapshotsState.data)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [snapshotsState, uid]);

  // Carga inicial y fusión segura desde Firestore tras login verificado
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      sessionKeyRef.current = null;
      setSyncStatus('local');
      setSyncError(null);
      return;
    }

    if (!user.emailVerified) {
      sessionKeyRef.current = null;
      setSyncStatus('unverified');
      setSyncError(null);
      return;
    }

    const sessionKey = `${user.uid}:${isPremium ? 'premium' : 'free'}:${syncAttemptNonce}`;
    if (sessionKeyRef.current === sessionKey) {
      return;
    }

    let cancelled = false;
    sessionKeyRef.current = sessionKey;
    setSyncStatus('loading');
    setSyncError(null);

    const freshLocalForUser = loadLocalPlans(user.uid);

    loadAndMergePurchasePlansWithMeta(user, freshLocalForUser, isPremium)
      .then(({ mergedPlans: merged, blockedPlans }) => {
        if (cancelled || uidRef.current !== user.uid) return;
        const visiblePlans = isPremium
          ? merged
          : [merged.find((p) => p.id === 'primary') ?? { ...merged[0], id: 'primary' }];
        plansRef.current = visiblePlans;
        setPlansState({ ownerUid: user.uid, data: visiblePlans });
        setActivePlanId((prev) =>
          visiblePlans.some((p) => p.id === prev)
            ? prev
            : visiblePlans[0]?.id || 'primary'
        );
        // Limpiar borrador de invitado ya migrado para evitar reutilización cruzada en otro login futuro
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.removeItem(storageKeyForPlans(null));
          } catch {
            // Ignore storage errors
          }
        }
        if (blockedPlans.length > 0) {
          const allFields = blockedPlans.flatMap((b) => b.blockedFields);
          setBlockedFields(allFields);
          setSyncStatus('blocked');
          setSyncError(
            `Sincronización bloqueada para proteger tus datos: ${allFields[0]?.reason ?? 'un campo supera los límites actuales de la nube.'} Tus valores originales siguen intactos en este navegador.`
          );
        } else {
          setBlockedFields([]);
          setSyncStatus('synced');
          setLastSavedAt(new Date().toISOString());
        }
      })
      .catch((error) => {
        if (cancelled || uidRef.current !== user.uid) return;
        if (isPermissionDeniedDiagnostic(error)) {
          setSyncStatus('rules_pending');
          setSyncError(
            'Tu plan se guarda en este dispositivo mientras se despliegan en Firebase las nuevas reglas de seguridad de «Mi plan de compra».'
          );
          return;
        }
        setSyncStatus('error');
        setSyncError(
          'No se pudo cargar tu plan desde Firestore; se conserva tu copia local.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, user?.uid, user?.emailVerified, isPremium, syncAttemptNonce]);

  // Cargar historial de evolución del ahorro (Premium) cuando cambia el plan activo
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !isPremium) return;
    if (!activePlanId || loadedHistoryPlanIdsRef.current.has(activePlanId)) {
      return;
    }
    let cancelled = false;
    const localEntries = snapshotsRef.current[activePlanId] ?? [];

    loadSavingsHistoryFromCloud(user, activePlanId, localEntries)
      .then((entries) => {
        if (cancelled || uidRef.current !== user.uid) return;
        loadedHistoryPlanIdsRef.current.add(activePlanId);
        setSnapshotsState((prev) => {
          const base = prev.ownerUid === user.uid ? prev.data : {};
          const next = {
            ...base,
            [activePlanId]: entries,
          };
          snapshotsRef.current = next;
          return { ownerUid: user.uid, data: next };
        });
      })
      .catch((error) => {
        if (cancelled || uidRef.current !== user.uid) return;
        if (isPermissionDeniedDiagnostic(error)) {
          setSyncStatus('rules_pending');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isPremium, activePlanId, syncAttemptNonce]);

  const persistPlanToCloud = useCallback(
    async (plan: PurchasePlanInputs, isNew = false) => {
      if (!user || !user.emailVerified) return;
      if (!isPremium && plan.id !== 'primary') return;

      const targetUid = user.uid;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await upsertPurchasePlanInCloud(user, plan, isNew, isPremium);
        if (uidRef.current !== targetUid) return;
        setBlockedFields([]);
        setSyncStatus('synced');
        setLastSavedAt(new Date().toISOString());
      } catch (error) {
        if (uidRef.current !== targetUid) return;
        if (isCloudSyncBlockedError(error)) {
          setBlockedFields(error.blockedFields);
          setSyncStatus('blocked');
          setSyncError(error.message);
          return;
        }
        if (isPermissionDeniedDiagnostic(error)) {
          setSyncStatus('rules_pending');
          setSyncError(
            'Guardado localmente. La sincronización en la nube se activará al desplegar las nuevas reglas de Firestore.'
          );
          return;
        }
        setSyncStatus('error');
        setSyncError(
          'No se pudo guardar el último cambio en la nube; permanece guardado en este navegador.'
        );
      }
    },
    [user, isPremium]
  );

  const scheduleCloudAutosave = useCallback(
    (plan: PurchasePlanInputs) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (!user || !user.emailVerified) return;

      debounceTimerRef.current = setTimeout(() => {
        void persistPlanToCloud(plan, false);
      }, 1100);
    },
    [user, persistPlanToCloud]
  );

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const retryCloudSync = useCallback(() => {
    loadedHistoryPlanIdsRef.current.clear();
    setSyncAttemptNonce((n) => n + 1);
  }, []);

  const visiblePlans = isPremium
    ? plans
    : [plans.find((p) => p.id === 'primary') ?? plans[0]];

  const activePlan =
    visiblePlans.find((p) => p.id === activePlanId) ??
    visiblePlans[0] ??
    createDefaultPurchasePlanInputs({ id: 'primary' });

  const updateActivePlan = useCallback(
    (patch: Partial<PurchasePlanInputs>, options?: { immediate?: boolean }) => {
      const now = new Date().toISOString();
      const currentList = plansRef.current;
      const targetId = currentList.some((p) => p.id === activePlan.id)
        ? activePlan.id
        : currentList[0]?.id || 'primary';
      const currentTarget = currentList.find((p) => p.id === targetId);
      if (!currentTarget) return;

      const nextUpdated: PurchasePlanInputs = {
        ...currentTarget,
        ...patch,
        updatedAt: now,
      };
      const nextList = currentList.map((p) =>
        p.id === targetId ? nextUpdated : p
      );
      plansRef.current = nextList;
      setPlansState({ ownerUid: uid, data: nextList });

      if (uid && user?.emailVerified) {
        markPurchasePlanDirty(uid, nextUpdated.id);
      }

      if (options?.immediate) {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        void persistPlanToCloud(nextUpdated, false);
      } else {
        scheduleCloudAutosave(nextUpdated);
      }
    },
    [activePlan.id, uid, user?.emailVerified, persistPlanToCloud, scheduleCloudAutosave]
  );

  const savePlanNow = useCallback(
    (plan: PurchasePlanInputs, isNew = false) => {
      const now = new Date().toISOString();
      const updated = { ...plan, updatedAt: now };
      const currentList = plansRef.current;
      const exists = currentList.some((p) => p.id === updated.id);
      const nextList = exists
        ? currentList.map((p) => (p.id === updated.id ? updated : p))
        : [...currentList, updated];
      plansRef.current = nextList;
      setPlansState({ ownerUid: uid, data: nextList });

      if (uid && user?.emailVerified) {
        markPurchasePlanDirty(uid, updated.id);
      }

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      void persistPlanToCloud(updated, isNew);
    },
    [uid, user?.emailVerified, persistPlanToCloud]
  );

  const toggleTask = useCallback(
    (taskId: string): { ok: boolean; reason?: string } => {
      const current = sanitizeCompletedTasksForTier(
        activePlan.completedTaskIds,
        isPremium
      );
      const alreadyDone = current.includes(taskId);
      if (alreadyDone) {
        updateActivePlan({
          completedTaskIds: current.filter((id) => id !== taskId),
        });
        return { ok: true };
      }

      const maxAllowed = isPremium
        ? MAX_PREMIUM_COMPLETED_TASKS
        : MAX_FREE_COMPLETED_TASKS;
      if (current.length >= maxAllowed) {
        return {
          ok: false,
          reason: isPremium
            ? `Has alcanzado el límite de ${MAX_PREMIUM_COMPLETED_TASKS} tareas completadas.`
            : `El plan gratuito permite seguir hasta ${MAX_FREE_COMPLETED_TASKS} tareas básicas. Activa Premium para desbloquear la hoja de ruta completa.`,
        };
      }

      updateActivePlan({
        completedTaskIds: [...current, taskId],
      });
      return { ok: true };
    },
    [activePlan.completedTaskIds, isPremium, updateActivePlan]
  );

  const createPlanScenario = useCallback(
    (
      seed?: Partial<PurchasePlanInputs>
    ): { ok: boolean; reason?: string; created?: PurchasePlanInputs } => {
      if (!isPremium) {
        return {
          ok: false,
          reason:
            'Crear múltiples escenarios de «Mi plan de compra» está reservado a FinanTool Premium (7,99 €/mes).',
        };
      }

      const nextIndex = plansRef.current.length + 1;
      const created = createDefaultPurchasePlanInputs({
        ...activePlan,
        ...seed,
        id: createId('plan'),
        name:
          seed?.name?.trim() ||
          `Escenario ${nextIndex} · ${activePlan.community.split(' ')[0]}`,
        completedTaskIds: [],
        wizardCompleted: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      const nextList = [...plansRef.current, created];
      plansRef.current = nextList;
      setPlansState({ ownerUid: uid, data: nextList });
      setActivePlanId(created.id);
      if (uid && user?.emailVerified) {
        markPurchasePlanDirty(uid, created.id);
      }
      void persistPlanToCloud(created, true);
      return { ok: true, created };
    },
    [isPremium, activePlan, uid, user?.emailVerified, persistPlanToCloud]
  );

  const deletePlanScenario = useCallback(
    (planId: string): { ok: boolean; reason?: string } => {
      if (planId === 'primary' || plansRef.current.length <= 1) {
        return {
          ok: false,
          reason: 'No puedes eliminar tu plan de compra principal.',
        };
      }
      const nextList = plansRef.current.filter((p) => p.id !== planId);
      plansRef.current = nextList;
      setPlansState({ ownerUid: uid, data: nextList });
      setActivePlanId('primary');
      if (user && user.emailVerified && isPremium) {
        markPurchasePlanPendingDelete(user.uid, planId);
        void deletePurchasePlanInCloud(user, planId).catch((error) => {
          if (uidRef.current !== user.uid) return;
          if (isPermissionDeniedDiagnostic(error)) {
            setSyncStatus('rules_pending');
          } else {
            setSyncStatus('error');
          }
        });
      }
      return { ok: true };
    },
    [uid, user, isPremium]
  );

  const importFromFinanToolState = useCallback(
    (finanToolState: FinanToolPersistedState) => {
      const defaults = getDefaultClosingCostOverrides(
        finanToolState.purchaseCosts.community
      );
      updateActivePlan(
        {
          monthlyNetHouseholdIncome: Math.max(
            1,
            finanToolState.mortgage.monthlyNetIncome
          ),
          currentSavings: Math.max(0, finanToolState.mortgage.availableSavings),
          plannedMonthlySavings: Math.max(
            0,
            finanToolState.savings.monthlySavings
          ),
          community: finanToolState.purchaseCosts.community,
          targetPropertyPrice: Math.max(
            10000,
            finanToolState.mortgage.propertyPrice
          ),
          propertyType: finanToolState.purchaseCosts.propertyType,
          targetPurchaseDate: finanToolState.savings.targetDate,
          desiredFinancingPercent: finanToolState.mortgage.financingPercentage,
          annualInterestRate: finanToolState.mortgage.annualInterestRate,
          durationYears: finanToolState.mortgage.durationYears,
          annualSavingsYieldPercent: finanToolState.savings.annualInterestRate,
          itpRatePercent:
            finanToolState.purchaseCosts.itpRatePercent ??
            defaults.itpRatePercent,
          ivaRatePercent:
            finanToolState.purchaseCosts.ivaRatePercent ??
            defaults.ivaRatePercent,
          ajdRatePercent:
            finanToolState.purchaseCosts.ajdRatePercent ??
            defaults.ajdRatePercent,
          notaryFee: finanToolState.purchaseCosts.notaryFee,
          registryFee: finanToolState.purchaseCosts.registryFee,
          agencyFee: finanToolState.purchaseCosts.agencyFee,
          appraisalFee: finanToolState.purchaseCosts.appraisalFee,
          otherFees: finanToolState.purchaseCosts.otherFees,
        },
        { immediate: true }
      );
    },
    [updateActivePlan]
  );

  const addSavingsSnapshot = useCallback(
    async (
      monthLabel: string,
      amountEur: number,
      note: string
    ): Promise<{ ok: boolean; reason?: string }> => {
      if (!isPremium) {
        return {
          ok: false,
          reason:
            'El historial de evolución del ahorro forma parte de FinanTool Premium.',
        };
      }
      const entry: PurchasePlanSavingsSnapshot = {
        id: createId('sav'),
        monthLabel,
        amountEur: Math.max(0, amountEur),
        note: note.trim().slice(0, 120),
        recordedAt: new Date().toISOString(),
      };
      const targetPlanId = activePlan.id;
      const current = snapshotsRef.current[targetPlanId] ?? [];
      const nextSnaps = {
        ...snapshotsRef.current,
        [targetPlanId]: [...current, entry].sort((a, b) =>
          a.monthLabel.localeCompare(b.monthLabel)
        ),
      };
      snapshotsRef.current = nextSnaps;
      setSnapshotsState({ ownerUid: uid, data: nextSnaps });

      if (user && user.emailVerified) {
        addDirtySavingsSnapshot(user.uid, targetPlanId, entry);
        try {
          await addSavingsSnapshotInCloud(user, targetPlanId, entry);
          if (uidRef.current === user.uid) {
            setBlockedFields([]);
            setSyncStatus('synced');
            setLastSavedAt(new Date().toISOString());
          }
        } catch (error) {
          if (uidRef.current === user.uid) {
            if (isCloudSyncBlockedError(error)) {
              setBlockedFields(error.blockedFields);
              setSyncStatus('blocked');
              setSyncError(error.message);
            } else if (isPermissionDeniedDiagnostic(error)) {
              setSyncStatus('rules_pending');
            } else {
              setSyncStatus('error');
            }
          }
        }
      }
      return { ok: true };
    },
    [isPremium, activePlan.id, uid, user]
  );

  const removeSavingsSnapshot = useCallback(
    async (entryId: string) => {
      if (!isPremium) return;
      const targetPlanId = activePlan.id;
      const nextSnaps = {
        ...snapshotsRef.current,
        [targetPlanId]: (snapshotsRef.current[targetPlanId] ?? []).filter(
          (e) => e.id !== entryId
        ),
      };
      snapshotsRef.current = nextSnaps;
      setSnapshotsState({ ownerUid: uid, data: nextSnaps });
      if (user && user.emailVerified) {
        try {
          await deleteSavingsSnapshotInCloud(user, targetPlanId, entryId);
        } catch (error) {
          if (uidRef.current === user.uid && isPermissionDeniedDiagnostic(error)) {
            setSyncStatus('rules_pending');
          }
        }
      }
    },
    [isPremium, activePlan.id, uid, user]
  );

  return {
    plans: visiblePlans,
    activePlan,
    activePlanId: activePlan.id,
    activeSnapshots: snapshotsByPlanId[activePlan.id] ?? [],
    snapshotsByPlanId,
    syncStatus,
    syncError,
    blockedFields,
    lastSavedAt,
    setActivePlanId,
    updateActivePlan,
    savePlanNow,
    toggleTask,
    createPlanScenario,
    deletePlanScenario,
    importFromFinanToolState,
    addSavingsSnapshot,
    removeSavingsSnapshot,
    retryCloudSync,
  };
}
