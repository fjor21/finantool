import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  calculateDashboardSummary,
  createEmptyPersonalFinanceWorkspace,
  type DebtObligation,
  type ExpenseCategory,
  type FinanceTransaction,
  type FinancialGoal,
  type PersonalFinanceProfile,
  type PersonalFinanceWorkspace,
} from '../utils/personalFinanceEngine';
import {
  loadPersonalFinanceWorkspaceFromCloud,
  savePersonalFinanceWorkspaceToCloud,
} from '../lib/personalFinanceSync';

const STORAGE_PREFIX = 'finantool_personal_finance_v1_';

function storageKeyForUid(uid: string | null | undefined): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}`;
}

function readLocalWorkspace(uid: string | null | undefined): PersonalFinanceWorkspace {
  if (typeof window === 'undefined') {
    return createEmptyPersonalFinanceWorkspace();
  }
  try {
    const raw = window.localStorage.getItem(storageKeyForUid(uid));
    if (!raw) return createEmptyPersonalFinanceWorkspace();
    const parsed = JSON.parse(raw) as Partial<PersonalFinanceWorkspace>;
    const empty = createEmptyPersonalFinanceWorkspace();
    return {
      profile: { ...empty.profile, ...(parsed.profile ?? {}) },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : empty.updatedAt,
    };
  } catch {
    return createEmptyPersonalFinanceWorkspace();
  }
}

export function usePersonalFinanceStore() {
  const { user, emailVerified, entitlements } = useAuth();
  const uid = user?.uid ?? null;
  const canCloudSync =
    Boolean(uid) &&
    emailVerified &&
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';

  const [workspace, setWorkspace] = useState<PersonalFinanceWorkspace>(() =>
    readLocalWorkspace(uid)
  );
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>(
    'idle'
  );
  const saveTimerRef = useRef<number | null>(null);
  const hydratedUidRef = useRef<string | null>(null);

  // Load local + cloud workspace when user changes
  useEffect(() => {
    const local = readLocalWorkspace(uid);
    setWorkspace(local);

    if (!canCloudSync || !uid) {
      hydratedUidRef.current = uid;
      return;
    }

    let cancelled = false;
    setSyncState('syncing');
    void loadPersonalFinanceWorkspaceFromCloud(uid)
      .then((remote) => {
        if (cancelled) return;
        hydratedUidRef.current = uid;
        if (remote) {
          const remoteTs = Date.parse(remote.updatedAt) || 0;
          const localTs = Date.parse(local.updatedAt) || 0;
          const chosen = remoteTs >= localTs ? remote : local;
          setWorkspace(chosen);
          try {
            window.localStorage.setItem(storageKeyForUid(uid), JSON.stringify(chosen));
          } catch {
            // ignore storage errors
          }
        }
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

  const commitWorkspace = useCallback(
    (updater: (prev: PersonalFinanceWorkspace) => PersonalFinanceWorkspace) => {
      setWorkspace((prev) => {
        const next: PersonalFinanceWorkspace = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(storageKeyForUid(uid), JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
        }
        if (canCloudSync && uid && hydratedUidRef.current === uid) {
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
          }
          setSyncState('syncing');
          saveTimerRef.current = window.setTimeout(() => {
            void savePersonalFinanceWorkspaceToCloud(uid, next)
              .then(() => setSyncState('synced'))
              .catch(() => setSyncState('error'));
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

  const updateProfile = useCallback(
    (patch: Partial<PersonalFinanceProfile>) => {
      commitWorkspace((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },
    [commitWorkspace]
  );

  const setCategoryBudget = useCallback(
    (category: ExpenseCategory, amount: number) => {
      commitWorkspace((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          monthlyBudgets: {
            ...prev.profile.monthlyBudgets,
            [category]: Math.max(0, amount),
          },
        },
      }));
    },
    [commitWorkspace]
  );

  const addDebt = useCallback(
    (debt: Omit<DebtObligation, 'id'>) => {
      const id = `debt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      commitWorkspace((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          debts: [...prev.profile.debts, { ...debt, id }],
        },
      }));
    },
    [commitWorkspace]
  );

  const removeDebt = useCallback(
    (id: string) => {
      commitWorkspace((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          debts: prev.profile.debts.filter((d) => d.id !== id),
        },
      }));
    },
    [commitWorkspace]
  );

  const addTransaction = useCallback(
    (tx: Omit<FinanceTransaction, 'id'>) => {
      const id = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      commitWorkspace((prev) => ({
        ...prev,
        transactions: [{ ...tx, id }, ...prev.transactions].slice(0, 500),
      }));
    },
    [commitWorkspace]
  );

  const importTransactions = useCallback(
    (items: FinanceTransaction[]) => {
      commitWorkspace((prev) => ({
        ...prev,
        transactions: [...items, ...prev.transactions].slice(0, 500),
      }));
    },
    [commitWorkspace]
  );

  const removeTransaction = useCallback(
    (id: string) => {
      commitWorkspace((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
    },
    [commitWorkspace]
  );

  const addGoal = useCallback(
    (goal: Omit<FinancialGoal, 'id'>) => {
      const id = `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      commitWorkspace((prev) => ({
        ...prev,
        goals: [...prev.goals, { ...goal, id }].slice(0, 30),
      }));
    },
    [commitWorkspace]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<FinancialGoal>) => {
      commitWorkspace((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
    },
    [commitWorkspace]
  );

  const removeGoal = useCallback(
    (id: string) => {
      commitWorkspace((prev) => ({
        ...prev,
        goals: prev.goals.filter((g) => g.id !== id),
      }));
    },
    [commitWorkspace]
  );

  const recordMonthlySnapshot = useCallback(
    (monthKey?: string) => {
      const targetMonth = monthKey || new Date().toISOString().slice(0, 7);
      commitWorkspace((prev) => {
        const summary = calculateDashboardSummary(
          prev.profile,
          prev.transactions,
          targetMonth
        );
        const entry = {
          month: targetMonth,
          netWorth: summary.netWorth,
          liquidCash: summary.liquidCash,
          investments: summary.investments,
          totalDebt: summary.totalDebt,
          savingsRatePercent: summary.savingsRatePercent,
        };
        const filtered = prev.snapshots.filter((s) => s.month !== targetMonth);
        return {
          ...prev,
          snapshots: [...filtered, entry].sort((a, b) =>
            a.month.localeCompare(b.month)
          ),
        };
      });
    },
    [commitWorkspace]
  );

  return {
    workspace,
    syncState,
    canCloudSync,
    updateProfile,
    setCategoryBudget,
    addDebt,
    removeDebt,
    addTransaction,
    importTransactions,
    removeTransaction,
    addGoal,
    updateGoal,
    removeGoal,
    recordMonthlySnapshot,
  };
}
