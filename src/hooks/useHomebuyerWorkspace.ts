import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  createInitialHomebuyerWorkspace,
  type BankMortgageOffer,
  type HomebuyerFinancialProfile,
  type HomebuyerPropertyInput,
  type HomebuyerWorkspaceState,
} from '../utils/homebuyerKitEngine';
import {
  loadHomebuyerWorkspaceFromCloud,
  saveHomebuyerWorkspaceToCloud,
} from '../lib/homebuyerKitSync';
import {
  type CloudSyncBlockedField,
  isCloudSyncBlockedError,
  validateHomebuyerWorkspaceForCloudSync,
} from '../lib/cloudSyncLimits';

const STORAGE_PREFIX = 'finantool_homebuyer_workspace_v2_';

function keyForUid(uid: string | null | undefined): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}`;
}

function readLocal(uid: string | null | undefined): HomebuyerWorkspaceState {
  if (typeof window === 'undefined') return createInitialHomebuyerWorkspace();
  try {
    const raw = window.localStorage.getItem(keyForUid(uid));
    if (!raw) return createInitialHomebuyerWorkspace();
    const parsed = JSON.parse(raw) as Partial<HomebuyerWorkspaceState>;
    const def = createInitialHomebuyerWorkspace();
    return {
      ...def,
      ...parsed,
      buyer: { ...def.buyer, ...(parsed.buyer ?? {}) },
      activeProperty: { ...def.activeProperty, ...(parsed.activeProperty ?? {}) },
      savedProperties: Array.isArray(parsed.savedProperties)
        ? parsed.savedProperties
        : [],
      bankOffers:
        Array.isArray(parsed.bankOffers) && parsed.bankOffers.length > 0
          ? parsed.bankOffers
          : def.bankOffers,
      completedTaskIds: Array.isArray(parsed.completedTaskIds)
        ? parsed.completedTaskIds
        : [],
      stageNotes:
        parsed.stageNotes && typeof parsed.stageNotes === 'object'
          ? parsed.stageNotes
          : {},
    };
  } catch {
    return createInitialHomebuyerWorkspace();
  }
}

export function useHomebuyerWorkspace() {
  const { user, emailVerified, entitlements } = useAuth();
  const uid = user?.uid ?? null;
  const canCloudSync =
    Boolean(uid) &&
    emailVerified &&
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const [workspace, setWorkspace] = useState<HomebuyerWorkspaceState>(() =>
    readLocal(uid)
  );
  const [syncState, setSyncState] = useState<
    'idle' | 'syncing' | 'synced' | 'blocked' | 'error'
  >('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [blockedFields, setBlockedFields] = useState<CloudSyncBlockedField[]>([]);
  const saveTimerRef = useRef<number | null>(null);
  const hydratedUidRef = useRef<string | null>(null);

  useEffect(() => {
    const local = readLocal(uid);
    setWorkspace(local);

    if (!canCloudSync || !uid) {
      hydratedUidRef.current = uid;
      setSyncError(null);
      setBlockedFields([]);
      return;
    }

    let cancelled = false;
    setSyncState('syncing');
    setSyncError(null);
    void loadHomebuyerWorkspaceFromCloud(uid)
      .then((remote) => {
        if (cancelled) return;
        hydratedUidRef.current = uid;
        const localValidation = validateHomebuyerWorkspaceForCloudSync(local);
        if (!localValidation.ok) {
          // Proteger los valores locales íntegros si exceden los límites actuales de la nube
          setWorkspace(local);
          setBlockedFields(localValidation.blockedFields);
          setSyncState('blocked');
          setSyncError(localValidation.blockedFields[0]?.reason ?? null);
          return;
        }
        if (remote) {
          const remoteTs = Date.parse(remote.updatedAt) || 0;
          const localTs = Date.parse(local.updatedAt) || 0;
          const chosen = remoteTs >= localTs ? remote : local;
          setWorkspace(chosen);
          try {
            window.localStorage.setItem(keyForUid(uid), JSON.stringify(chosen));
          } catch {
            // ignore
          }
        }
        setBlockedFields([]);
        setSyncState('synced');
      })
      .catch(() => {
        if (!cancelled) {
          hydratedUidRef.current = uid;
          setSyncState('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [uid, canCloudSync]);

  const commit = useCallback(
    (updater: (prev: HomebuyerWorkspaceState) => HomebuyerWorkspaceState) => {
      setWorkspace((prev) => {
        const next: HomebuyerWorkspaceState = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(keyForUid(uid), JSON.stringify(next));
          } catch {
            // ignore
          }
        }
        if (canCloudSync && uid && hydratedUidRef.current === uid) {
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
          }
          setSyncState('syncing');
          saveTimerRef.current = window.setTimeout(() => {
            void saveHomebuyerWorkspaceToCloud(uid, next)
              .then(() => {
                setBlockedFields([]);
                setSyncError(null);
                setSyncState('synced');
              })
              .catch((error) => {
                if (isCloudSyncBlockedError(error)) {
                  setBlockedFields(error.blockedFields);
                  setSyncError(error.message);
                  setSyncState('blocked');
                  return;
                }
                setSyncError('No se pudo sincronizar con la nube; tus cambios siguen guardados en local.');
                setSyncState('error');
              });
          }, 700);
        }
        return next;
      });
    },
    [uid, canCloudSync]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const updateBuyer = useCallback(
    (patch: Partial<HomebuyerFinancialProfile>) => {
      commit((prev) => ({ ...prev, buyer: { ...prev.buyer, ...patch } }));
    },
    [commit]
  );

  const updateActiveProperty = useCallback(
    (patch: Partial<HomebuyerPropertyInput>) => {
      commit((prev) => ({
        ...prev,
        activeProperty: { ...prev.activeProperty, ...patch },
      }));
    },
    [commit]
  );

  const saveCurrentPropertyToComparator = useCallback(() => {
    commit((prev) => {
      const id = `prop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const clone: HomebuyerPropertyInput = {
        ...prev.activeProperty,
        id,
        name:
          prev.activeProperty.name.trim() ||
          `Vivienda ${prev.savedProperties.length + 1}`,
      };
      return {
        ...prev,
        savedProperties: [clone, ...prev.savedProperties].slice(0, 12),
      };
    });
  }, [commit]);

  const removeSavedProperty = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        savedProperties: prev.savedProperties.filter((p) => p.id !== id),
      }));
    },
    [commit]
  );

  const loadPropertyIntoAnalyzer = useCallback(
    (prop: HomebuyerPropertyInput) => {
      commit((prev) => ({
        ...prev,
        activeProperty: { ...prop, id: 'prop_active' },
      }));
    },
    [commit]
  );

  const addBankOffer = useCallback(
    (offer: Omit<BankMortgageOffer, 'id'>) => {
      const id = `offer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      commit((prev) => ({
        ...prev,
        bankOffers: [...prev.bankOffers, { ...offer, id }].slice(0, 8),
      }));
    },
    [commit]
  );

  const removeBankOffer = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        bankOffers: prev.bankOffers.filter((o) => o.id !== id),
      }));
    },
    [commit]
  );

  const toggleStageTask = useCallback(
    (taskId: string) => {
      commit((prev) => {
        const exists = prev.completedTaskIds.includes(taskId);
        return {
          ...prev,
          completedTaskIds: exists
            ? prev.completedTaskIds.filter((id) => id !== taskId)
            : [...prev.completedTaskIds, taskId],
        };
      });
    },
    [commit]
  );

  const updateStageNote = useCallback(
    (stageId: string, note: string) => {
      commit((prev) => ({
        ...prev,
        stageNotes: { ...prev.stageNotes, [stageId]: note.slice(0, 600) },
      }));
    },
    [commit]
  );

  const updateEarlyRepayment = useCallback(
    (amount: number, atYear: number) => {
      commit((prev) => ({
        ...prev,
        earlyRepaymentAmount: Math.max(0, amount),
        earlyRepaymentAtYear: Math.max(1, atYear),
      }));
    },
    [commit]
  );

  return {
    workspace,
    syncState,
    syncError,
    blockedFields,
    canCloudSync,
    updateBuyer,
    updateActiveProperty,
    saveCurrentPropertyToComparator,
    removeSavedProperty,
    loadPropertyIntoAnalyzer,
    addBankOffer,
    removeBankOffer,
    toggleStageTask,
    updateStageNote,
    updateEarlyRepayment,
  };
}
