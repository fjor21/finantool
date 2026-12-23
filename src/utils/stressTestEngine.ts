import {
  calculateMortgageAffordability,
  formatEUR,
} from './finance.ts';

export type StressScenarioId =
  | 'base'
  | 'rate_plus_1'
  | 'rate_plus_2'
  | 'rate_plus_3'
  | 'income_minus_15'
  | 'income_minus_30'
  | 'job_loss'
  | 'expenses_plus_15'
  | 'unexpected_repair'
  | 'combined_adverse';

export interface StressTestInput {
  monthlyNetIncome: number;
  existingMonthlyDebt: number;
  monthlyLivingExpenses: number;
  availableSavings: number;
  propertyPrice: number;
  financingPercentage: number;
  annualInterestRate: number;
  durationYears: number;
  estimatedExpenseRate: number;
  unexpectedCostEur: number;
  temporaryUnemploymentIncomeEur: number;
}

export type StressSeverity = 'healthy' | 'tight' | 'deficit';

export interface StressScenarioOutcome {
  id: StressScenarioId;
  label: string;
  description: string;
  category: 'base' | 'rates' | 'income' | 'expenses' | 'combined';
  effectiveAnnualRate: number;
  monthlyIncome: number;
  monthlyMortgagePayment: number;
  monthlyTotalOutflow: number;
  monthlyBalance: number;
  dtiRatioPercent: number | null;
  remainingSavings: number;
  runwayMonths: number | null; // null = sostenible sin consumir ahorros
  severity: StressSeverity;
}

export interface StressTestReport {
  isComputable: boolean;
  baseMonthlyMortgagePayment: number;
  totalCashNeeded: number;
  remainingSavingsAfterPurchase: number;
  maxSurvivableRateIncreasePercent: number;
  resilienceLevel: 'alta' | 'media' | 'baja';
  resilienceSummary: string;
  scenarios: StressScenarioOutcome[];
  warnings: string[];
}

function safeNum(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function evaluateScenario(params: {
  id: StressScenarioId;
  label: string;
  description: string;
  category: StressScenarioOutcome['category'];
  loanAmount: number;
  ratePercent: number;
  durationYears: number;
  income: number;
  existingDebt: number;
  livingExpenses: number;
  remainingSavings: number;
}): StressScenarioOutcome {
  const safeRate = clamp(params.ratePercent, 0, 25);
  const months = Math.max(1, Math.round(params.durationYears)) * 12;
  const r = safeRate / 100 / 12;

  const monthlyMortgage =
    params.loanAmount <= 0
      ? 0
      : r === 0
        ? params.loanAmount / months
        : (params.loanAmount * (r * Math.pow(1 + r, months))) /
          (Math.pow(1 + r, months) - 1);

  const monthlyTotalOutflow =
    monthlyMortgage + params.existingDebt + params.livingExpenses;
  const monthlyBalance = params.income - monthlyTotalOutflow;
  const dtiRatioPercent =
    params.income > 0
      ? round1(((monthlyMortgage + params.existingDebt) / params.income) * 100)
      : null;

  const runwayMonths =
    monthlyBalance >= 0
      ? null
      : params.remainingSavings <= 0
        ? 0
        : round1(params.remainingSavings / Math.abs(monthlyBalance));

  let severity: StressSeverity = 'healthy';
  if (monthlyBalance < 0) {
    severity = 'deficit';
  } else if (
    (dtiRatioPercent !== null && dtiRatioPercent > 35) ||
    monthlyBalance < 250
  ) {
    severity = 'tight';
  }

  return {
    id: params.id,
    label: params.label,
    description: params.description,
    category: params.category,
    effectiveAnnualRate: round2(safeRate),
    monthlyIncome: round2(params.income),
    monthlyMortgagePayment: round2(monthlyMortgage),
    monthlyTotalOutflow: round2(monthlyTotalOutflow),
    monthlyBalance: round2(monthlyBalance),
    dtiRatioPercent,
    remainingSavings: round2(Math.max(0, params.remainingSavings)),
    runwayMonths,
    severity,
  };
}

export function runFinancialStressTest(
  input: StressTestInput
): StressTestReport {
  const baseIncome = Math.max(0, safeNum(input.monthlyNetIncome));
  const existingDebt = Math.max(0, safeNum(input.existingMonthlyDebt));
  const livingExpenses = Math.max(0, safeNum(input.monthlyLivingExpenses));
  const availableSavings = Math.max(0, safeNum(input.availableSavings));
  const propertyPrice = Math.max(0, safeNum(input.propertyPrice));
  const financingPct = clamp(safeNum(input.financingPercentage, 80), 1, 100);
  const baseRate = clamp(safeNum(input.annualInterestRate, 3.1), 0, 25);
  const durationYears = clamp(Math.round(safeNum(input.durationYears, 30)), 1, 40);
  const expenseRate = clamp(safeNum(input.estimatedExpenseRate, 10), 0, 30);
  const unexpectedCost = Math.max(0, safeNum(input.unexpectedCostEur, 8000));
  const unemploymentIncome = Math.max(
    0,
    safeNum(input.temporaryUnemploymentIncomeEur, 0)
  );

  if (baseIncome <= 0 || propertyPrice <= 0) {
    return {
      isComputable: false,
      baseMonthlyMortgagePayment: 0,
      totalCashNeeded: 0,
      remainingSavingsAfterPurchase: availableSavings,
      maxSurvivableRateIncreasePercent: 0,
      resilienceLevel: 'baja',
      resilienceSummary:
        'Introduce tus ingresos netos mensuales y el precio objetivo para simular escenarios de estrés.',
      scenarios: [],
      warnings: [],
    };
  }

  const baseMortgage = calculateMortgageAffordability({
    monthlyNetIncome: baseIncome,
    existingMonthlyDebt: existingDebt,
    availableSavings,
    propertyPrice,
    annualInterestRate: baseRate,
    durationYears,
    financingPercentage: financingPct,
    maxDtiRatio: 35,
    estimatedExpenseRate: expenseRate,
  });

  const loanAmount = baseMortgage.loanAmount;
  const totalCashNeeded = baseMortgage.totalCashNeeded;
  const remainingAfterPurchase = Math.max(0, availableSavings - totalCashNeeded);

  const scenarios: StressScenarioOutcome[] = [
    evaluateScenario({
      id: 'base',
      label: 'Escenario base actual',
      description: 'Sin cambios en tipos, ingresos ni gastos declarados.',
      category: 'base',
      loanAmount,
      ratePercent: baseRate,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'rate_plus_1',
      label: 'Subida de tipos +1,00 %',
      description: 'Simula una revisión hipotecaria al alza moderada.',
      category: 'rates',
      loanAmount,
      ratePercent: baseRate + 1,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'rate_plus_2',
      label: 'Subida de tipos +2,00 %',
      description: 'Escenario exigente similar a ciclos de tensión en Euríbor.',
      category: 'rates',
      loanAmount,
      ratePercent: baseRate + 2,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'rate_plus_3',
      label: 'Subida de tipos +3,00 %',
      description: 'Tensión severa para hipotecas variables o mixtas al revisar.',
      category: 'rates',
      loanAmount,
      ratePercent: baseRate + 3,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'income_minus_15',
      label: 'Ingresos −15 %',
      description: 'Reducción de bonus, horas o caída parcial de facturación.',
      category: 'income',
      loanAmount,
      ratePercent: baseRate,
      durationYears,
      income: baseIncome * 0.85,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'income_minus_30',
      label: 'Ingresos −30 %',
      description: 'Caída fuerte de ingresos en uno de los titulares del hogar.',
      category: 'income',
      loanAmount,
      ratePercent: baseRate,
      durationYears,
      income: baseIncome * 0.7,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'job_loss',
      label: 'Pérdida temporal de ingresos',
      description:
        unemploymentIncome > 0
          ? `Con ingreso temporal de ${formatEUR(unemploymentIncome)}/mes.`
          : 'Sin ingresos laborales (0 €/mes) usando solo tu colchón post-compra.',
      category: 'income',
      loanAmount,
      ratePercent: baseRate,
      durationYears,
      income: unemploymentIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'expenses_plus_15',
      label: 'Gastos del hogar +15 %',
      description: 'Subida de suministros, alimentación, comunidad e IBI.',
      category: 'expenses',
      loanAmount,
      ratePercent: baseRate,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses: livingExpenses * 1.15,
      remainingSavings: remainingAfterPurchase,
    }),
    evaluateScenario({
      id: 'unexpected_repair',
      label: `Gasto imprevisto (${formatEUR(unexpectedCost)})`,
      description: 'Reparación, derrama comunitaria o reforma no prevista tras comprar.',
      category: 'expenses',
      loanAmount,
      ratePercent: baseRate,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: Math.max(0, remainingAfterPurchase - unexpectedCost),
    }),
    evaluateScenario({
      id: 'combined_adverse',
      label: 'Escenario adverso combinado',
      description: 'Tipos +1,50 %, ingresos −15 % y gastos fijos +10 % simultáneamente.',
      category: 'combined',
      loanAmount,
      ratePercent: baseRate + 1.5,
      durationYears,
      income: baseIncome * 0.85,
      existingDebt,
      livingExpenses: livingExpenses * 1.1,
      remainingSavings: remainingAfterPurchase,
    }),
  ];

  // Calculate max survivable rate hike before monthlyBalance < 0 (step 0.25%)
  let maxSurvivableRateIncreasePercent = 0;
  for (let delta = 0; delta <= 10; delta += 0.25) {
    const check = evaluateScenario({
      id: 'base',
      label: '',
      description: '',
      category: 'rates',
      loanAmount,
      ratePercent: baseRate + delta,
      durationYears,
      income: baseIncome,
      existingDebt,
      livingExpenses,
      remainingSavings: remainingAfterPurchase,
    });
    if (check.monthlyBalance >= 0) {
      maxSurvivableRateIncreasePercent = round2(delta);
    } else {
      break;
    }
  }

  const jobLossOutcome = scenarios.find((s) => s.id === 'job_loss');
  const combinedOutcome = scenarios.find((s) => s.id === 'combined_adverse');
  const rate2Outcome = scenarios.find((s) => s.id === 'rate_plus_2');

  const warnings: string[] = [];
  if (remainingAfterPurchase <= 0) {
    warnings.push(
      'Tras cubrir entrada y gastos no quedaría reserva líquida para absorber un imprevisto o pérdida de ingresos.'
    );
  }
  if (rate2Outcome && rate2Outcome.monthlyBalance < 0) {
    warnings.push(
      `Con una subida de tipos de +2 %, entrarías en déficit mensual (${formatEUR(rate2Outcome.monthlyBalance, 0)}/mes). Valora una hipoteca a tipo fijo o menor importe.`
    );
  }
  if (
    jobLossOutcome &&
    jobLossOutcome.runwayMonths !== null &&
    jobLossOutcome.runwayMonths < 3
  ) {
    warnings.push(
      `Ante una pérdida temporal de ingresos tendrías menos de 3 meses de autonomía (${jobLossOutcome.runwayMonths} meses).`
    );
  }
  if (remainingAfterPurchase < unexpectedCost) {
    warnings.push(
      `Un gasto imprevisto de ${formatEUR(unexpectedCost)} superaría tu colchón estimado tras comprar (${formatEUR(remainingAfterPurchase)}).`
    );
  }

  let resilienceLevel: 'alta' | 'media' | 'baja' = 'media';
  if (
    combinedOutcome &&
    combinedOutcome.monthlyBalance >= 0 &&
    (jobLossOutcome?.runwayMonths === null ||
      (jobLossOutcome?.runwayMonths ?? 0) >= 6)
  ) {
    resilienceLevel = 'alta';
  } else if (
    (rate2Outcome && rate2Outcome.monthlyBalance < 0) ||
    (jobLossOutcome && (jobLossOutcome.runwayMonths ?? 0) < 3) ||
    remainingAfterPurchase <= 0
  ) {
    resilienceLevel = 'baja';
  }

  const resilienceSummary =
    resilienceLevel === 'alta'
      ? 'Tu presupuesto soporta bien escenarios adversos combinados y mantiene un colchón sólido.'
      : resilienceLevel === 'media'
        ? 'Aguantas subidas moderadas, pero conviene reforzar el colchón o vigilar el tipo de interés contratado.'
        : 'Tu operación es sensible a subidas de tipos o caídas de ingresos. Reduce riesgo antes de firmar.';

  return {
    isComputable: true,
    baseMonthlyMortgagePayment: baseMortgage.monthlyPayment,
    totalCashNeeded,
    remainingSavingsAfterPurchase: remainingAfterPurchase,
    maxSurvivableRateIncreasePercent,
    resilienceLevel,
    resilienceSummary,
    scenarios,
    warnings,
  };
}
