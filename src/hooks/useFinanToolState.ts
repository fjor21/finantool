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
  hasUserEditedData?: boolean;
  lastUpdatedAt?: string | null;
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
    hasUserEditedData: false,
    lastUpdatedAt: null,
  };
}

function differsFromDefaultValues(
  defaults: FinanToolPersistedState,
  candidate: {
    mortgage: MortgageInputs;
    purchaseCosts: PurchaseCostsInputs;
    savings: SavingsInputs;
  }
): boolean {
  const mortgageChanged =
    candidate.mortgage.monthlyNetIncome !== defaults.mortgage.monthlyNetIncome ||
    candidate.mortgage.existingMonthlyDebt !== defaults.mortgage.existingMonthlyDebt ||
    candidate.mortgage.availableSavings !== defaults.mortgage.availableSavings ||
    candidate.mortgage.propertyPrice !== defaults.mortgage.propertyPrice ||
    candidate.mortgage.annualInterestRate !== defaults.mortgage.annualInterestRate ||
    candidate.mortgage.durationYears !== defaults.mortgage.durationYears ||
    candidate.mortgage.financingPercentage !== defaults.mortgage.financingPercentage;

  const costsChanged =
    candidate.purchaseCosts.propertyPrice !== defaults.purchaseCosts.propertyPrice ||
    candidate.purchaseCosts.community !== defaults.purchaseCosts.community ||
    candidate.purchaseCosts.propertyType !== defaults.purchaseCosts.propertyType ||
    candidate.purchaseCosts.itpRatePercent !== defaults.purchaseCosts.itpRatePercent;

  const savingsChanged =
    candidate.savings.currentSavings !== defaults.savings.currentSavings ||
    candidate.savings.monthlySavings !== defaults.savings.monthlySavings ||
    candidate.savings.targetAmount !== defaults.savings.targetAmount;

  return mortgageChanged || costsChanged || savingsChanged;
}

function loadSavedState(): FinanToolPersistedState {
  const defaults = getDefaultState();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FinanToolPersistedState>;
    const mortgage = { ...defaults.mortgage, ...(parsed.mortgage ?? {}) };
    const purchaseCosts = { ...defaults.purchaseCosts, ...(parsed.purchaseCosts ?? {}) };
    const savings = { ...defaults.savings, ...(parsed.savings ?? {}) };
    const hasUserEditedData =
      typeof parsed.hasUserEditedData === 'boolean'
        ? parsed.hasUserEditedData
        : differsFromDefaultValues(defaults, { mortgage, purchaseCosts, savings });

    return {
      mortgage,
      purchaseCosts,
      savings,
      onboardingDismissed: Boolean(parsed.onboardingDismissed),
      onboardingCompleted: Boolean(parsed.onboardingCompleted),
      hasUserEditedData,
      lastUpdatedAt:
        typeof parsed.lastUpdatedAt === 'string' ? parsed.lastUpdatedAt : null,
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
      hasUserEditedData: true,
      lastUpdatedAt: new Date().toISOString(),
    }));
  };

  const updatePurchaseCosts = (patch: Partial<PurchaseCostsInputs>) => {
    setState((prev) => ({
      ...prev,
      purchaseCosts: { ...prev.purchaseCosts, ...patch },
      hasUserEditedData: true,
      lastUpdatedAt: new Date().toISOString(),
    }));
  };

  const updateSavings = (patch: Partial<SavingsInputs>) => {
    setState((prev) => ({
      ...prev,
      savings: { ...prev.savings, ...patch },
      hasUserEditedData: true,
      lastUpdatedAt: new Date().toISOString(),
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
