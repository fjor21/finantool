import { useEffect, useState } from 'react';
import {
  MortgageInputs,
  PurchaseCostsInputs,
  SavingsInputs,
  getDefaultTargetDate,
} from '../utils/finance';

export interface FinanToolPersistedState {
  mortgage: MortgageInputs;
  purchaseCosts: PurchaseCostsInputs;
  savings: SavingsInputs;
  onboardingDismissed: boolean;
  onboardingCompleted: boolean;
}

const STORAGE_KEY = 'finantool_state_v1';

export function getDefaultState(): FinanToolPersistedState {
  return {
    mortgage: {
      monthlyNetIncome: 2900,
      existingMonthlyDebt: 200,
      availableSavings: 68000,
      propertyPrice: 230000,
      annualInterestRate: 3.1,
      durationYears: 30,
      financingPercentage: 80,
      maxDtiRatio: 35,
      estimatedExpenseRate: 10,
    },
    purchaseCosts: {
      propertyPrice: 230000,
      community: 'Madrid (Comunidad de)',
      propertyType: 'second-hand',
      itpRatePercent: 6.0,
      ivaRatePercent: 10.0,
      ajdRatePercent: 0.75,
      notaryFee: 950,
      registryFee: 600,
      appraisalFee: 400,
      agencyFee: 450,
      otherFees: 150,
    },
    savings: {
      currentSavings: 22000,
      monthlySavings: 950,
      annualInterestRate: 2.5,
      targetAmount: 69000,
      targetDate: getDefaultTargetDate(36),
    },
    onboardingDismissed: false,
    onboardingCompleted: false,
  };
}

function loadSavedState(): FinanToolPersistedState {
  const defaults = getDefaultState();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FinanToolPersistedState>;
    return {
      mortgage: { ...defaults.mortgage, ...(parsed.mortgage ?? {}) },
      purchaseCosts: { ...defaults.purchaseCosts, ...(parsed.purchaseCosts ?? {}) },
      savings: { ...defaults.savings, ...(parsed.savings ?? {}) },
      onboardingDismissed: Boolean(parsed.onboardingDismissed),
      onboardingCompleted: Boolean(parsed.onboardingCompleted),
    };
  } catch {
    return defaults;
  }
}

export function useFinanToolState() {
  const [state, setState] = useState<FinanToolPersistedState>(loadSavedState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [state]);

  const updateMortgage = (patch: Partial<MortgageInputs>) => {
    setState((prev) => ({
      ...prev,
      mortgage: { ...prev.mortgage, ...patch },
    }));
  };

  const updatePurchaseCosts = (patch: Partial<PurchaseCostsInputs>) => {
    setState((prev) => ({
      ...prev,
      purchaseCosts: { ...prev.purchaseCosts, ...patch },
    }));
  };

  const updateSavings = (patch: Partial<SavingsInputs>) => {
    setState((prev) => ({
      ...prev,
      savings: { ...prev.savings, ...patch },
    }));
  };

  const setOnboardingState = (patch: {
    onboardingDismissed?: boolean;
    onboardingCompleted?: boolean;
  }) => {
    setState((prev) => ({
      ...prev,
      ...patch,
    }));
  };

  const resetSection = (section: 'mortgage' | 'purchaseCosts' | 'savings') => {
    const defaults = getDefaultState();
    setState((prev) => ({
      ...prev,
      [section]: defaults[section],
    }));
  };

  return {
    state,
    updateMortgage,
    updatePurchaseCosts,
    updateSavings,
    setOnboardingState,
    resetSection,
  };
}
