import {
  AUTONOMOUS_COMMUNITIES,
  type AutonomousCommunity,
  type PropertyType,
  clampNumber,
  formatEUR,
  formatMonthOffsetDate,
  formatMonthsDuration,
  getDefaultTargetDate,
  monthsBetweenNowAndYearMonth,
} from './finance';
import {
  type ClosingCostsBreakdown,
  type ClosingCostsOverrides,
  estimateClosingCosts,
  getDefaultClosingCostOverrides,
} from './regionalTaxes';

export type BuyersCount = 1 | 2;
export type PurchasePlanTaskPhase =
  | 'ahorro'
  | 'financiacion'
  | 'documentacion'
  | 'busqueda'
  | 'cierre';
export type EffortLevel = 'healthy' | 'caution' | 'stretched';

export const DEFAULT_ASSUMED_FINANCING_PERCENT = 80;
export const DEFAULT_ASSUMED_INTEREST_RATE = 3.1;
export const DEFAULT_ASSUMED_DURATION_YEARS = 30;
export const MAX_FREE_COMPLETED_TASKS = 3;
export const MAX_PREMIUM_COMPLETED_TASKS = 25;
export const FREE_PURCHASE_PLAN_TASK_IDS: readonly string[] = [
  'task-savings-goal',
  'task-financing-capacity',
  'task-documentation-base',
];

export interface PurchasePlanInputs {
  id: string;
  name: string;
  // Paso 1: Situación financiera
  monthlyNetHouseholdIncome: number;
  currentSavings: number;
  monthlyHabitualExpenses: number;
  plannedMonthlySavings: number;
  buyersCount: BuyersCount;
  // Paso 2: Objetivo inmobiliario
  community: AutonomousCommunity;
  targetPropertyPrice: number;
  propertyType: PropertyType;
  targetPurchaseDate: string; // YYYY-MM
  desiredFinancingPercent: number | null; // null => usa 80 % orientativo
  // Supuestos hipotecarios y de ahorro editables
  annualInterestRate: number;
  durationYears: number;
  annualSavingsYieldPercent: number;
  // Supuestos fiscales y gastos editables
  itpRatePercent: number;
  ivaRatePercent: number;
  ajdRatePercent: number;
  notaryFee: number;
  registryFee: number;
  agencyFee: number;
  appraisalFee: number;
  otherFees: number;
  // Seguimiento de tareas y marcas temporales
  completedTaskIds: string[];
  wizardCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchasePlanSavingsSnapshot {
  id: string;
  recordedAt: string; // ISO
  monthLabel: string; // YYYY-MM
  amountEur: number;
  note: string;
}

export interface PurchasePlanFieldErrors {
  name?: string;
  monthlyNetHouseholdIncome?: string;
  currentSavings?: string;
  monthlyHabitualExpenses?: string;
  plannedMonthlySavings?: string;
  targetPropertyPrice?: string;
  targetPurchaseDate?: string;
  desiredFinancingPercent?: string;
  annualInterestRate?: string;
  durationYears?: string;
  annualSavingsYieldPercent?: string;
  closingCosts?: string;
}

export interface PurchasePlanValidationResult {
  isValid: boolean;
  errors: string[];
  fieldErrors: PurchasePlanFieldErrors;
}

export interface SavingsProjectionPoint {
  month: number;
  label: string;
  baselineBalance: number;
  contributedBalance: number;
  conservativeBalance: number;
  acceleratedBalance: number;
  targetAmount: number;
}

export interface PurchasePlanTask {
  id: string;
  phase: PurchasePlanTaskPhase;
  title: string;
  description: string;
  priority: 'alta' | 'media';
  tier: 'free' | 'premium';
  completed: boolean;
  routeHint?: 'hipoteca' | 'gastos' | 'ahorro' | 'comparador' | 'kit';
}

export interface MortgageScenarioVariant {
  id: string;
  label: string;
  financingPercent: number;
  durationYears: number;
  annualInterestRate: number;
  loanAmount: number;
  monthlyPayment: number;
  stressMonthlyPayment: number;
  incomeEffortPercent: number | null;
  totalInterestPaid: number;
  totalCashNeeded: number;
}

export interface PurchasePlanCalculation {
  isValid: boolean;
  validationErrors: string[];
  fieldErrors: PurchasePlanFieldErrors;
  // 1. Capital disponible actualmente
  availableCapital: number;
  // 2. Entrada estimada
  effectiveFinancingPercent: number;
  isDefaultFinancingAssumed: boolean;
  estimatedDownPayment: number;
  // 3. Impuestos y gastos estimados de compraventa
  closingCosts: ClosingCostsBreakdown;
  // 4. Dinero total necesario para comprar
  totalCashNeeded: number;
  // 5. Capital que falta para alcanzar el objetivo
  capitalShortfall: number;
  excessCapital: number;
  progressPercent: number;
  // 6. Capacidad mensual de ahorro
  disposableMonthlyMargin: number;
  plannedMonthlySavings: number;
  savingsExceedsIncomeMargin: boolean;
  // 7. Tiempo estimado para alcanzar el objetivo
  isGoalReachedNow: boolean;
  isReachable: boolean;
  monthsToGoal: number | null;
  estimatedCompletionLabel: string;
  estimatedCompletionYearMonth: string | null;
  monthsUntilTargetDate: number;
  requiredMonthlySavingsForTargetDate: number;
  monthlyDeltaForTargetDate: number;
  // 8. Cuota hipotecaria orientativa (sistema francés)
  loanAmount: number;
  estimatedMonthlyMortgagePayment: number;
  stressMonthlyMortgagePayment: number;
  totalInterestPaid: number;
  totalLoanRepayment: number;
  // 9. Porcentaje de ingresos destinado a la cuota
  incomeEffortPercent: number | null;
  effortLevel: EffortLevel;
  // 10. Ahorro proyectado a 12, 24 y 36 meses
  savingsAt12Months: number;
  savingsAt24Months: number;
  savingsAt36Months: number;
  projectionSeries: SavingsProjectionPoint[];
  // Tareas y escenarios comparativos
  tasks: PurchasePlanTask[];
  mortgageVariants: MortgageScenarioVariant[];
}

export interface PurchasePlanComparisonRow {
  planId: string;
  name: string;
  community: AutonomousCommunity;
  propertyType: PropertyType;
  targetPropertyPrice: number;
  totalCashNeeded: number;
  capitalShortfall: number;
  monthsToGoal: number | null;
  estimatedCompletionLabel: string;
  estimatedMonthlyMortgagePayment: number;
  incomeEffortPercent: number | null;
  effortLevel: EffortLevel;
}

/**
 * Calcula la cuota mensual según el sistema de amortización francés:
 * M = P * [r * (1 + r)^n] / [(1 + r)^n - 1]
 * Cuando r = 0, M = P / n.
 */
export function computeFrenchMonthlyPayment(
  principal: number,
  annualInterestRatePercent: number,
  durationYears: number
): number {
  const safePrincipal = Math.max(0, Number.isFinite(principal) ? principal : 0);
  const safeYears = Math.max(1, Math.round(Number.isFinite(durationYears) ? durationYears : 1));
  const safeRate = clampNumber(
    Number.isFinite(annualInterestRatePercent) ? annualInterestRatePercent : 0,
    0,
    25
  );
  const n = safeYears * 12;
  if (safePrincipal <= 0 || n <= 0) return 0;

  const r = safeRate / 100 / 12;
  if (r === 0) {
    return safePrincipal / n;
  }
  const factor = Math.pow(1 + r, n);
  return (safePrincipal * (r * factor)) / (factor - 1);
}

/**
 * Simula el saldo acumulado tras `months` aportaciones mensuales constantes
 * y capitalización mensual a la rentabilidad anual indicada.
 */
export function projectSavingsBalance(
  initialSavings: number,
  monthlyContribution: number,
  annualYieldPercent: number,
  months: number
): number {
  const start = Math.max(0, Number.isFinite(initialSavings) ? initialSavings : 0);
  const monthly = Math.max(0, Number.isFinite(monthlyContribution) ? monthlyContribution : 0);
  const safeMonths = Math.max(0, Math.round(months));
  if (safeMonths === 0) return start;

  const rMonth = clampNumber(annualYieldPercent, 0, 25) / 100 / 12;
  if (rMonth === 0) {
    return start + monthly * safeMonths;
  }
  const factor = Math.pow(1 + rMonth, safeMonths);
  return start * factor + monthly * ((factor - 1) / rMonth);
}

function addMonthsYearMonth(monthsFromNow: number): string {
  const now = new Date();
  const dt = new Date(now.getFullYear(), now.getMonth() + monthsFromNow, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function createDefaultPurchasePlanInputs(
  overrides: Partial<PurchasePlanInputs> = {}
): PurchasePlanInputs {
  const now = new Date().toISOString();
  const community: AutonomousCommunity =
    overrides.community && AUTONOMOUS_COMMUNITIES.includes(overrides.community)
      ? overrides.community
      : 'Madrid (Comunidad de)';
  const defaultClosing = getDefaultClosingCostOverrides(community);

  return {
    id: overrides.id || 'primary',
    name: overrides.name || 'Mi plan de compra principal',
    monthlyNetHouseholdIncome: overrides.monthlyNetHouseholdIncome ?? 3000,
    currentSavings: overrides.currentSavings ?? 28000,
    monthlyHabitualExpenses: overrides.monthlyHabitualExpenses ?? 1850,
    plannedMonthlySavings: overrides.plannedMonthlySavings ?? 950,
    buyersCount: overrides.buyersCount === 2 ? 2 : 1,
    community,
    targetPropertyPrice: overrides.targetPropertyPrice ?? 230000,
    propertyType: overrides.propertyType === 'new' ? 'new' : 'second-hand',
    targetPurchaseDate: overrides.targetPurchaseDate || getDefaultTargetDate(30),
    desiredFinancingPercent:
      overrides.desiredFinancingPercent === undefined
        ? 80
        : overrides.desiredFinancingPercent,
    annualInterestRate:
      overrides.annualInterestRate ?? DEFAULT_ASSUMED_INTEREST_RATE,
    durationYears: overrides.durationYears ?? DEFAULT_ASSUMED_DURATION_YEARS,
    annualSavingsYieldPercent: overrides.annualSavingsYieldPercent ?? 0,
    itpRatePercent: overrides.itpRatePercent ?? defaultClosing.itpRatePercent,
    ivaRatePercent: overrides.ivaRatePercent ?? defaultClosing.ivaRatePercent,
    ajdRatePercent: overrides.ajdRatePercent ?? defaultClosing.ajdRatePercent,
    notaryFee: overrides.notaryFee ?? defaultClosing.notaryFee,
    registryFee: overrides.registryFee ?? defaultClosing.registryFee,
    agencyFee: overrides.agencyFee ?? defaultClosing.agencyFee,
    appraisalFee: overrides.appraisalFee ?? defaultClosing.appraisalFee,
    otherFees: overrides.otherFees ?? defaultClosing.otherFees,
    completedTaskIds: Array.isArray(overrides.completedTaskIds)
      ? overrides.completedTaskIds
      : [],
    wizardCompleted: Boolean(overrides.wizardCompleted),
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
  };
}

export function validatePurchasePlanInputs(
  inputs: PurchasePlanInputs
): PurchasePlanValidationResult {
  const fieldErrors: PurchasePlanFieldErrors = {};
  const errors: string[] = [];

  if (!inputs.name || inputs.name.trim().length < 2) {
    fieldErrors.name = 'Introduce un nombre descriptivo para el plan (mínimo 2 caracteres).';
  } else if (inputs.name.trim().length > 100) {
    fieldErrors.name = 'El nombre del plan no puede superar los 100 caracteres.';
  }

  if (
    !Number.isFinite(inputs.monthlyNetHouseholdIncome) ||
    inputs.monthlyNetHouseholdIncome <= 0 ||
    inputs.monthlyNetHouseholdIncome > 5_000_000
  ) {
    fieldErrors.monthlyNetHouseholdIncome =
      'Los ingresos netos mensuales deben estar entre 1 € y 5.000.000 €.';
  }

  if (
    !Number.isFinite(inputs.currentSavings) ||
    inputs.currentSavings < 0 ||
    inputs.currentSavings > 250_000_000
  ) {
    fieldErrors.currentSavings =
      'Los ahorros actuales deben ser un importe válido igual o superior a 0 €.';
  }

  if (
    !Number.isFinite(inputs.monthlyHabitualExpenses) ||
    inputs.monthlyHabitualExpenses < 0 ||
    inputs.monthlyHabitualExpenses > 5_000_000
  ) {
    fieldErrors.monthlyHabitualExpenses =
      'Los gastos mensuales habituales no pueden ser negativos.';
  }

  if (
    !Number.isFinite(inputs.plannedMonthlySavings) ||
    inputs.plannedMonthlySavings < 0 ||
    inputs.plannedMonthlySavings > 5_000_000
  ) {
    fieldErrors.plannedMonthlySavings =
      'El ahorro mensual previsto debe ser igual o superior a 0 €.';
  }

  if (
    !Number.isFinite(inputs.targetPropertyPrice) ||
    inputs.targetPropertyPrice < 10_000 ||
    inputs.targetPropertyPrice > 100_000_000
  ) {
    fieldErrors.targetPropertyPrice =
      'El precio aproximado de la vivienda debe estar entre 10.000 € y 100.000.000 €.';
  }

  const monthsUntilTarget = monthsBetweenNowAndYearMonth(inputs.targetPurchaseDate);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(inputs.targetPurchaseDate)) {
    fieldErrors.targetPurchaseDate =
      'Selecciona una fecha objetivo válida (formato año-mes).';
  } else if (monthsUntilTarget < 1) {
    fieldErrors.targetPurchaseDate =
      'La fecha objetivo de compra debe ser al menos 1 mes posterior al actual.';
  } else if (monthsUntilTarget > 600) {
    fieldErrors.targetPurchaseDate =
      'La fecha objetivo de compra no puede superar un horizonte de 50 años.';
  }

  if (inputs.desiredFinancingPercent !== null) {
    if (
      !Number.isFinite(inputs.desiredFinancingPercent) ||
      inputs.desiredFinancingPercent < 1 ||
      inputs.desiredFinancingPercent > 100
    ) {
      fieldErrors.desiredFinancingPercent =
        'El porcentaje de financiación debe situarse entre el 1 % y el 100 %.';
    }
  }

  if (
    !Number.isFinite(inputs.annualInterestRate) ||
    inputs.annualInterestRate < 0 ||
    inputs.annualInterestRate > 25
  ) {
    fieldErrors.annualInterestRate =
      'El tipo de interés anual debe estar entre 0 % y 25 %.';
  }

  if (
    !Number.isFinite(inputs.durationYears) ||
    !Number.isInteger(inputs.durationYears) ||
    inputs.durationYears < 1 ||
    inputs.durationYears > 40
  ) {
    fieldErrors.durationYears =
      'El plazo de financiación debe ser un número entero entre 1 y 40 años.';
  }

  if (
    !Number.isFinite(inputs.annualSavingsYieldPercent) ||
    inputs.annualSavingsYieldPercent < 0 ||
    inputs.annualSavingsYieldPercent > 25
  ) {
    fieldErrors.annualSavingsYieldPercent =
      'La rentabilidad anual esperada del ahorro debe estar entre 0 % y 25 %.';
  }

  const feeValues = [
    inputs.notaryFee,
    inputs.registryFee,
    inputs.agencyFee,
    inputs.appraisalFee,
    inputs.otherFees,
  ];
  if (
    feeValues.some((v) => !Number.isFinite(v) || v < 0 || v > 1_000_000) ||
    inputs.itpRatePercent < 0 ||
    inputs.itpRatePercent > 25 ||
    inputs.ivaRatePercent < 0 ||
    inputs.ivaRatePercent > 25 ||
    inputs.ajdRatePercent < 0 ||
    inputs.ajdRatePercent > 10
  ) {
    fieldErrors.closingCosts =
      'Revisa los porcentajes fiscales y gastos de compraventa (no pueden ser negativos ni superar los límites permitidos).';
  }

  for (const val of Object.values(fieldErrors)) {
    if (val) errors.push(val);
  }

  return {
    isValid: errors.length === 0,
    errors,
    fieldErrors,
  };
}

function buildPersonalizedTasks(
  inputs: PurchasePlanInputs,
  metrics: {
    capitalShortfall: number;
    totalCashNeeded: number;
    incomeEffortPercent: number | null;
    effectiveFinancingPercent: number;
    monthsToGoal: number | null;
    monthlySavingsGapForTargetDate: number;
    disposableMargin: number;
  }
): PurchasePlanTask[] {
  const completedSet = new Set(inputs.completedTaskIds);
  const needsSavings = metrics.capitalShortfall > 1;
  const highEffort =
    metrics.incomeEffortPercent !== null && metrics.incomeEffortPercent > 35;
  const highFinancing = metrics.effectiveFinancingPercent > 80;

  const tasks: Omit<PurchasePlanTask, 'completed'>[] = [
    // --- 3 tareas esenciales accesibles en plan Gratis ---
    {
      id: 'task-savings-goal',
      phase: 'ahorro',
      title: needsSavings
        ? `Reunir los ${formatEUR(metrics.capitalShortfall)} restantes para entrada y gastos`
        : 'Mantener liquidez disponible hasta la firma sin inmovilizar el fondo',
      description: needsSavings
        ? `Con tu ritmo de ${formatEUR(inputs.plannedMonthlySavings)}/mes alcanzarás los ${formatEUR(metrics.totalCashNeeded)} totales necesarios${metrics.monthsToGoal !== null ? ` en ${formatMonthsDuration(metrics.monthsToGoal)}` : ''}.${metrics.monthlySavingsGapForTargetDate > 25 ? ` Para cumplir tu fecha (${inputs.targetPurchaseDate}), necesitarías aumentar el ahorro en ${formatEUR(metrics.monthlySavingsGapForTargetDate)}/mes.` : ''}`
        : `Ya cuentas con ${formatEUR(inputs.currentSavings)} frente a los ${formatEUR(metrics.totalCashNeeded)} estimados de entrada, impuestos y gastos.`,
      priority: 'alta',
      tier: 'free',
      routeHint: 'ahorro',
    },
    {
      id: 'task-financing-capacity',
      phase: 'financiacion',
      title: highEffort
        ? 'Ajustar precio o plazo para reducir el esfuerzo hipotecario por debajo del 35 %'
        : 'Validar capacidad de financiación y preestudio bancario orientativo',
      description: highEffort
        ? `La cuota estimada absorbe un ${metrics.incomeEffortPercent?.toFixed(1)} % de los ingresos netos del hogar, por encima de la referencia prudencial del 35 %. Prueba ampliar plazo, aumentar entrada o ajustar precio.`
        : `La cuota orientativa supone un ${metrics.incomeEffortPercent !== null ? `${metrics.incomeEffortPercent.toFixed(1)} %` : '—'} de tus ingresos netos mensuales${highFinancing ? ' (al pedir más del 80 %, verifica si cumples requisitos de aval o tasación).' : '.'}`,
      priority: highEffort ? 'alta' : 'media',
      tier: 'free',
      routeHint: 'hipoteca',
    },
    {
      id: 'task-documentation-base',
      phase: 'documentacion',
      title:
        inputs.buyersCount === 2
          ? 'Preparar carpeta documental de ambos titulares (nóminas, IRPF y vida laboral)'
          : 'Reunir documentación financiera básica (nóminas, último IRPF y vida laboral)',
      description:
        inputs.buyersCount === 2
          ? 'Al comprar dos titulares, todas las entidades exigirán DNI/NIE, 3-6 últimas nóminas, IRPF y extractos bancarios de ambos compradores.'
          : 'Ten listos DNI/NIE, últimas nóminas, declaración de la Renta, vida laboral y extractos bancarios de los últimos 6 meses.',
      priority: 'media',
      tier: 'free',
      routeHint: 'kit',
    },
    // --- Seguimiento completo de tareas (Premium) ---
    {
      id: 'task-compare-mortgages',
      phase: 'financiacion',
      title: 'Comparar ofertas hipotecarias reales y solicitar al menos 3 fichas FEIN',
      description:
        'Contrasta TAE real, tipo fijo/mixto/variable, comisiones de apertura o amortización anticipada y coste total de vinculaciones (seguros y nómina).',
      priority: 'alta',
      tier: 'premium',
      routeHint: 'hipoteca',
    },
    {
      id: 'task-verify-regional-tax',
      phase: 'documentacion',
      title: `Confirmar tipo de ${inputs.propertyType === 'second-hand' ? 'ITP' : 'IVA y AJD'} y bonificaciones en ${inputs.community}`,
      description:
        'Consulta en la agencia tributaria autonómica si puedes acogerte a tipos reducidos (vivienda habitual, menor de 35 años, VPO o familia numerosa) y revisa el valor de referencia catastral.',
      priority: 'alta',
      tier: 'premium',
      routeHint: 'gastos',
    },
    {
      id: 'task-compare-properties',
      phase: 'busqueda',
      title: 'Comparar viviendas candidatas con entrada, impuestos y cuota total',
      description:
        'Evalúa al menos 3 inmuebles comparables incorporando gastos reales de comunidad, IBI, reforma y tasación para decidir con datos objetivos.',
      priority: 'media',
      tier: 'premium',
      routeHint: 'comparador',
    },
    {
      id: 'task-emergency-buffer',
      phase: 'ahorro',
      title: 'Asegurar colchón de emergencia adicional tras la compra (3-6 meses de gastos)',
      description:
        `Además de los ${formatEUR(metrics.totalCashNeeded)} de la operación, procura conservar al menos ${formatEUR(inputs.monthlyHabitualExpenses * 3)} para imprevistos y mudanza.`,
      priority: 'media',
      tier: 'premium',
      routeHint: 'ahorro',
    },
    {
      id: 'task-registry-precheck',
      phase: 'cierre',
      title: 'Verificar Nota Simple, certificado de deuda cero y Acta de Transparencia notarial',
      description:
        'Antes de firmar arras y escritura pública, confirma cargas registrales, IBI al corriente y revisa la FEIN con al menos 10 días de antelación (LCCI).',
      priority: 'alta',
      tier: 'premium',
      routeHint: 'kit',
    },
  ];

  return tasks.map((t) => ({
    ...t,
    completed: completedSet.has(t.id),
  }));
}

/**
 * Motor principal de cálculo de «Mi plan de compra».
 */
export function calculatePurchasePlan(
  inputs: PurchasePlanInputs
): PurchasePlanCalculation {
  const validation = validatePurchasePlanInputs(inputs);

  const income = Math.max(0, Number.isFinite(inputs.monthlyNetHouseholdIncome) ? inputs.monthlyNetHouseholdIncome : 0);
  const availableCapital = Math.max(0, Number.isFinite(inputs.currentSavings) ? inputs.currentSavings : 0);
  const habitualExpenses = Math.max(0, Number.isFinite(inputs.monthlyHabitualExpenses) ? inputs.monthlyHabitualExpenses : 0);
  const plannedMonthlySavings = Math.max(0, Number.isFinite(inputs.plannedMonthlySavings) ? inputs.plannedMonthlySavings : 0);
  const price = Math.max(0, Number.isFinite(inputs.targetPropertyPrice) ? inputs.targetPropertyPrice : 0);

  const isDefaultFinancingAssumed = inputs.desiredFinancingPercent === null;
  const effectiveFinancingPercent = clampNumber(
    inputs.desiredFinancingPercent ?? DEFAULT_ASSUMED_FINANCING_PERCENT,
    1,
    100
  );

  // 2. Entrada estimada
  const loanAmount = (price * effectiveFinancingPercent) / 100;
  const estimatedDownPayment = Math.max(0, price - loanAmount);

  // 3. Impuestos y gastos estimados de compraventa
  const overrides: ClosingCostsOverrides = {
    itpRatePercent: inputs.itpRatePercent,
    ivaRatePercent: inputs.ivaRatePercent,
    ajdRatePercent: inputs.ajdRatePercent,
    notaryFee: inputs.notaryFee,
    registryFee: inputs.registryFee,
    agencyFee: inputs.agencyFee,
    appraisalFee: inputs.appraisalFee,
    otherFees: inputs.otherFees,
  };
  const closingCosts = estimateClosingCosts(
    price,
    inputs.community,
    inputs.propertyType,
    overrides
  );

  // 4. Dinero total necesario para comprar
  const totalCashNeeded = estimatedDownPayment + closingCosts.totalClosingCosts;

  // 5. Capital pendiente / progreso
  const rawDiff = totalCashNeeded - availableCapital;
  const capitalShortfall = rawDiff > 0.01 ? rawDiff : 0;
  const excessCapital = rawDiff < -0.01 ? Math.abs(rawDiff) : 0;
  const progressPercent =
    totalCashNeeded > 0
      ? clampNumber((availableCapital / totalCashNeeded) * 100, 0, 100)
      : 100;

  // 6. Capacidad mensual de ahorro
  const disposableMonthlyMargin = Math.max(0, income - habitualExpenses);
  const savingsExceedsIncomeMargin = plannedMonthlySavings > disposableMonthlyMargin + 0.01;

  // 7. Tiempo estimado para alcanzar el objetivo
  const annualYield = clampNumber(inputs.annualSavingsYieldPercent || 0, 0, 25);
  const rMonth = annualYield / 100 / 12;
  const isGoalReachedNow = availableCapital >= totalCashNeeded;

  const MAX_SIM_MONTHS = 600;
  let monthsToGoal: number | null = isGoalReachedNow ? 0 : null;
  let simBalance = availableCapital;
  let m = 0;

  while (m < MAX_SIM_MONTHS && monthsToGoal === null) {
    m += 1;
    simBalance = simBalance + simBalance * rMonth + plannedMonthlySavings;
    if (simBalance >= totalCashNeeded) {
      monthsToGoal = m;
    }
    if (plannedMonthlySavings === 0 && rMonth === 0 && m >= 36) {
      break;
    }
  }

  const isReachable = isGoalReachedNow || monthsToGoal !== null;
  const estimatedCompletionLabel = isGoalReachedNow
    ? 'Liquidez ya alcanzada'
    : monthsToGoal !== null
      ? formatMonthOffsetDate(monthsToGoal)
      : plannedMonthlySavings === 0 && rMonth === 0
        ? 'No alcanzable con ahorro mensual 0 €'
        : 'Más de 50 años con el ahorro actual';
  const estimatedCompletionYearMonth = isGoalReachedNow
    ? addMonthsYearMonth(0)
    : monthsToGoal !== null
      ? addMonthsYearMonth(monthsToGoal)
      : null;

  const monthsUntilTargetDate = clampNumber(
    monthsBetweenNowAndYearMonth(inputs.targetPurchaseDate),
    1,
    MAX_SIM_MONTHS
  );

  // Cálculo inverso: cuota mensual necesaria para llegar al totalCashNeeded en la fecha objetivo
  const factorToDate = Math.pow(1 + rMonth, monthsUntilTargetDate);
  const futureInitialAtDate = availableCapital * factorToDate;
  let requiredMonthlySavingsForTargetDate = 0;
  if (
    totalCashNeeded > futureInitialAtDate &&
    monthsUntilTargetDate > 0 &&
    Number.isFinite(factorToDate) &&
    Number.isFinite(futureInitialAtDate)
  ) {
    const rawRequired =
      rMonth === 0
        ? (totalCashNeeded - futureInitialAtDate) / monthsUntilTargetDate
        : (totalCashNeeded - futureInitialAtDate) / ((factorToDate - 1) / rMonth);
    requiredMonthlySavingsForTargetDate = Number.isFinite(rawRequired)
      ? Math.max(0, rawRequired)
      : 0;
  }
  const monthlyDeltaForTargetDate =
    requiredMonthlySavingsForTargetDate - plannedMonthlySavings;

  // 8. Cuota hipotecaria orientativa (sistema francés)
  const annualInterest = clampNumber(inputs.annualInterestRate, 0, 25);
  const durationYears = clampNumber(Math.round(inputs.durationYears || 1), 1, 40);
  const estimatedMonthlyMortgagePayment = computeFrenchMonthlyPayment(
    loanAmount,
    annualInterest,
    durationYears
  );
  const stressMonthlyMortgagePayment = computeFrenchMonthlyPayment(
    loanAmount,
    Math.min(25, annualInterest + 1.5),
    durationYears
  );
  const totalLoanRepayment = estimatedMonthlyMortgagePayment * durationYears * 12;
  const totalInterestPaid = Math.max(0, totalLoanRepayment - loanAmount);

  // 9. Porcentaje de ingresos destinado a la cuota
  const incomeEffortPercent =
    income > 0 ? (estimatedMonthlyMortgagePayment / income) * 100 : null;
  const effortLevel: EffortLevel =
    incomeEffortPercent === null
      ? 'stretched'
      : incomeEffortPercent <= 30
        ? 'healthy'
        : incomeEffortPercent <= 35
          ? 'caution'
          : 'stretched';

  // 10. Ahorro proyectado a 12, 24 y 36 meses + serie mensual
  const savingsAt12Months = projectSavingsBalance(
    availableCapital,
    plannedMonthlySavings,
    annualYield,
    12
  );
  const savingsAt24Months = projectSavingsBalance(
    availableCapital,
    plannedMonthlySavings,
    annualYield,
    24
  );
  const savingsAt36Months = projectSavingsBalance(
    availableCapital,
    plannedMonthlySavings,
    annualYield,
    36
  );

  const horizonMonths = 36;
  const projectionSeries: SavingsProjectionPoint[] = [];
  for (let monthIdx = 0; monthIdx <= horizonMonths; monthIdx++) {
    projectionSeries.push({
      month: monthIdx,
      label: monthIdx === 0 ? 'Hoy' : formatMonthOffsetDate(monthIdx),
      baselineBalance: projectSavingsBalance(
        availableCapital,
        plannedMonthlySavings,
        annualYield,
        monthIdx
      ),
      contributedBalance: availableCapital + plannedMonthlySavings * monthIdx,
      conservativeBalance: projectSavingsBalance(
        availableCapital,
        plannedMonthlySavings * 0.85,
        annualYield,
        monthIdx
      ),
      acceleratedBalance: projectSavingsBalance(
        availableCapital,
        plannedMonthlySavings * 1.2,
        annualYield,
        monthIdx
      ),
      targetAmount: totalCashNeeded,
    });
  }

  // Escenarios hipotecarios alternativos (plazos y financiación)
  const variantSpecs: Array<{
    id: string;
    label: string;
    financingPercent: number;
    durationYears: number;
    annualInterestRate: number;
  }> = [
    {
      id: 'var-20y',
      label: 'Plazo 20 años (menos intereses)',
      financingPercent: effectiveFinancingPercent,
      durationYears: 20,
      annualInterestRate: annualInterest,
    },
    {
      id: 'var-25y',
      label: 'Plazo 25 años (equilibrio cuota/coste)',
      financingPercent: effectiveFinancingPercent,
      durationYears: 25,
      annualInterestRate: annualInterest,
    },
    {
      id: 'var-30y',
      label: 'Plazo 30 años (cuota más holgada)',
      financingPercent: effectiveFinancingPercent,
      durationYears: 30,
      annualInterestRate: annualInterest,
    },
    {
      id: 'var-higher-down',
      label: `Mayor entrada (${
        effectiveFinancingPercent > 50
          ? Math.max(50, Math.round(effectiveFinancingPercent - 10))
          : effectiveFinancingPercent > 10
            ? Math.max(10, Math.round(effectiveFinancingPercent - 10))
            : Math.max(1, Math.round(effectiveFinancingPercent - 5))
      } % financiación)`,
      financingPercent:
        effectiveFinancingPercent > 50
          ? Math.max(50, Math.round(effectiveFinancingPercent - 10))
          : effectiveFinancingPercent > 10
            ? Math.max(10, Math.round(effectiveFinancingPercent - 10))
            : Math.max(1, Math.round(effectiveFinancingPercent - 5)),
      durationYears,
      annualInterestRate: annualInterest,
    },
  ];

  const mortgageVariants: MortgageScenarioVariant[] = variantSpecs.map((spec) => {
    const varLoan = (price * spec.financingPercent) / 100;
    const varDown = Math.max(0, price - varLoan);
    const varPayment = computeFrenchMonthlyPayment(
      varLoan,
      spec.annualInterestRate,
      spec.durationYears
    );
    const varStress = computeFrenchMonthlyPayment(
      varLoan,
      Math.min(25, spec.annualInterestRate + 1.5),
      spec.durationYears
    );
    const varTotal = varPayment * spec.durationYears * 12;
    return {
      id: spec.id,
      label: spec.label,
      financingPercent: spec.financingPercent,
      durationYears: spec.durationYears,
      annualInterestRate: spec.annualInterestRate,
      loanAmount: varLoan,
      monthlyPayment: varPayment,
      stressMonthlyPayment: varStress,
      incomeEffortPercent: income > 0 ? (varPayment / income) * 100 : null,
      totalInterestPaid: Math.max(0, varTotal - varLoan),
      totalCashNeeded: varDown + closingCosts.totalClosingCosts,
    };
  });

  const tasks = buildPersonalizedTasks(inputs, {
    capitalShortfall,
    totalCashNeeded,
    incomeEffortPercent,
    effectiveFinancingPercent,
    monthsToGoal,
    monthlySavingsGapForTargetDate: monthlyDeltaForTargetDate,
    disposableMargin: disposableMonthlyMargin,
  });

  return {
    isValid: validation.isValid,
    validationErrors: validation.errors,
    fieldErrors: validation.fieldErrors,
    availableCapital,
    effectiveFinancingPercent,
    isDefaultFinancingAssumed,
    estimatedDownPayment,
    closingCosts,
    totalCashNeeded,
    capitalShortfall,
    excessCapital,
    progressPercent,
    disposableMonthlyMargin,
    plannedMonthlySavings,
    savingsExceedsIncomeMargin,
    isGoalReachedNow,
    isReachable,
    monthsToGoal,
    estimatedCompletionLabel,
    estimatedCompletionYearMonth,
    monthsUntilTargetDate,
    requiredMonthlySavingsForTargetDate,
    monthlyDeltaForTargetDate,
    loanAmount,
    estimatedMonthlyMortgagePayment,
    stressMonthlyMortgagePayment,
    totalInterestPaid,
    totalLoanRepayment,
    incomeEffortPercent,
    effortLevel,
    savingsAt12Months,
    savingsAt24Months,
    savingsAt36Months,
    projectionSeries,
    tasks,
    mortgageVariants,
  };
}

export function comparePurchasePlans(
  plans: PurchasePlanInputs[]
): PurchasePlanComparisonRow[] {
  return plans.map((plan) => {
    const calc = calculatePurchasePlan(plan);
    return {
      planId: plan.id,
      name: plan.name,
      community: plan.community,
      propertyType: plan.propertyType,
      targetPropertyPrice: plan.targetPropertyPrice,
      totalCashNeeded: calc.totalCashNeeded,
      capitalShortfall: calc.capitalShortfall,
      monthsToGoal: calc.monthsToGoal,
      estimatedCompletionLabel: calc.estimatedCompletionLabel,
      estimatedMonthlyMortgagePayment: calc.estimatedMonthlyMortgagePayment,
      incomeEffortPercent: calc.incomeEffortPercent,
      effortLevel: calc.effortLevel,
    };
  });
}
