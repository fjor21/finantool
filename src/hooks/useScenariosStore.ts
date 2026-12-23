import { useCallback, useEffect, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  MAX_COMPARED_PROPERTIES,
  PropertyScenarioInput,
  SavedScenarioRecord,
} from '../utils/scenarios';
import { MortgageInputs } from '../utils/finance';
import {
  deleteScenarioInCloud,
  syncAndLoadScenariosWithMeta,
  upsertScenarioInCloud,
} from '../lib/firestoreSync';
import {
  type CloudSyncBlockedField,
  isCloudSyncBlockedError,
} from '../lib/cloudSyncLimits';

const SCENARIOS_STORAGE_KEY = 'finantool_scenarios_v1';

export type CloudSyncStatus =
  | 'local'
  | 'unverified'
  | 'syncing'
  | 'synced'
  | 'blocked'
  | 'error';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `scn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getDefaultScenarios(): SavedScenarioRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'default-piso-a',
      input: {
        name: 'Vivienda A · Piso 2 dorm. (referencia)',
        propertyPrice: 230000,
        downPaymentAvailable: 46000,
        expenseRatePercent: 10,
        annualInterestRate: 3.1,
        durationYears: 30,
      },
      inComparator: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'default-piso-b',
      input: {
        name: 'Vivienda B · Piso reformado (más precio)',
        propertyPrice: 265000,
        downPaymentAvailable: 53000,
        expenseRatePercent: 10,
        annualInterestRate: 3.1,
        durationYears: 30,
      },
      inComparator: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'default-piso-c',
      input: {
        name: 'Vivienda C · Plazo 25 años (menos intereses)',
        propertyPrice: 230000,
        downPaymentAvailable: 46000,
        expenseRatePercent: 10,
        annualInterestRate: 2.95,
        durationYears: 25,
      },
      inComparator: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function loadScenarios(): SavedScenarioRecord[] {
  const defaults = getDefaultScenarios();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SCENARIOS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaults;
    return parsed.filter(
      (item): item is SavedScenarioRecord =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        Boolean(item.input) &&
        typeof item.input.name === 'string' &&
        typeof item.input.propertyPrice === 'number' &&
        typeof item.input.downPaymentAvailable === 'number'
    );
  } catch {
    return defaults;
  }
}

export function useScenariosStore(
  user: User | null = null,
  authReady = true,
  canSyncCloud = false
) {
  const [scenarios, setScenarios] =
    useState<SavedScenarioRecord[]>(loadScenarios);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [blockedFields, setBlockedFields] = useState<CloudSyncBlockedField[]>([]);

  const scenariosRef = useRef<SavedScenarioRecord[]>(scenarios);
  scenariosRef.current = scenarios;

  const lastSyncedSessionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SCENARIOS_STORAGE_KEY,
        JSON.stringify(scenarios)
      );
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [scenarios]);

  // Cloud merge on authenticated, verified & Premium-entitled session start
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      lastSyncedSessionKeyRef.current = null;
      setSyncStatus('local');
      setSyncError(null);
      setBlockedFields([]);
      return;
    }

    if (!user.emailVerified) {
      lastSyncedSessionKeyRef.current = null;
      setSyncStatus('unverified');
      setSyncError(null);
      setBlockedFields([]);
      return;
    }

    if (!canSyncCloud) {
      lastSyncedSessionKeyRef.current = null;
      setSyncStatus('local');
      setSyncError(null);
      setBlockedFields([]);
      return;
    }

    const sessionKey = `${user.uid}:verified:premium`;
    if (lastSyncedSessionKeyRef.current === sessionKey) {
      return;
    }

    let cancelled = false;
    lastSyncedSessionKeyRef.current = sessionKey;
    setSyncStatus('syncing');
    setSyncError(null);
    setBlockedFields([]);

    syncAndLoadScenariosWithMeta(user, scenariosRef.current)
      .then(({ scenarios: merged, blockedItems }) => {
        if (cancelled) return;
        setScenarios(merged);
        if (blockedItems.length > 0) {
          const allFields = blockedItems.flatMap((b) => b.blockedFields);
          const names = blockedItems.map((b) => `«${b.name}»`).join(', ');
          setBlockedFields(allFields);
          setSyncStatus('blocked');
          setSyncError(
            `${names} se ${blockedItems.length === 1 ? 'mantiene íntegro' : 'mantienen íntegros'} en local porque supera los límites actuales de la nube.`
          );
        } else {
          setBlockedFields([]);
          setSyncStatus('synced');
        }
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn('Error al sincronizar escenarios con Firestore:', error);
        setSyncStatus('error');
        setSyncError(
          'No se pudieron sincronizar tus escenarios con la nube. Se mantienen guardados localmente.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [user, user?.uid, user?.emailVerified, authReady, canSyncCloud]);

  const runCloudMutation = useCallback(
    async (action: () => Promise<void>) => {
      if (!user || !user.emailVerified || !canSyncCloud) return;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await action();
        setBlockedFields([]);
        setSyncStatus('synced');
      } catch (error) {
        if (isCloudSyncBlockedError(error)) {
          setBlockedFields(error.blockedFields);
          setSyncStatus('blocked');
          setSyncError(error.message);
          return;
        }
        console.warn('Error guardando cambio en Firestore:', error);
        setSyncStatus('error');
        setSyncError(
          'No se pudo guardar el último cambio en la nube; permanece guardado en este navegador.'
        );
      }
    },
    [user, canSyncCloud]
  );

  const comparedScenarios = scenarios
    .filter((s) => s.inComparator)
    .slice(0, MAX_COMPARED_PROPERTIES);

  const addScenario = (
    input: PropertyScenarioInput,
    addToComparator = true
  ): { ok: boolean; reason?: string; created?: SavedScenarioRecord } => {
    const currentComparedCount = scenarios.filter((s) => s.inComparator).length;
    const shouldCompare =
      addToComparator && currentComparedCount < MAX_COMPARED_PROPERTIES;

    const now = new Date().toISOString();
    const created: SavedScenarioRecord = {
      id: createId(),
      input,
      inComparator: shouldCompare,
      createdAt: now,
      updatedAt: now,
    };

    setScenarios((prev) => [created, ...prev]);

    void runCloudMutation(() => upsertScenarioInCloud(user!, created, true));

    if (addToComparator && !shouldCompare) {
      return {
        ok: true,
        created,
        reason: `Guardado en el historial. El comparador ya tiene el máximo de ${MAX_COMPARED_PROPERTIES} viviendas activas.`,
      };
    }

    return { ok: true, created };
  };

  const importFromMortgageInputs = (
    mortgage: MortgageInputs,
    customName?: string
  ) => {
    const downPayment = Math.max(
      0,
      Math.round(
        (mortgage.propertyPrice * (100 - mortgage.financingPercentage)) / 100
      )
    );
    return addScenario({
      name:
        customName?.trim() ||
        `Simulación actual (${Math.round(mortgage.propertyPrice / 1000)}k €)`,
      propertyPrice: mortgage.propertyPrice,
      downPaymentAvailable: downPayment,
      expenseRatePercent: mortgage.estimatedExpenseRate,
      annualInterestRate: mortgage.annualInterestRate,
      durationYears: mortgage.durationYears,
    });
  };

  const updateScenario = (
    id: string,
    patch: Partial<PropertyScenarioInput>
  ) => {
    const now = new Date().toISOString();
    const existing = scenariosRef.current.find((item) => item.id === id);
    const updatedRecord = existing
      ? {
          ...existing,
          input: { ...existing.input, ...patch },
          updatedAt: now,
        }
      : null;

    setScenarios((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              input: { ...item.input, ...patch },
              updatedAt: now,
            }
          : item
      )
    );

    if (updatedRecord) {
      void runCloudMutation(() =>
        upsertScenarioInCloud(user!, updatedRecord, false)
      );
    }
  };

  const toggleComparator = (
    id: string
  ): { ok: boolean; reason?: string } => {
    const target = scenarios.find((s) => s.id === id);
    if (!target) return { ok: false };

    if (!target.inComparator) {
      const activeCount = scenarios.filter((s) => s.inComparator).length;
      if (activeCount >= MAX_COMPARED_PROPERTIES) {
        return {
          ok: false,
          reason: `Solo puedes comparar hasta ${MAX_COMPARED_PROPERTIES} viviendas simultáneamente. Quita una antes de añadir otra.`,
        };
      }
    }

    const now = new Date().toISOString();
    const updated: SavedScenarioRecord = {
      ...target,
      inComparator: !target.inComparator,
      updatedAt: now,
    };

    setScenarios((prev) =>
      prev.map((item) => (item.id === id ? updated : item))
    );

    void runCloudMutation(() => upsertScenarioInCloud(user!, updated, false));

    return { ok: true };
  };

  const deleteScenario = (id: string) => {
    setScenarios((prev) => prev.filter((item) => item.id !== id));
    void runCloudMutation(() => deleteScenarioInCloud(user!, id));
  };

  const resetScenarios = () => {
    const defaults = getDefaultScenarios();
    setScenarios(defaults);
    if (user && user.emailVerified && canSyncCloud) {
      void runCloudMutation(async () => {
        for (const item of defaults) {
          await upsertScenarioInCloud(user, item, false);
        }
      });
    }
  };

  return {
    scenarios,
    comparedScenarios,
    syncStatus,
    syncError,
    blockedFields,
    addScenario,
    importFromMortgageInputs,
    updateScenario,
    toggleComparator,
    deleteScenario,
    resetScenarios,
  };
}
