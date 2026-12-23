export type AppRoute =
  | 'inicio'
  | 'finanzas'
  | 'plan'
  | 'resumen'
  | 'analisis'
  | 'asistente'
  | 'informes'
  | 'hipoteca'
  | 'gastos'
  | 'ahorro'
  | 'comparador'
  | 'kit'
  | 'precios'
  | 'guias'
  | 'privacidad'
  | 'terminos'
  | 'aviso-legal';

export type PropertyType = 'second-hand' | 'new';

export const AUTONOMOUS_COMMUNITIES = [
  'Andalucía',
  'Aragón',
  'Asturias (Principado de)',
  'Balears (Illes)',
  'Canarias',
  'Cantabria',
  'Castilla-La Mancha',
  'Castilla y León',
  'Cataluña',
  'Ceuta',
  'Comunitat Valenciana',
  'Extremadura',
  'Galicia',
  'Madrid (Comunidad de)',
  'Melilla',
  'Murcia (Región de)',
  'Navarra (Comunidad Foral de)',
  'País Vasco',
  'Rioja (La)',
] as const;

export type AutonomousCommunity = (typeof AUTONOMOUS_COMMUNITIES)[number];

export interface MortgageInputs {
  monthlyNetIncome: number;
  existingMonthlyDebt: number;
  availableSavings: number;
  propertyPrice: number;
  annualInterestRate: number;
  durationYears: number;
  financingPercentage: number;
  // Supuestos configurables
  maxDtiRatio: number;
  estimatedExpenseRate: number;
}

export interface AmortizationYearPoint {
  year: number;
  principalPaid: number;
  interestPaid: number;
  remainingBalance: number;
}

export interface MortgageCalculationResult {
  isValid: boolean;
  validationErrors: string[];
  loanAmount: number;
  monthlyPayment: number;
  maxAffordableMonthlyPayment: number;
  maxAffordableMortgage: number;
  maxAffordablePropertyByIncome: number;
  maxAffordablePropertyBySavings: number | null;
  maxAffordablePropertyOverall: number;
  requiredDownPayment: number;
  estimatedPurchaseExpenses: number;
  totalCashNeeded: number;
  remainingSavings: number;
  actualDtiRatio: number | null;
  totalInterestPaid: number;
  totalLoanCost: number;
  isWithinIncomeLimit: boolean;
  isWithinSavingsLimit: boolean;
  yearlySchedule: AmortizationYearPoint[];
}

export interface PurchaseCostsInputs {
  propertyPrice: number;
  community: AutonomousCommunity;
  propertyType: PropertyType;
  // Supuestos fiscales configurables
  itpRatePercent: number;
  ivaRatePercent: number;
  ajdRatePercent: number;
  // Supuestos de gastos asociados configurables
  notaryFee: number;
  registryFee: number;
  appraisalFee: number;
  agencyFee: number;
  otherFees: number;
}

export interface PurchaseCostsResult {
  isValid: boolean;
  validationErrors: string[];
  primaryTaxLabel: string;
  primaryTaxAmount: number;
  secondaryTaxLabel: string | null;
  secondaryTaxAmount: number;
  totalTaxes: number;
  totalAdminFees: number;
  totalPurchaseCosts: number;
  effectiveCostPercentage: number;
  totalOperationBudget: number;
}

export interface SavingsInputs {
  currentSavings: number;
  monthlySavings: number;
  annualInterestRate: number;
  targetAmount: number;
  targetDate: string; // YYYY-MM
}

export interface SavingsSeriesPoint {
  month: number;
  label: string;
  totalBalance: number;
  totalContributed: number;
  interestEarned: number;
}

export interface SavingsCalculationResult {
  isValid: boolean;
  validationErrors: string[];
  targetAlreadyReached: boolean;
  isReachable: boolean;
  monthsToTarget: number | null;
  estimatedCompletionLabel: string;
  projectedInterestAtTarget: number;
  projectedContributionsAtTarget: number;
  monthsUntilSelectedDate: number;
  requiredMonthlySavingsForDate: number;
  monthlyDeltaForDate: number;
  projectedBalanceAtSelectedDate: number;
  series: SavingsSeriesPoint[];
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export const NUMERIC_LIMITS = {
  propertyPriceMax: 100_000_000,
  savingsMax: 250_000_000,
  incomeMax: 5_000_000,
  debtMax: 2_000_000,
  feeMax: 1_000_000,
  unexpectedCostMax: 25_000_000,
} as const;

export function formatEUR(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    useGrouping: 'always' as unknown as boolean,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatCompactEUR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const decimals = m >= 10 || Number.isInteger(Number(m.toFixed(1))) ? 1 : 2;
    return `${sign}${new Intl.NumberFormat('es-ES', {
      useGrouping: 'always' as unknown as boolean,
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals,
    }).format(m)} M€`;
  }
  if (abs >= 10_000) {
    const k = abs / 1_000;
    return `${sign}${new Intl.NumberFormat('es-ES', {
      useGrouping: 'always' as unknown as boolean,
      minimumFractionDigits: 0,
      maximumFractionDigits: k >= 100 ? 0 : 1,
    }).format(k)} k€`;
  }
  return formatEUR(safe, 0);
}

export function estimateNetMonthlyFromGross(
  monthlyGrossIncome: number,
  effectiveIrpfPercent: number
): number {
  const safeGross = Math.max(0, Number.isFinite(monthlyGrossIncome) ? monthlyGrossIncome : 0);
  const safeIrpf = clampNumber(
    Number.isFinite(effectiveIrpfPercent) ? effectiveIrpfPercent : 22,
    0,
    60
  );
  return Math.max(0, safeGross * (1 - safeIrpf / 100));
}

export function formatNumberES(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-ES', {
    useGrouping: 'always' as unknown as boolean,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatPercentES(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)} %`;
}

export function formatMonthsDuration(totalMonths: number): string {
  if (!Number.isFinite(totalMonths) || totalMonths <= 0) return '0 meses';
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) {
    return `${months} ${months === 1 ? 'mes' : 'meses'}`;
  }
  if (months === 0) {
    return `${years} ${years === 1 ? 'año' : 'años'}`;
  }
  return `${years} ${years === 1 ? 'año' : 'años'} y ${months} ${months === 1 ? 'mes' : 'meses'}`;
}

export function getDefaultTargetDate(monthsAhead = 36): string {
  const now = new Date();
  const future = new Date(now.getFullYear(), now.getMonth() + monthsAhead, 1);
  const y = future.getFullYear();
  const m = String(future.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function monthsBetweenNowAndYearMonth(yearMonth: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return 0;
  const targetYear = Number(match[1]);
  const targetMonth = Number(match[2]) - 1;
  const now = new Date();
  const currentIndex = now.getFullYear() * 12 + now.getMonth();
  const targetIndex = targetYear * 12 + targetMonth;
  return Math.max(0, targetIndex - currentIndex);
}

export function formatMonthOffsetDate(monthsFromNow: number): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() + monthsFromNow, 1);
  return new Intl.DateTimeFormat('es-ES', {
    month: 'long',
    year: 'numeric',
  }).format(target);
}

/**
 * Calcula la cuota mensual francesa y la capacidad de endeudamiento hipotecario.
 */
export function calculateMortgageAffordability(
  inputs: MortgageInputs
): MortgageCalculationResult {
  const validationErrors: string[] = [];

  if (!Number.isFinite(inputs.monthlyNetIncome) || inputs.monthlyNetIncome <= 0) {
    validationErrors.push('Los ingresos netos mensuales deben ser mayores que 0 €.');
  }
  if (!Number.isFinite(inputs.existingMonthlyDebt) || inputs.existingMonthlyDebt < 0) {
    validationErrors.push('Las deudas mensuales no pueden ser negativas.');
  }
  if (!Number.isFinite(inputs.availableSavings) || inputs.availableSavings < 0) {
    validationErrors.push('El ahorro disponible no puede ser negativo.');
  }
  if (!Number.isFinite(inputs.propertyPrice) || inputs.propertyPrice <= 0) {
    validationErrors.push('El precio de la vivienda debe ser mayor que 0 €.');
  }
  if (!Number.isFinite(inputs.annualInterestRate) || inputs.annualInterestRate < 0 || inputs.annualInterestRate > 25) {
    validationErrors.push('El tipo de interés anual debe situarse entre 0 % y 25 %.');
  }
  if (!Number.isFinite(inputs.durationYears) || inputs.durationYears < 1 || inputs.durationYears > 40) {
    validationErrors.push('El plazo de la hipoteca debe estar entre 1 y 40 años.');
  }
  if (!Number.isFinite(inputs.financingPercentage) || inputs.financingPercentage <= 0 || inputs.financingPercentage > 100) {
    validationErrors.push('El porcentaje de financiación debe estar entre 1 % y 100 %.');
  }
  if (!Number.isFinite(inputs.maxDtiRatio) || inputs.maxDtiRatio <= 0 || inputs.maxDtiRatio > 60) {
    validationErrors.push('El ratio máximo de endeudamiento debe situarse entre 1 % y 60 %.');
  }
  if (!Number.isFinite(inputs.estimatedExpenseRate) || inputs.estimatedExpenseRate < 0 || inputs.estimatedExpenseRate > 30) {
    validationErrors.push('El porcentaje estimado de gastos debe situarse entre 0 % y 30 %.');
  }

  const income = Math.max(0, inputs.monthlyNetIncome || 0);
  const debt = Math.max(0, inputs.existingMonthlyDebt || 0);
  const savings = Math.max(0, inputs.availableSavings || 0);
  const price = Math.max(0, inputs.propertyPrice || 0);
  const annualRate = clampNumber(inputs.annualInterestRate || 0, 0, 25);
  const years = clampNumber(Math.round(inputs.durationYears || 1), 1, 40);
  const finPct = clampNumber(inputs.financingPercentage || 0, 1, 100);
  const maxDti = clampNumber(inputs.maxDtiRatio || 35, 1, 60);
  const expenseRate = clampNumber(inputs.estimatedExpenseRate || 0, 0, 30);

  const finFraction = finPct / 100;
  const expenseFraction = expenseRate / 100;
  const loanAmount = (price * finPct) / 100;
  const n = years * 12;
  const r = annualRate / 100 / 12;

  let monthlyPayment = 0;
  if (loanAmount > 0 && n > 0) {
    if (r === 0) {
      monthlyPayment = loanAmount / n;
    } else {
      const factor = Math.pow(1 + r, n);
      monthlyPayment = (loanAmount * (r * factor)) / (factor - 1);
    }
  }

  const maxAffordableMonthlyPayment = Math.max(0, income * (maxDti / 100) - debt);

  let maxAffordableMortgage = 0;
  if (maxAffordableMonthlyPayment > 0 && n > 0) {
    if (r === 0) {
      maxAffordableMortgage = maxAffordableMonthlyPayment * n;
    } else {
      const factor = Math.pow(1 + r, n);
      maxAffordableMortgage =
        (maxAffordableMonthlyPayment * (factor - 1)) / (r * factor);
    }
  }

  const maxAffordablePropertyByIncome =
    finFraction > 0 ? maxAffordableMortgage / finFraction : 0;

  const cashRequirementRatio = 1 - finFraction + expenseFraction;
  const maxAffordablePropertyBySavings =
    cashRequirementRatio > 1e-6 ? savings / cashRequirementRatio : null;

  const maxAffordablePropertyOverall =
    maxAffordablePropertyBySavings !== null
      ? Math.min(maxAffordablePropertyByIncome, maxAffordablePropertyBySavings)
      : maxAffordablePropertyByIncome;

  const requiredDownPayment = Math.max(0, price - loanAmount);
  const estimatedPurchaseExpenses = (price * expenseRate) / 100;
  const totalCashNeeded = requiredDownPayment + estimatedPurchaseExpenses;
  const rawRemainingSavings = savings - totalCashNeeded;
  const remainingSavings =
    Math.abs(rawRemainingSavings) < 0.01 ? 0 : rawRemainingSavings;

  const actualDtiRatio =
    income > 0 ? ((monthlyPayment + debt) / income) * 100 : null;

  const totalLoanCost = monthlyPayment * n;
  const totalInterestPaid = Math.max(0, totalLoanCost - loanAmount);

  // Cuadro de amortización anual (sistema francés)
  const yearlySchedule: AmortizationYearPoint[] = [];
  let balance = loanAmount;
  for (let y = 1; y <= years; y++) {
    let yearPrincipal = 0;
    let yearInterest = 0;
    for (let m = 1; m <= 12; m++) {
      if (balance <= 0) break;
      const monthInterest = balance * r;
      const monthPrincipal = Math.min(balance, Math.max(0, monthlyPayment - monthInterest));
      yearInterest += monthInterest;
      yearPrincipal += monthPrincipal;
      balance = Math.max(0, balance - monthPrincipal);
    }
    yearlySchedule.push({
      year: y,
      principalPaid: yearPrincipal,
      interestPaid: yearInterest,
      remainingBalance: balance,
    });
  }

  return {
    isValid: validationErrors.length === 0,
    validationErrors,
    loanAmount,
    monthlyPayment,
    maxAffordableMonthlyPayment,
    maxAffordableMortgage,
    maxAffordablePropertyByIncome,
    maxAffordablePropertyBySavings,
    maxAffordablePropertyOverall,
    requiredDownPayment,
    estimatedPurchaseExpenses,
    totalCashNeeded,
    remainingSavings,
    actualDtiRatio,
    totalInterestPaid,
    totalLoanCost,
    isWithinIncomeLimit:
      income > 0 && monthlyPayment <= maxAffordableMonthlyPayment + 0.01,
    isWithinSavingsLimit: remainingSavings >= -0.01,
    yearlySchedule,
  };
}

/**
 * Calcula los gastos e impuestos estimados de compraventa con supuestos configurables.
 */
export function calculatePurchaseCosts(
  inputs: PurchaseCostsInputs
): PurchaseCostsResult {
  const validationErrors: string[] = [];

  if (!Number.isFinite(inputs.propertyPrice) || inputs.propertyPrice <= 0) {
    validationErrors.push('El precio de la vivienda debe ser mayor que 0 €.');
  }
  if (inputs.propertyType === 'second-hand' && (inputs.itpRatePercent < 0 || inputs.itpRatePercent > 25)) {
    validationErrors.push('El supuesto de ITP debe estar entre 0 % y 25 %.');
  }
  if (inputs.propertyType === 'new' && (inputs.ivaRatePercent < 0 || inputs.ivaRatePercent > 25)) {
    validationErrors.push('El supuesto de IVA debe estar entre 0 % y 25 %.');
  }
  if (inputs.propertyType === 'new' && (inputs.ajdRatePercent < 0 || inputs.ajdRatePercent > 10)) {
    validationErrors.push('El supuesto de AJD debe estar entre 0 % y 10 %.');
  }
  if (
    inputs.notaryFee < 0 ||
    inputs.registryFee < 0 ||
    inputs.appraisalFee < 0 ||
    inputs.agencyFee < 0 ||
    inputs.otherFees < 0
  ) {
    validationErrors.push('Los gastos de notaría, registro, tasación, gestoría u otros no pueden ser negativos.');
  }

  const price = Math.max(0, inputs.propertyPrice || 0);
  const itpPct = clampNumber(inputs.itpRatePercent || 0, 0, 25);
  const ivaPct = clampNumber(inputs.ivaRatePercent || 0, 0, 25);
  const ajdPct = clampNumber(inputs.ajdRatePercent || 0, 0, 10);

  const notaryFee = Math.max(0, inputs.notaryFee || 0);
  const registryFee = Math.max(0, inputs.registryFee || 0);
  const appraisalFee = Math.max(0, inputs.appraisalFee || 0);
  const agencyFee = Math.max(0, inputs.agencyFee || 0);
  const otherFees = Math.max(0, inputs.otherFees || 0);

  let primaryTaxLabel = 'ITP (Transmisiones Patrimoniales)';
  let primaryTaxAmount = 0;
  let secondaryTaxLabel: string | null = null;
  let secondaryTaxAmount = 0;

  if (inputs.propertyType === 'second-hand') {
    primaryTaxLabel = `ITP estimado (${formatPercentES(itpPct, 2)})`;
    primaryTaxAmount = (price * itpPct) / 100;
  } else {
    primaryTaxLabel = `IVA estimado (${formatPercentES(ivaPct, 2)})`;
    primaryTaxAmount = (price * ivaPct) / 100;
    secondaryTaxLabel = `AJD estimado (${formatPercentES(ajdPct, 2)})`;
    secondaryTaxAmount = (price * ajdPct) / 100;
  }

  const totalTaxes = primaryTaxAmount + secondaryTaxAmount;
  const totalAdminFees =
    notaryFee + registryFee + appraisalFee + agencyFee + otherFees;
  const totalPurchaseCosts = totalTaxes + totalAdminFees;
  const effectiveCostPercentage =
    price > 0 ? (totalPurchaseCosts / price) * 100 : 0;

  return {
    isValid: validationErrors.length === 0,
    validationErrors,
    primaryTaxLabel,
    primaryTaxAmount,
    secondaryTaxLabel,
    secondaryTaxAmount,
    totalTaxes,
    totalAdminFees,
    totalPurchaseCosts,
    effectiveCostPercentage,
    totalOperationBudget: price + totalPurchaseCosts,
  };
}

/**
 * Simulador mensual de ahorro con capitalización mensual e cálculo inverso por fecha objetivo.
 */
export function calculateSavingsSimulation(
  inputs: SavingsInputs
): SavingsCalculationResult {
  const validationErrors: string[] = [];

  if (!Number.isFinite(inputs.currentSavings) || inputs.currentSavings < 0) {
    validationErrors.push('El ahorro actual no puede ser negativo.');
  }
  if (!Number.isFinite(inputs.monthlySavings) || inputs.monthlySavings < 0) {
    validationErrors.push('El ahorro mensual no puede ser negativo.');
  }
  if (!Number.isFinite(inputs.annualInterestRate) || inputs.annualInterestRate < 0 || inputs.annualInterestRate > 25) {
    validationErrors.push('La rentabilidad anual esperada debe estar entre 0 % y 25 %.');
  }
  if (!Number.isFinite(inputs.targetAmount) || inputs.targetAmount <= 0) {
    validationErrors.push('El objetivo de ahorro debe ser mayor que 0 €.');
  }

  const monthsUntilSelectedDate = Math.max(
    1,
    monthsBetweenNowAndYearMonth(inputs.targetDate)
  );
  if (monthsBetweenNowAndYearMonth(inputs.targetDate) < 1) {
    validationErrors.push('Selecciona una fecha objetivo futura (al menos 1 mes vista).');
  }

  const current = Math.max(0, inputs.currentSavings || 0);
  const monthly = Math.max(0, inputs.monthlySavings || 0);
  const annualRate = clampNumber(inputs.annualInterestRate || 0, 0, 25);
  const target = Math.max(0, inputs.targetAmount || 0);
  const rMonth = annualRate / 100 / 12;

  const targetAlreadyReached = current >= target && target > 0;

  // Simulación mes a mes hasta alcanzar objetivo (máx 600 meses = 50 años)
  const MAX_MONTHS = 600;
  let monthsToTarget: number | null = targetAlreadyReached ? 0 : null;
  let balance = current;
  let contributed = current;
  let projectedInterestAtTarget = 0;
  let projectedContributionsAtTarget = current;

  // Horizonte de gráfica: al menos el máximo entre meses al objetivo (si <= 240) y la fecha seleccionada, con mínimo 24 meses
  const rawSeries: SavingsSeriesPoint[] = [
    {
      month: 0,
      label: 'Hoy',
      totalBalance: balance,
      totalContributed: contributed,
      interestEarned: 0,
    },
  ];

  let month = 0;

  while (month < MAX_MONTHS) {
    month += 1;
    const interestThisMonth = balance * rMonth;
    balance = balance + interestThisMonth + monthly;
    contributed = contributed + monthly;

    if (monthsToTarget === null && balance >= target && target > 0) {
      monthsToTarget = month;
      projectedInterestAtTarget = Math.max(0, balance - contributed);
      projectedContributionsAtTarget = contributed;
    }

    rawSeries.push({
      month,
      label: formatMonthOffsetDate(month),
      totalBalance: balance,
      totalContributed: contributed,
      interestEarned: Math.max(0, balance - contributed),
    });

    if (
      monthsToTarget !== null &&
      month >= Math.max(monthsToTarget + 6, monthsUntilSelectedDate, 12)
    ) {
      break;
    }

    if (monthly === 0 && rMonth === 0 && !targetAlreadyReached) {
      // Nunca alcanzará el objetivo
      if (month >= Math.max(36, monthsUntilSelectedDate)) break;
    }
  }

  // Balance proyectado en la fecha objetivo seleccionada
  const N = monthsUntilSelectedDate;
  const compoundFactor = Math.pow(1 + rMonth, N);
  const futureCurrent = current * compoundFactor;
  let projectedBalanceAtSelectedDate = futureCurrent;
  if (rMonth === 0) {
    projectedBalanceAtSelectedDate += monthly * N;
  } else {
    projectedBalanceAtSelectedDate += monthly * ((compoundFactor - 1) / rMonth);
  }

  // Ahorro mensual necesario para llegar al objetivo en N meses
  let requiredMonthlySavingsForDate = 0;
  if (target > futureCurrent && N > 0) {
    if (rMonth === 0) {
      requiredMonthlySavingsForDate = (target - futureCurrent) / N;
    } else {
      requiredMonthlySavingsForDate =
        (target - futureCurrent) / ((compoundFactor - 1) / rMonth);
    }
  }

  const monthlyDeltaForDate = requiredMonthlySavingsForDate - monthly;

  const chartHorizon = monthsToTarget !== null
    ? Math.min(rawSeries.length - 1, Math.max(monthsToTarget + 4, monthsUntilSelectedDate, 12))
    : Math.min(rawSeries.length - 1, Math.max(monthsUntilSelectedDate, 36));

  const trimmedSeries = rawSeries.slice(0, chartHorizon + 1);

  const isReachable = targetAlreadyReached || monthsToTarget !== null;
  const estimatedCompletionLabel = targetAlreadyReached
    ? 'Objetivo ya alcanzado'
    : monthsToTarget !== null
      ? formatMonthOffsetDate(monthsToTarget)
      : 'No alcanzable en 50 años con los datos actuales';

  return {
    isValid: validationErrors.length === 0,
    validationErrors,
    targetAlreadyReached,
    isReachable,
    monthsToTarget,
    estimatedCompletionLabel,
    projectedInterestAtTarget,
    projectedContributionsAtTarget,
    monthsUntilSelectedDate,
    requiredMonthlySavingsForDate,
    monthlyDeltaForDate,
    projectedBalanceAtSelectedDate,
    series: trimmedSeries,
  };
}
