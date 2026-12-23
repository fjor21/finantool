import {
  type AppRoute,
  type AutonomousCommunity,
  type PropertyType,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  clampNumber,
  formatEUR,
  formatMonthOffsetDate,
  formatPercentES,
  monthsBetweenNowAndYearMonth,
} from './finance';
import { type FinanToolPersistedState } from '../hooks/useFinanToolState';
import {
  DEFAULT_ASSUMED_DURATION_YEARS,
  DEFAULT_ASSUMED_INTEREST_RATE,
  type PurchasePlanInputs,
  type PurchasePlanSavingsSnapshot,
  calculatePurchasePlan,
  computeFrenchMonthlyPayment,
} from './purchasePlanEngine';
import {
  type PersonalFinanceWorkspace,
  calculateDashboardSummary,
} from './personalFinanceEngine';
import {
  type HomebuyerWorkspaceState,
  analyzePropertyPurchase,
  createInitialHomebuyerWorkspace,
} from './homebuyerKitEngine';

export type EpistemicKind = 'user_input' | 'estimate' | 'calculated';

export type DataSourceModule =
  | 'Finanzas Personales'
  | 'Mi Plan de Compra'
  | 'Homebuyer Kit'
  | 'Calculadoras';

export interface ControlCenterInput {
  finanToolState: FinanToolPersistedState;
  purchasePlan?: PurchasePlanInputs | null;
  purchasePlanSnapshots?: PurchasePlanSavingsSnapshot[];
  personalFinance?: PersonalFinanceWorkspace | null;
  hasPremiumAccess: boolean;
  homebuyerWorkspace?: HomebuyerWorkspaceState | null;
  hasKitAccess: boolean;
  scenariosCount?: number;
  userUid?: string | null;
  isAuthenticated: boolean;
  emailVerified: boolean;
  /** Permite forzar en pruebas que el usuario editó Homebuyer Kit aunque coincida con importes base */
  hasHomebuyerUserEditsOverride?: boolean;
}

export interface DataSourceAvailability {
  hasCalculatorData: boolean;
  hasPurchasePlanData: boolean;
  hasPersonalFinanceData: boolean;
  hasHomebuyerKitData: boolean;
  hasAnyUserData: boolean;
  activeSources: DataSourceModule[];
  missingProfileAreas: Array<{
    id: string;
    title: string;
    description: string;
    route: AppRoute;
    ctaLabel: string;
  }>;
}

export interface NetWorthMetric {
  available: boolean;
  valueEur: number | null;
  totalAssetsEur: number | null;
  totalDebtEur: number | null;
  liquidCashEur: number | null;
  investmentsEur: number | null;
  realEstateEur: number | null;
  otherAssetsEur: number | null;
  kind: EpistemicKind;
  sourceLabel: DataSourceModule | null;
  missingReason: string | null;
  actionRoute: AppRoute;
  actionLabel: string;
}

export interface AccumulatedSavingsMetric {
  available: boolean;
  totalSavingsEur: number | null;
  housingLiquidEur: number | null;
  investmentsEur: number | null;
  monthlyIncomeEur: number | null;
  monthlyExpensesEur: number | null;
  monthlySavingsCapacityEur: number | null;
  plannedMonthlySavingsEur: number | null;
  emergencyFundMonths: number | null;
  kind: EpistemicKind;
  sourceLabel: DataSourceModule | null;
  missingReason: string | null;
  actionRoute: AppRoute;
  actionLabel: string;
}

export interface HomeSavingsGoalMetric {
  available: boolean;
  targetAmountEur: number | null;
  targetPropertyPriceEur: number | null;
  downPaymentEur: number | null;
  closingCostsEur: number | null;
  financingPercent: number | null;
  community: AutonomousCommunity | null;
  propertyType: PropertyType | null;
  targetDate: string | null;
  kind: EpistemicKind;
  sourceLabel: DataSourceModule | null;
  missingReason: string | null;
  actionRoute: AppRoute;
  actionLabel: string;
}

export interface GoalProgressMetric {
  available: boolean;
  percentAchieved: number | null;
  clampedPercent: number;
  allocatedSavingsEur: number | null;
  remainingEur: number | null;
  surplusEur: number | null;
  monthsToGoal: number | null;
  estimatedCompletionLabel: string | null;
  requiredMonthlyForTargetDateEur: number | null;
  kind: EpistemicKind;
  missingReason: string | null;
}

export interface MortgageCapacityMetric {
  available: boolean;
  maxAffordableMonthlyPaymentEur: number | null;
  maxMortgagePrincipalEur: number | null;
  maxPropertyByIncomeEur: number | null;
  maxPropertyBySavingsEur: number | null;
  recommendedMaxPropertyPriceEur: number | null;
  limitingFactor: 'income' | 'savings' | 'balanced' | null;
  assumedDtiPercent: number;
  assumedInterestRatePercent: number;
  assumedDurationYears: number;
  assumedFinancingPercent: number;
  existingMonthlyDebtEur: number;
  kind: EpistemicKind;
  sourceLabel: DataSourceModule | null;
  missingReason: string | null;
}

export interface EstimatedMonthlyPaymentMetric {
  available: boolean;
  monthlyPaymentEur: number | null;
  stressMonthlyPaymentEur: number | null;
  loanAmountEur: number | null;
  interestRatePercent: number | null;
  durationYears: number | null;
  dtiPercent: number | null;
  effortStatus: 'healthy' | 'caution' | 'stretched' | 'unknown';
  kind: EpistemicKind;
  sourceLabel: DataSourceModule | null;
  missingReason: string | null;
}

export interface PlannedPurchaseCostsMetric {
  available: boolean;
  totalCostsEur: number | null;
  effectiveCostPercent: number | null;
  taxLabel: string | null;
  taxAmountEur: number | null;
  secondaryTaxLabel: string | null;
  secondaryTaxAmountEur: number | null;
  adminFeesEur: number | null;
  community: AutonomousCommunity | null;
  propertyType: PropertyType | null;
  kind: EpistemicKind;
  sourceLabel: DataSourceModule | null;
  missingReason: string | null;
}

export interface EvolutionHistoryPoint {
  label: string;
  amountEur: number;
  netWorthEur?: number;
  source: 'snapshots_finanzas' | 'snapshots_plan';
  note?: string;
}

export interface EvolutionProjectionPoint {
  month: number;
  label: string;
  projectedBalanceEur: number;
  contributedOnlyEur: number;
}

export interface SavingsEvolutionData {
  mode: 'both' | 'history_only' | 'projection_only' | 'empty';
  historyPoints: EvolutionHistoryPoint[];
  projectionPoints: EvolutionProjectionPoint[];
  targetAmountEur: number | null;
  monthlyContributionUsedEur: number | null;
  annualYieldAssumedPercent: number | null;
  emptyReason: string | null;
}

export interface FinancialMilestone {
  id: string;
  title: string;
  detail: string;
  category: 'liquidez' | 'ahorro_vivienda' | 'deuda' | 'tramite' | 'perfil';
  status: 'completed' | 'in_progress' | 'upcoming' | 'setup';
  progressPercent: number | null;
  targetEur: number | null;
  remainingEur: number | null;
  estimatedDateLabel: string | null;
  route: AppRoute;
  actionLabel: string;
}

export interface PracticalRecommendation {
  id: string;
  priority: 'alta' | 'media' | 'positiva';
  title: string;
  description: string;
  metricTag?: string;
  route: AppRoute;
  actionLabel: string;
}

export interface CalculatorSyncStatus {
  hasCalculatorMismatch: boolean;
  mismatchSummary: string | null;
}

export interface FinancialControlCenterModel {
  userUid: string | null;
  isAuthenticated: boolean;
  emailVerified: boolean;
  scenariosCount: number;
  sources: DataSourceAvailability;
  calculatorSync: CalculatorSyncStatus;
  netWorth: NetWorthMetric;
  accumulatedSavings: AccumulatedSavingsMetric;
  homeSavingsGoal: HomeSavingsGoalMetric;
  goalProgress: GoalProgressMetric;
  mortgageCapacity: MortgageCapacityMetric;
  estimatedMonthlyPayment: EstimatedMonthlyPaymentMetric;
  plannedPurchaseCosts: PlannedPurchaseCostsMetric;
  savingsEvolution: SavingsEvolutionData;
  milestones: FinancialMilestone[];
  recommendations: PracticalRecommendation[];
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function safeNonNegative(n: number | null | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function isPurchasePlanUserEdited(
  plan: PurchasePlanInputs | null | undefined,
  snapshots: PurchasePlanSavingsSnapshot[] = []
): boolean {
  if (!plan) return false;
  return Boolean(
    plan.wizardCompleted ||
      plan.createdAt !== plan.updatedAt ||
      plan.completedTaskIds.length > 0 ||
      snapshots.length > 0
  );
}

export function isHomebuyerWorkspaceUserEdited(
  workspace: HomebuyerWorkspaceState | null | undefined,
  override?: boolean
): boolean {
  if (typeof override === 'boolean') return override;
  if (!workspace) return false;

  if (
    workspace.savedProperties.length > 0 ||
    workspace.completedTaskIds.length > 0 ||
    Object.keys(workspace.stageNotes || {}).length > 0
  ) {
    return true;
  }

  const def = createInitialHomebuyerWorkspace();
  if (
    workspace.bankOffers.length !== def.bankOffers.length ||
    workspace.bankOffers[0]?.id !== def.bankOffers[0]?.id ||
    workspace.bankOffers[0]?.fixedRatePercent !== def.bankOffers[0]?.fixedRatePercent
  ) {
    return true;
  }

  const b = workspace.buyer;
  const p = workspace.activeProperty;
  const db = def.buyer;
  const dp = def.activeProperty;

  return (
    b.monthlyNetHouseholdIncome !== db.monthlyNetHouseholdIncome ||
    b.availableSavings !== db.availableSavings ||
    b.otherMonthlyDebts !== db.otherMonthlyDebts ||
    b.monthlyLivingExpenses !== db.monthlyLivingExpenses ||
    b.buyerProfile !== db.buyerProfile ||
    b.buyersCount !== db.buyersCount ||
    p.price !== dp.price ||
    p.community !== dp.community ||
    p.propertyType !== dp.propertyType ||
    p.desiredFinancingPercent !== dp.desiredFinancingPercent ||
    p.fixedRatePercent !== dp.fixedRatePercent ||
    p.durationYears !== dp.durationYears ||
    p.renovationBudget !== dp.renovationBudget
  );
}

function estimateMonthsToReach(
  currentEur: number,
  targetEur: number,
  monthlyContributionEur: number,
  annualYieldPercent: number
): number | null {
  if (currentEur >= targetEur) return 0;
  if (monthlyContributionEur <= 0 && (currentEur <= 0 || annualYieldPercent <= 0)) {
    return null;
  }
  const rMonth = clampNumber(annualYieldPercent, 0, 25) / 100 / 12;
  let balance = Math.max(0, currentEur);
  for (let m = 1; m <= 600; m++) {
    balance = balance * (1 + rMonth) + Math.max(0, monthlyContributionEur);
    if (balance >= targetEur) return m;
  }
  return null;
}

function buildProjectionSeries(
  initialSavingsEur: number,
  monthlyContributionEur: number,
  annualYieldPercent: number,
  horizonMonths = 36
): EvolutionProjectionPoint[] {
  const safeMonths = clampNumber(Math.round(horizonMonths), 12, 60);
  const rMonth = clampNumber(annualYieldPercent, 0, 25) / 100 / 12;
  const start = Math.max(0, initialSavingsEur);
  const contrib = Math.max(0, monthlyContributionEur);
  const points: EvolutionProjectionPoint[] = [];

  let balance = start;
  let contributed = start;

  for (let m = 0; m <= safeMonths; m++) {
    points.push({
      month: m,
      label: m === 0 ? 'Hoy' : `Mes ${m}`,
      projectedBalanceEur: round2(balance),
      contributedOnlyEur: round2(contributed),
    });
    balance = balance * (1 + rMonth) + contrib;
    contributed += contrib;
  }

  return points;
}

function computeMaxPrincipalFromPayment(
  monthlyPayment: number,
  annualInterestRatePercent: number,
  durationYears: number
): number {
  const pmt = Math.max(0, monthlyPayment);
  const years = clampNumber(Math.round(durationYears), 1, 40);
  const n = years * 12;
  if (pmt <= 0 || n <= 0) return 0;

  const r = clampNumber(annualInterestRatePercent, 0, 25) / 100 / 12;
  if (r === 0) return round2(pmt * n);

  const factor = Math.pow(1 + r, n);
  return round2(pmt * ((factor - 1) / (r * factor)));
}

export function buildFinancialControlCenter(
  input: ControlCenterInput
): FinancialControlCenterModel {
  const {
    finanToolState,
    purchasePlan = null,
    purchasePlanSnapshots = [],
    personalFinance = null,
    hasPremiumAccess,
    homebuyerWorkspace = null,
    hasKitAccess,
    scenariosCount = 0,
    userUid = null,
    isAuthenticated,
    emailVerified,
    hasHomebuyerUserEditsOverride,
  } = input;

  const hasCalculatorData = Boolean(finanToolState.hasUserEditedData);
  const hasPurchasePlanData = isPurchasePlanUserEdited(
    purchasePlan,
    purchasePlanSnapshots
  );
  const pfSummary =
    hasPremiumAccess && personalFinance
      ? calculateDashboardSummary(
          personalFinance.profile,
          personalFinance.transactions
        )
      : null;
  const hasPersonalFinanceData = Boolean(
    pfSummary?.hasUserData ||
      (hasPremiumAccess &&
        personalFinance &&
        (personalFinance.goals.length > 0 ||
          personalFinance.snapshots.length > 0))
  );
  const hasHomebuyerKitData =
    hasKitAccess &&
    isHomebuyerWorkspaceUserEdited(
      homebuyerWorkspace,
      hasHomebuyerUserEditsOverride
    );

  const activeSources: DataSourceModule[] = [];
  if (hasPersonalFinanceData) activeSources.push('Finanzas Personales');
  if (hasPurchasePlanData) activeSources.push('Mi Plan de Compra');
  if (hasHomebuyerKitData) activeSources.push('Homebuyer Kit');
  if (hasCalculatorData) activeSources.push('Calculadoras');

  const hasAnyUserData = activeSources.length > 0;

  // Derived module outputs ONLY when user actually has data in that module
  const planCalc =
    hasPurchasePlanData && purchasePlan
      ? calculatePurchasePlan(purchasePlan)
      : null;
  const kitAnalysis =
    hasHomebuyerKitData && homebuyerWorkspace
      ? analyzePropertyPurchase(
          homebuyerWorkspace.activeProperty,
          homebuyerWorkspace.buyer
        )
      : null;
  const calcMortgage = hasCalculatorData
    ? calculateMortgageAffordability(finanToolState.mortgage)
    : null;
  const calcCosts = hasCalculatorData
    ? calculatePurchaseCosts(finanToolState.purchaseCosts)
    : null;
  const calcSavings = hasCalculatorData
    ? calculateSavingsSimulation(finanToolState.savings)
    : null;

  // Calculator mismatch check (only relevant if user uses calculators)
  const calcPriceMismatch =
    Math.abs(
      finanToolState.mortgage.propertyPrice -
        finanToolState.purchaseCosts.propertyPrice
    ) >= 1;
  const calcRateMismatch = calcCosts
    ? Math.abs(
        finanToolState.mortgage.estimatedExpenseRate -
          calcCosts.effectiveCostPercentage
      ) >= 0.25
    : false;
  const calcTargetMismatch = calcMortgage
    ? Math.abs(finanToolState.savings.targetAmount - calcMortgage.totalCashNeeded) >=
      100
    : false;
  const hasCalculatorMismatch =
    hasCalculatorData && (calcPriceMismatch || calcRateMismatch || calcTargetMismatch);

  // -------------------------------------------------------------------------
  // 1. PATRIMONIO NETO (only real assets - real debts; never invented!)
  // -------------------------------------------------------------------------
  const hasRealBalanceSheet = Boolean(
    hasPersonalFinanceData &&
      pfSummary &&
      (pfSummary.totalAssets > 0 ||
        pfSummary.totalDebt > 0 ||
        (personalFinance?.snapshots.length ?? 0) > 0)
  );

  const netWorth: NetWorthMetric = hasRealBalanceSheet && pfSummary
    ? {
        available: true,
        valueEur: round2(pfSummary.netWorth),
        totalAssetsEur: round2(pfSummary.totalAssets),
        totalDebtEur: round2(pfSummary.totalDebt),
        liquidCashEur: round2(pfSummary.liquidCash),
        investmentsEur: round2(pfSummary.investments),
        realEstateEur: round2(pfSummary.realEstateAssets),
        otherAssetsEur: round2(pfSummary.otherAssets),
        kind: 'calculated',
        sourceLabel: 'Finanzas Personales',
        missingReason: null,
        actionRoute: 'finanzas',
        actionLabel: 'Actualizar patrimonio',
      }
    : {
        available: false,
        valueEur: null,
        totalAssetsEur: null,
        totalDebtEur: null,
        liquidCashEur: null,
        investmentsEur: null,
        realEstateEur: null,
        otherAssetsEur: null,
        kind: 'calculated',
        sourceLabel: null,
        missingReason: hasPremiumAccess
          ? 'Aún no has declarado tus activos y deudas en Finanzas Personales. Añádelos para calcular tu patrimonio neto real sin estimaciones ficticias.'
          : 'El cálculo completo de patrimonio neto (liquidez, inversiones, inmuebles menos deudas) requiere declarar tu balance en Finanzas Premium.',
        actionRoute: hasPremiumAccess ? 'finanzas' : 'precios',
        actionLabel: hasPremiumAccess ? 'Completar balance' : 'Ver Finanzas Premium',
      };

  // -------------------------------------------------------------------------
  // 2. AHORRO ACUMULADO & CASHFLOW REAL
  // -------------------------------------------------------------------------
  let savingsSource: DataSourceModule | null = null;
  let totalSavingsEur: number | null = null;
  let housingLiquidEur: number | null = null;
  let investmentsEur: number | null = null;
  let monthlyIncomeEur: number | null = null;
  let monthlyExpensesEur: number | null = null;
  let monthlySavingsCapacityEur: number | null = null;
  let plannedMonthlySavingsEur: number | null = null;
  let emergencyFundMonths: number | null = null;

  if (
    hasPersonalFinanceData &&
    pfSummary &&
    (pfSummary.liquidCash > 0 || pfSummary.investments > 0)
  ) {
    savingsSource = 'Finanzas Personales';
    totalSavingsEur = round2(pfSummary.liquidCash + pfSummary.investments);
    housingLiquidEur = round2(pfSummary.liquidCash);
    investmentsEur = round2(pfSummary.investments);
  } else if (hasPurchasePlanData && purchasePlan) {
    savingsSource = 'Mi Plan de Compra';
    totalSavingsEur = round2(safeNonNegative(purchasePlan.currentSavings));
    housingLiquidEur = totalSavingsEur;
  } else if (hasHomebuyerKitData && homebuyerWorkspace) {
    savingsSource = 'Homebuyer Kit';
    totalSavingsEur = round2(
      safeNonNegative(homebuyerWorkspace.buyer.availableSavings)
    );
    housingLiquidEur = totalSavingsEur;
  } else if (hasCalculatorData) {
    savingsSource = 'Calculadoras';
    const mortSav = safeNonNegative(finanToolState.mortgage.availableSavings);
    const simSav = safeNonNegative(finanToolState.savings.currentSavings);
    totalSavingsEur = round2(mortSav > 0 ? mortSav : simSav);
    housingLiquidEur = totalSavingsEur;
  }

  // Monthly income, expenses & savings rate priority
  if (hasPersonalFinanceData && pfSummary && pfSummary.monthlyIncome > 0) {
    monthlyIncomeEur = round2(pfSummary.monthlyIncome);
    if (pfSummary.totalMonthlyExpenses > 0) {
      monthlyExpensesEur = round2(pfSummary.totalMonthlyExpenses);
      monthlySavingsCapacityEur = round2(pfSummary.monthlySavingsCapacity);
      if (housingLiquidEur !== null) {
        emergencyFundMonths = round2(
          housingLiquidEur / pfSummary.totalMonthlyExpenses
        );
      }
    }
  } else if (
    hasPurchasePlanData &&
    purchasePlan &&
    purchasePlan.monthlyNetHouseholdIncome > 0
  ) {
    monthlyIncomeEur = round2(purchasePlan.monthlyNetHouseholdIncome);
    if (purchasePlan.monthlyHabitualExpenses > 0) {
      monthlyExpensesEur = round2(purchasePlan.monthlyHabitualExpenses);
      monthlySavingsCapacityEur = round2(
        purchasePlan.monthlyNetHouseholdIncome -
          purchasePlan.monthlyHabitualExpenses
      );
      if (housingLiquidEur !== null) {
        emergencyFundMonths = round2(
          housingLiquidEur / purchasePlan.monthlyHabitualExpenses
        );
      }
    }
  } else if (
    hasHomebuyerKitData &&
    homebuyerWorkspace &&
    homebuyerWorkspace.buyer.monthlyNetHouseholdIncome > 0
  ) {
    monthlyIncomeEur = round2(homebuyerWorkspace.buyer.monthlyNetHouseholdIncome);
    const kitExpenses =
      safeNonNegative(homebuyerWorkspace.buyer.monthlyLivingExpenses) +
      safeNonNegative(homebuyerWorkspace.buyer.otherMonthlyDebts);
    if (kitExpenses > 0) {
      monthlyExpensesEur = round2(kitExpenses);
      monthlySavingsCapacityEur = round2(
        homebuyerWorkspace.buyer.monthlyNetHouseholdIncome - kitExpenses
      );
      if (housingLiquidEur !== null) {
        emergencyFundMonths = round2(housingLiquidEur / kitExpenses);
      }
    }
  } else if (
    hasCalculatorData &&
    finanToolState.mortgage.monthlyNetIncome > 0
  ) {
    monthlyIncomeEur = round2(finanToolState.mortgage.monthlyNetIncome);
  }

  if (hasPurchasePlanData && purchasePlan) {
    plannedMonthlySavingsEur = round2(
      safeNonNegative(purchasePlan.plannedMonthlySavings)
    );
  } else if (hasCalculatorData) {
    plannedMonthlySavingsEur = round2(
      safeNonNegative(finanToolState.savings.monthlySavings)
    );
  } else if (monthlySavingsCapacityEur !== null && monthlySavingsCapacityEur > 0) {
    plannedMonthlySavingsEur = monthlySavingsCapacityEur;
  }

  const accumulatedSavings: AccumulatedSavingsMetric =
    totalSavingsEur !== null && savingsSource
      ? {
          available: true,
          totalSavingsEur,
          housingLiquidEur,
          investmentsEur,
          monthlyIncomeEur,
          monthlyExpensesEur,
          monthlySavingsCapacityEur,
          plannedMonthlySavingsEur,
          emergencyFundMonths,
          kind: 'user_input',
          sourceLabel: savingsSource,
          missingReason: null,
          actionRoute:
            savingsSource === 'Finanzas Personales'
              ? 'finanzas'
              : savingsSource === 'Mi Plan de Compra'
                ? 'plan'
                : savingsSource === 'Homebuyer Kit'
                  ? 'kit'
                  : 'ahorro',
          actionLabel: 'Actualizar ahorros',
        }
      : {
          available: false,
          totalSavingsEur: null,
          housingLiquidEur: null,
          investmentsEur: null,
          monthlyIncomeEur,
          monthlyExpensesEur,
          monthlySavingsCapacityEur,
          plannedMonthlySavingsEur,
          emergencyFundMonths: null,
          kind: 'user_input',
          sourceLabel: null,
          missingReason:
            'Todavía no has introducido tu ahorro disponible. Completa tu plan de compra o el simulador de ahorro para empezar.',
          actionRoute: 'plan',
          actionLabel: 'Introducir mi ahorro',
        };

  // -------------------------------------------------------------------------
  // 3. OBJETIVO DE AHORRO PARA COMPRAR VIVIENDA
  // -------------------------------------------------------------------------
  const pfHomeGoal =
    hasPersonalFinanceData && personalFinance
      ? personalFinance.goals.find((g) => g.type === 'home') ?? null
      : null;

  let homeSavingsGoal: HomeSavingsGoalMetric;
  if (hasPurchasePlanData && purchasePlan && planCalc) {
    homeSavingsGoal = {
      available: true,
      targetAmountEur: round2(planCalc.totalCashNeeded),
      targetPropertyPriceEur: round2(purchasePlan.targetPropertyPrice),
      downPaymentEur: round2(planCalc.estimatedDownPayment),
      closingCostsEur: round2(planCalc.closingCosts.totalClosingCosts),
      financingPercent: round2(planCalc.effectiveFinancingPercent),
      community: purchasePlan.community,
      propertyType: purchasePlan.propertyType,
      targetDate: purchasePlan.targetPurchaseDate,
      kind: 'calculated',
      sourceLabel: 'Mi Plan de Compra',
      missingReason: null,
      actionRoute: 'plan',
      actionLabel: 'Ajustar plan de compra',
    };
  } else if (hasHomebuyerKitData && homebuyerWorkspace && kitAnalysis) {
    homeSavingsGoal = {
      available: true,
      targetAmountEur: round2(kitAnalysis.totalCashNeeded),
      targetPropertyPriceEur: round2(homebuyerWorkspace.activeProperty.price),
      downPaymentEur: round2(kitAnalysis.downPayment),
      closingCostsEur: round2(kitAnalysis.closingCosts.totalClosingCosts),
      financingPercent: round2(kitAnalysis.ltvPercent),
      community: homebuyerWorkspace.activeProperty.community,
      propertyType: homebuyerWorkspace.activeProperty.propertyType,
      targetDate: null,
      kind: 'calculated',
      sourceLabel: 'Homebuyer Kit',
      missingReason: null,
      actionRoute: 'kit',
      actionLabel: 'Abrir análisis de vivienda',
    };
  } else if (hasCalculatorData && calcMortgage && calcCosts) {
    const downPayment = round2(calcMortgage.requiredDownPayment);
    const costsEur = round2(calcCosts.totalPurchaseCosts);
    homeSavingsGoal = {
      available: true,
      targetAmountEur: round2(downPayment + costsEur),
      targetPropertyPriceEur: round2(finanToolState.mortgage.propertyPrice),
      downPaymentEur: downPayment,
      closingCostsEur: costsEur,
      financingPercent: round2(finanToolState.mortgage.financingPercentage),
      community: finanToolState.purchaseCosts.community,
      propertyType: finanToolState.purchaseCosts.propertyType,
      targetDate: finanToolState.savings.targetDate,
      kind: 'calculated',
      sourceLabel: 'Calculadoras',
      missingReason: null,
      actionRoute: 'hipoteca',
      actionLabel: 'Editar objetivo en Hipoteca',
    };
  } else if (pfHomeGoal && pfHomeGoal.targetAmount > 0) {
    homeSavingsGoal = {
      available: true,
      targetAmountEur: round2(pfHomeGoal.targetAmount),
      targetPropertyPriceEur: null,
      downPaymentEur: null,
      closingCostsEur: null,
      financingPercent: null,
      community: null,
      propertyType: null,
      targetDate: null,
      kind: 'user_input',
      sourceLabel: 'Finanzas Personales',
      missingReason: null,
      actionRoute: 'finanzas',
      actionLabel: 'Ver objetivo de vivienda',
    };
  } else {
    homeSavingsGoal = {
      available: false,
      targetAmountEur: null,
      targetPropertyPriceEur: null,
      downPaymentEur: null,
      closingCostsEur: null,
      financingPercent: null,
      community: null,
      propertyType: null,
      targetDate: null,
      kind: 'calculated',
      sourceLabel: null,
      missingReason:
        'Define el precio aproximado de tu vivienda y tu comunidad autónoma para calcular la entrada y los impuestos necesarios.',
      actionRoute: 'plan',
      actionLabel: 'Definir objetivo de compra',
    };
  }

  // -------------------------------------------------------------------------
  // 4. PORCENTAJE DE OBJETIVO CONSEGUIDO
  // -------------------------------------------------------------------------
  let allocatedForHousingGoalEur: number | null = null;
  if (hasPurchasePlanData && purchasePlan) {
    allocatedForHousingGoalEur = round2(
      safeNonNegative(purchasePlan.currentSavings)
    );
  } else if (hasHomebuyerKitData && homebuyerWorkspace) {
    allocatedForHousingGoalEur = round2(
      safeNonNegative(homebuyerWorkspace.buyer.availableSavings)
    );
  } else if (pfHomeGoal && pfHomeGoal.currentAllocated > 0) {
    allocatedForHousingGoalEur = round2(pfHomeGoal.currentAllocated);
  } else if (housingLiquidEur !== null) {
    allocatedForHousingGoalEur = housingLiquidEur;
  } else if (totalSavingsEur !== null) {
    allocatedForHousingGoalEur = totalSavingsEur;
  }

  const yieldUsedPercent =
    hasPurchasePlanData && purchasePlan
      ? safeNonNegative(purchasePlan.annualSavingsYieldPercent)
      : hasCalculatorData
        ? safeNonNegative(finanToolState.savings.annualInterestRate)
        : 0;

  let goalProgress: GoalProgressMetric;
  if (
    homeSavingsGoal.available &&
    homeSavingsGoal.targetAmountEur !== null &&
    homeSavingsGoal.targetAmountEur > 0 &&
    allocatedForHousingGoalEur !== null
  ) {
    const rawPct =
      (allocatedForHousingGoalEur / homeSavingsGoal.targetAmountEur) * 100;
    const remainingEur = round2(
      Math.max(0, homeSavingsGoal.targetAmountEur - allocatedForHousingGoalEur)
    );
    const surplusEur = round2(
      Math.max(0, allocatedForHousingGoalEur - homeSavingsGoal.targetAmountEur)
    );

    const monthlyRateContribution = plannedMonthlySavingsEur ?? 0;
    const monthsToGoal =
      planCalc !== null
        ? planCalc.monthsToGoal
        : calcSavings !== null &&
            Math.abs(
              finanToolState.savings.targetAmount -
                homeSavingsGoal.targetAmountEur
            ) < 100
          ? calcSavings.monthsToTarget
          : estimateMonthsToReach(
              allocatedForHousingGoalEur,
              homeSavingsGoal.targetAmountEur,
              monthlyRateContribution,
              yieldUsedPercent
            );

    let estimatedCompletionLabel: string | null = null;
    if (remainingEur === 0) {
      estimatedCompletionLabel = 'Objetivo cubierto con tu ahorro actual';
    } else if (monthsToGoal !== null) {
      estimatedCompletionLabel = formatMonthOffsetDate(monthsToGoal);
    } else {
      estimatedCompletionLabel =
        'Define un ahorro mensual positivo para estimar la fecha';
    }

    let requiredMonthlyForTargetDateEur: number | null = null;
    if (planCalc !== null) {
      requiredMonthlyForTargetDateEur = round2(
        planCalc.requiredMonthlySavingsForTargetDate
      );
    } else if (homeSavingsGoal.targetDate) {
      const mTarget = monthsBetweenNowAndYearMonth(homeSavingsGoal.targetDate);
      if (mTarget > 0) {
        requiredMonthlyForTargetDateEur = round2(remainingEur / mTarget);
      }
    }

    goalProgress = {
      available: true,
      percentAchieved: round2(rawPct),
      clampedPercent: round2(clampNumber(rawPct, 0, 100)),
      allocatedSavingsEur: allocatedForHousingGoalEur,
      remainingEur,
      surplusEur,
      monthsToGoal,
      estimatedCompletionLabel,
      requiredMonthlyForTargetDateEur,
      kind: 'calculated',
      missingReason: null,
    };
  } else {
    goalProgress = {
      available: false,
      percentAchieved: null,
      clampedPercent: 0,
      allocatedSavingsEur: allocatedForHousingGoalEur,
      remainingEur: null,
      surplusEur: null,
      monthsToGoal: null,
      estimatedCompletionLabel: null,
      requiredMonthlyForTargetDateEur: null,
      kind: 'calculated',
      missingReason: !homeSavingsGoal.available
        ? 'Falta definir tu objetivo de vivienda para medir el porcentaje conseguido.'
        : 'Introduce tu ahorro disponible para calcular cuánto del objetivo ya tienes cubierto.',
    };
  }

  // -------------------------------------------------------------------------
  // 5. CAPACIDAD HIPOTECARIA ESTIMADA
  // -------------------------------------------------------------------------
  const existingDebtEur =
    hasPersonalFinanceData && pfSummary
      ? round2(pfSummary.monthlyDebtPayments)
      : hasHomebuyerKitData && homebuyerWorkspace
        ? round2(safeNonNegative(homebuyerWorkspace.buyer.otherMonthlyDebts))
        : hasCalculatorData
          ? round2(safeNonNegative(finanToolState.mortgage.existingMonthlyDebt))
          : 0;

  const assumedDtiPercent = hasCalculatorData
    ? clampNumber(finanToolState.mortgage.maxDtiRatio, 10, 50)
    : 35;

  const assumedInterestRatePercent =
    hasPurchasePlanData && purchasePlan
      ? purchasePlan.annualInterestRate
      : hasHomebuyerKitData && homebuyerWorkspace
        ? homebuyerWorkspace.activeProperty.mortgageModality === 'variable'
          ? homebuyerWorkspace.activeProperty.euriborPercent +
            homebuyerWorkspace.activeProperty.variableSpreadPercent
          : homebuyerWorkspace.activeProperty.fixedRatePercent
        : hasCalculatorData
          ? finanToolState.mortgage.annualInterestRate
          : DEFAULT_ASSUMED_INTEREST_RATE;

  const assumedDurationYears =
    hasPurchasePlanData && purchasePlan
      ? purchasePlan.durationYears
      : hasHomebuyerKitData && homebuyerWorkspace
        ? homebuyerWorkspace.activeProperty.durationYears
        : hasCalculatorData
          ? finanToolState.mortgage.durationYears
          : DEFAULT_ASSUMED_DURATION_YEARS;

  const assumedFinancingPercent =
    homeSavingsGoal.financingPercent !== null
      ? homeSavingsGoal.financingPercent
      : 80;

  const capacitySource: DataSourceModule | null =
    hasPersonalFinanceData && pfSummary && pfSummary.monthlyIncome > 0
      ? 'Finanzas Personales'
      : hasPurchasePlanData &&
          purchasePlan &&
          purchasePlan.monthlyNetHouseholdIncome > 0
        ? 'Mi Plan de Compra'
        : hasHomebuyerKitData &&
            homebuyerWorkspace &&
            homebuyerWorkspace.buyer.monthlyNetHouseholdIncome > 0
          ? 'Homebuyer Kit'
          : hasCalculatorData && finanToolState.mortgage.monthlyNetIncome > 0
            ? 'Calculadoras'
            : null;

  let mortgageCapacity: MortgageCapacityMetric;
  if (monthlyIncomeEur !== null && monthlyIncomeEur > 0 && capacitySource) {
    const maxAffordableMonthlyPaymentEur = round2(
      Math.max(0, monthlyIncomeEur * (assumedDtiPercent / 100) - existingDebtEur)
    );
    const maxMortgagePrincipalEur = computeMaxPrincipalFromPayment(
      maxAffordableMonthlyPaymentEur,
      assumedInterestRatePercent,
      assumedDurationYears
    );
    const finRatio = clampNumber(assumedFinancingPercent, 1, 100) / 100;
    const maxPropertyByIncomeEur = round2(maxMortgagePrincipalEur / finRatio);

    let maxPropertyBySavingsEur: number | null = null;
    if (allocatedForHousingGoalEur !== null) {
      const expenseRatio =
        homeSavingsGoal.available &&
        homeSavingsGoal.targetPropertyPriceEur &&
        homeSavingsGoal.targetPropertyPriceEur > 0 &&
        homeSavingsGoal.closingCostsEur !== null
          ? homeSavingsGoal.closingCostsEur /
            homeSavingsGoal.targetPropertyPriceEur
          : hasCalculatorData
            ? finanToolState.mortgage.estimatedExpenseRate / 100
            : 0.1;
      const totalCashShare = 1 - finRatio + expenseRatio;
      if (totalCashShare > 0) {
        maxPropertyBySavingsEur = round2(
          allocatedForHousingGoalEur / totalCashShare
        );
      }
    }

    const recommendedMaxPropertyPriceEur =
      maxPropertyBySavingsEur !== null
        ? round2(Math.min(maxPropertyByIncomeEur, maxPropertyBySavingsEur))
        : maxPropertyByIncomeEur;

    let limitingFactor: 'income' | 'savings' | 'balanced' = 'income';
    if (maxPropertyBySavingsEur !== null) {
      const diff = Math.abs(maxPropertyByIncomeEur - maxPropertyBySavingsEur);
      if (diff <= 5000) limitingFactor = 'balanced';
      else if (maxPropertyBySavingsEur < maxPropertyByIncomeEur) {
        limitingFactor = 'savings';
      }
    }

    mortgageCapacity = {
      available: true,
      maxAffordableMonthlyPaymentEur,
      maxMortgagePrincipalEur,
      maxPropertyByIncomeEur,
      maxPropertyBySavingsEur,
      recommendedMaxPropertyPriceEur,
      limitingFactor,
      assumedDtiPercent,
      assumedInterestRatePercent,
      assumedDurationYears,
      assumedFinancingPercent,
      existingMonthlyDebtEur: existingDebtEur,
      kind: 'estimate',
      sourceLabel: capacitySource,
      missingReason: null,
    };
  } else {
    mortgageCapacity = {
      available: false,
      maxAffordableMonthlyPaymentEur: null,
      maxMortgagePrincipalEur: null,
      maxPropertyByIncomeEur: null,
      maxPropertyBySavingsEur: null,
      recommendedMaxPropertyPriceEur: null,
      limitingFactor: null,
      assumedDtiPercent,
      assumedInterestRatePercent,
      assumedDurationYears,
      assumedFinancingPercent,
      existingMonthlyDebtEur: existingDebtEur,
      kind: 'estimate',
      sourceLabel: null,
      missingReason:
        'Introduce tus ingresos netos mensuales (en Mi Plan de Compra, Hipoteca o Finanzas) para estimar tu capacidad máxima de endeudamiento.',
    };
  }

  // -------------------------------------------------------------------------
  // 6. CUOTA MENSUAL ESTIMADA
  // -------------------------------------------------------------------------
  let estimatedMonthlyPayment: EstimatedMonthlyPaymentMetric;
  if (hasPurchasePlanData && planCalc && purchasePlan) {
    const dti =
      monthlyIncomeEur && monthlyIncomeEur > 0
        ? round2(
            ((planCalc.estimatedMonthlyMortgagePayment + existingDebtEur) /
              monthlyIncomeEur) *
              100
          )
        : planCalc.incomeEffortPercent;
    const effortStatus =
      dti === null
        ? 'unknown'
        : dti <= 30
          ? 'healthy'
          : dti <= 35
            ? 'caution'
            : 'stretched';
    estimatedMonthlyPayment = {
      available: true,
      monthlyPaymentEur: round2(planCalc.estimatedMonthlyMortgagePayment),
      stressMonthlyPaymentEur: round2(planCalc.stressMonthlyMortgagePayment),
      loanAmountEur: round2(planCalc.loanAmount),
      interestRatePercent: purchasePlan.annualInterestRate,
      durationYears: purchasePlan.durationYears,
      dtiPercent: dti !== null ? round2(dti) : null,
      effortStatus,
      kind: 'calculated',
      sourceLabel: 'Mi Plan de Compra',
      missingReason: null,
    };
  } else if (hasHomebuyerKitData && kitAnalysis && homebuyerWorkspace) {
    const rateUsed =
      homebuyerWorkspace.activeProperty.mortgageModality === 'variable'
        ? homebuyerWorkspace.activeProperty.euriborPercent +
          homebuyerWorkspace.activeProperty.variableSpreadPercent
        : homebuyerWorkspace.activeProperty.fixedRatePercent;
    const stressRate = rateUsed + 1.5;
    const stressPayment = computeFrenchMonthlyPayment(
      kitAnalysis.loanAmount,
      stressRate,
      homebuyerWorkspace.activeProperty.durationYears
    );
    const dti =
      monthlyIncomeEur && monthlyIncomeEur > 0
        ? round2(
            ((kitAnalysis.initialMonthlyMortgagePayment + existingDebtEur) /
              monthlyIncomeEur) *
              100
          )
        : round2(kitAnalysis.dtiTotalDebtPercent);
    const effortStatus =
      dti <= 30 ? 'healthy' : dti <= 35 ? 'caution' : 'stretched';
    estimatedMonthlyPayment = {
      available: true,
      monthlyPaymentEur: round2(kitAnalysis.initialMonthlyMortgagePayment),
      stressMonthlyPaymentEur: round2(stressPayment),
      loanAmountEur: round2(kitAnalysis.loanAmount),
      interestRatePercent: round2(rateUsed),
      durationYears: homebuyerWorkspace.activeProperty.durationYears,
      dtiPercent: dti,
      effortStatus,
      kind: 'calculated',
      sourceLabel: 'Homebuyer Kit',
      missingReason: null,
    };
  } else if (hasCalculatorData && calcMortgage) {
    const stressPayment = computeFrenchMonthlyPayment(
      calcMortgage.loanAmount,
      finanToolState.mortgage.annualInterestRate + 1.5,
      finanToolState.mortgage.durationYears
    );
    const dti =
      monthlyIncomeEur && monthlyIncomeEur > 0
        ? round2(
            ((calcMortgage.monthlyPayment + existingDebtEur) /
              monthlyIncomeEur) *
              100
          )
        : calcMortgage.actualDtiRatio !== null
          ? round2(calcMortgage.actualDtiRatio)
          : null;
    const effortStatus =
      dti === null
        ? 'unknown'
        : dti <= 30
          ? 'healthy'
          : dti <= 35
            ? 'caution'
            : 'stretched';
    estimatedMonthlyPayment = {
      available: true,
      monthlyPaymentEur: round2(calcMortgage.monthlyPayment),
      stressMonthlyPaymentEur: round2(stressPayment),
      loanAmountEur: round2(calcMortgage.loanAmount),
      interestRatePercent: finanToolState.mortgage.annualInterestRate,
      durationYears: finanToolState.mortgage.durationYears,
      dtiPercent: dti,
      effortStatus,
      kind: 'calculated',
      sourceLabel: 'Calculadoras',
      missingReason: null,
    };
  } else {
    estimatedMonthlyPayment = {
      available: false,
      monthlyPaymentEur: null,
      stressMonthlyPaymentEur: null,
      loanAmountEur: null,
      interestRatePercent: null,
      durationYears: null,
      dtiPercent: null,
      effortStatus: 'unknown',
      kind: 'calculated',
      sourceLabel: null,
      missingReason:
        'Configura una vivienda objetivo o simula una hipoteca para conocer tu cuota mensual estimada y su esfuerzo sobre ingresos.',
    };
  }

  // -------------------------------------------------------------------------
  // 7. GASTOS DE COMPRA PREVISTOS
  // -------------------------------------------------------------------------
  let plannedPurchaseCosts: PlannedPurchaseCostsMetric;
  if (hasPurchasePlanData && planCalc && purchasePlan) {
    const cc = planCalc.closingCosts;
    plannedPurchaseCosts = {
      available: true,
      totalCostsEur: round2(cc.totalClosingCosts),
      effectiveCostPercent: round2(cc.effectiveCostPercent),
      taxLabel: cc.primaryTaxLabel,
      taxAmountEur: round2(cc.primaryTaxAmount),
      secondaryTaxLabel: cc.secondaryTaxLabel,
      secondaryTaxAmountEur: round2(cc.secondaryTaxAmount),
      adminFeesEur: round2(cc.totalAdminFees),
      community: purchasePlan.community,
      propertyType: purchasePlan.propertyType,
      kind: 'estimate',
      sourceLabel: 'Mi Plan de Compra',
      missingReason: null,
    };
  } else if (hasHomebuyerKitData && kitAnalysis && homebuyerWorkspace) {
    const cc = kitAnalysis.closingCosts;
    plannedPurchaseCosts = {
      available: true,
      totalCostsEur: round2(cc.totalClosingCosts),
      effectiveCostPercent: round2(cc.effectiveCostPercent),
      taxLabel: cc.primaryTaxLabel,
      taxAmountEur: round2(cc.primaryTaxAmount),
      secondaryTaxLabel: cc.secondaryTaxLabel,
      secondaryTaxAmountEur: round2(cc.secondaryTaxAmount),
      adminFeesEur: round2(cc.totalAdminFees),
      community: homebuyerWorkspace.activeProperty.community,
      propertyType: homebuyerWorkspace.activeProperty.propertyType,
      kind: 'estimate',
      sourceLabel: 'Homebuyer Kit',
      missingReason: null,
    };
  } else if (hasCalculatorData && calcCosts) {
    plannedPurchaseCosts = {
      available: true,
      totalCostsEur: round2(calcCosts.totalPurchaseCosts),
      effectiveCostPercent: round2(calcCosts.effectiveCostPercentage),
      taxLabel: calcCosts.primaryTaxLabel,
      taxAmountEur: round2(calcCosts.primaryTaxAmount),
      secondaryTaxLabel: calcCosts.secondaryTaxLabel,
      secondaryTaxAmountEur: round2(calcCosts.secondaryTaxAmount),
      adminFeesEur: round2(calcCosts.totalAdminFees),
      community: finanToolState.purchaseCosts.community,
      propertyType: finanToolState.purchaseCosts.propertyType,
      kind: 'estimate',
      sourceLabel: 'Calculadoras',
      missingReason: null,
    };
  } else {
    plannedPurchaseCosts = {
      available: false,
      totalCostsEur: null,
      effectiveCostPercent: null,
      taxLabel: null,
      taxAmountEur: null,
      secondaryTaxLabel: null,
      secondaryTaxAmountEur: null,
      adminFeesEur: null,
      community: null,
      propertyType: null,
      kind: 'estimate',
      sourceLabel: null,
      missingReason:
        'Indica precio, comunidad autónoma y tipo de inmueble (segunda mano u obra nueva) para desglosar impuestos, notaría, registro y tasación.',
    };
  }

  // -------------------------------------------------------------------------
  // 8. EVOLUCIÓN DEL AHORRO (Histórico real + Proyección estimada)
  // -------------------------------------------------------------------------
  const historyPoints: EvolutionHistoryPoint[] = [];
  if (hasPersonalFinanceData && personalFinance && personalFinance.snapshots.length > 0) {
    const sorted = [...personalFinance.snapshots].sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    for (const s of sorted) {
      historyPoints.push({
        label: s.month,
        amountEur: round2(s.liquidCash + s.investments),
        netWorthEur: round2(s.netWorth),
        source: 'snapshots_finanzas',
      });
    }
  } else if (hasPurchasePlanData && purchasePlanSnapshots.length > 0) {
    const sorted = [...purchasePlanSnapshots].sort((a, b) =>
      a.monthLabel.localeCompare(b.monthLabel)
    );
    for (const s of sorted) {
      historyPoints.push({
        label: s.monthLabel,
        amountEur: round2(s.amountEur),
        source: 'snapshots_plan',
        note: s.note,
      });
    }
  }

  const canProjectSavings =
    allocatedForHousingGoalEur !== null &&
    ((plannedMonthlySavingsEur ?? 0) > 0 || allocatedForHousingGoalEur > 0);
  const monthlyContribForChart = plannedMonthlySavingsEur ?? 0;

  const projectionPoints: EvolutionProjectionPoint[] = canProjectSavings
    ? buildProjectionSeries(
        allocatedForHousingGoalEur ?? 0,
        monthlyContribForChart,
        yieldUsedPercent,
        36
      )
    : [];

  const evolutionMode: SavingsEvolutionData['mode'] =
    historyPoints.length > 0 && projectionPoints.length > 1
      ? 'both'
      : historyPoints.length > 0
        ? 'history_only'
        : projectionPoints.length > 1
          ? 'projection_only'
          : 'empty';

  const savingsEvolution: SavingsEvolutionData = {
    mode: evolutionMode,
    historyPoints,
    projectionPoints,
    targetAmountEur: homeSavingsGoal.targetAmountEur,
    monthlyContributionUsedEur: canProjectSavings ? monthlyContribForChart : null,
    annualYieldAssumedPercent: canProjectSavings ? yieldUsedPercent : null,
    emptyReason:
      evolutionMode === 'empty'
        ? 'Registra tu ahorro inicial y aportación mensual (o guarda fotos mensuales) para visualizar la evolución real y proyectada de tu capital.'
        : null,
  };

  // -------------------------------------------------------------------------
  // 9. PRÓXIMOS HITOS FINANCIEROS
  // -------------------------------------------------------------------------
  const milestones: FinancialMilestone[] = [];

  if (
    monthlyExpensesEur !== null &&
    monthlyExpensesEur > 0 &&
    housingLiquidEur !== null
  ) {
    const emergency3mTarget = round2(monthlyExpensesEur * 3);
    const emergencyPct = clampNumber(
      (housingLiquidEur / emergency3mTarget) * 100,
      0,
      100
    );
    const remainingEmerg = round2(
      Math.max(0, emergency3mTarget - housingLiquidEur)
    );
    milestones.push({
      id: 'milestone-emergency-3m',
      title: 'Colchón mínimo de emergencia (3 meses de gastos)',
      detail:
        remainingEmerg === 0
          ? `Cubierto con ${formatEUR(housingLiquidEur)} en liquidez frente a un mínimo de ${formatEUR(emergency3mTarget)}.`
          : `Faltan ${formatEUR(remainingEmerg)} de liquidez para cubrir 3 meses básicos antes de comprometer todo en la compra.`,
      category: 'liquidez',
      status: remainingEmerg === 0 ? 'completed' : 'in_progress',
      progressPercent: round2(emergencyPct),
      targetEur: emergency3mTarget,
      remainingEur: remainingEmerg,
      estimatedDateLabel:
        remainingEmerg === 0
          ? 'Completado'
          : plannedMonthlySavingsEur && plannedMonthlySavingsEur > 0
            ? formatMonthOffsetDate(
                Math.ceil(remainingEmerg / plannedMonthlySavingsEur)
              )
            : null,
      route: hasPersonalFinanceData ? 'finanzas' : 'plan',
      actionLabel: 'Revisar liquidez',
    });
  }

  if (
    homeSavingsGoal.available &&
    homeSavingsGoal.targetAmountEur !== null &&
    homeSavingsGoal.targetAmountEur > 0 &&
    allocatedForHousingGoalEur !== null
  ) {
    const totalTarget = homeSavingsGoal.targetAmountEur;
    const checkpoints = [
      { ratio: 0.5, label: '50 % del capital necesario para comprar' },
      { ratio: 1.0, label: '100 % de entrada y gastos de compra cubiertos' },
    ];
    for (const cp of checkpoints) {
      const targetEur = round2(totalTarget * cp.ratio);
      const remainingEur = round2(
        Math.max(0, targetEur - allocatedForHousingGoalEur)
      );
      const pct = round2(
        clampNumber((allocatedForHousingGoalEur / targetEur) * 100, 0, 100)
      );
      const months =
        remainingEur === 0
          ? 0
          : estimateMonthsToReach(
              allocatedForHousingGoalEur,
              targetEur,
              plannedMonthlySavingsEur ?? 0,
              yieldUsedPercent
            );
      milestones.push({
        id: `milestone-housing-${cp.ratio * 100}`,
        title: cp.label,
        detail:
          remainingEur === 0
            ? `Meta de ${formatEUR(targetEur)} superada con tus ahorros actuales.`
            : `Te faltan ${formatEUR(remainingEur)} para alcanzar ${formatEUR(targetEur)}.`,
        category: 'ahorro_vivienda',
        status: remainingEur === 0 ? 'completed' : 'in_progress',
        progressPercent: pct,
        targetEur,
        remainingEur,
        estimatedDateLabel:
          remainingEur === 0
            ? 'Completado'
            : months !== null
              ? formatMonthOffsetDate(months)
              : null,
        route: hasPurchasePlanData ? 'plan' : 'ahorro',
        actionLabel: hasPurchasePlanData
          ? 'Ir a Mi plan de compra'
          : 'Ajustar ahorro',
      });
    }
  }

  // Pending task from Purchase Plan
  if (hasPurchasePlanData && planCalc) {
    const nextTask = planCalc.tasks.find((t) => !t.completed);
    if (nextTask) {
      milestones.push({
        id: `milestone-task-${nextTask.id}`,
        title: `Siguiente paso del plan: ${nextTask.title}`,
        detail: nextTask.description,
        category: 'tramite',
        status: 'upcoming',
        progressPercent: null,
        targetEur: null,
        remainingEur: null,
        estimatedDateLabel:
          nextTask.priority === 'alta' ? 'Prioridad alta' : 'Siguiente fase',
        route: 'plan',
        actionLabel: 'Abrir hoja de ruta',
      });
    }
  }

  // High interest debt milestone from Personal Finance
  if (hasPersonalFinanceData && personalFinance) {
    const highRateDebt = [...personalFinance.profile.debts]
      .filter((d) => d.balance > 0 && d.annualInterestRate >= 6)
      .sort((a, b) => b.annualInterestRate - a.annualInterestRate)[0];
    if (highRateDebt) {
      milestones.push({
        id: `milestone-debt-${highRateDebt.id}`,
        title: `Liquidar deuda de alto interés (${highRateDebt.name})`,
        detail: `Saldo de ${formatEUR(highRateDebt.balance)} al ${formatPercentES(highRateDebt.annualInterestRate, 2)} TIN (${formatEUR(highRateDebt.monthlyPayment)}/mes) que reduce tu capacidad hipotecaria.`,
        category: 'deuda',
        status: 'upcoming',
        progressPercent: null,
        targetEur: round2(highRateDebt.balance),
        remainingEur: round2(highRateDebt.balance),
        estimatedDateLabel: 'Impacto alto en DTI',
        route: 'finanzas',
        actionLabel: 'Simular amortización',
      });
    }
  }

  // Starter milestones when user lacks data
  if (!hasAnyUserData || milestones.length === 0) {
    if (!accumulatedSavings.available) {
      milestones.push({
        id: 'setup-savings-income',
        title: '1. Registra tus ingresos y ahorro actual',
        detail:
          'Sin inventar cifras: indica cuánto ahorras hoy y tu capacidad mensual para proyectar tu fecha real de compra.',
        category: 'perfil',
        status: 'setup',
        progressPercent: null,
        targetEur: null,
        remainingEur: null,
        estimatedDateLabel: '2 min',
        route: 'plan',
        actionLabel: 'Completar perfil',
      });
    }
    if (!homeSavingsGoal.available) {
      milestones.push({
        id: 'setup-housing-goal',
        title: '2. Fija una vivienda objetivo y comunidad autónoma',
        detail:
          'Calcula al instante ITP/IVA+AJD, notaría, registro y entrada necesaria según tu comunidad.',
        category: 'perfil',
        status: 'setup',
        progressPercent: null,
        targetEur: null,
        remainingEur: null,
        estimatedDateLabel: '2 min',
        route: 'plan',
        actionLabel: 'Definir objetivo',
      });
    }
    if (!netWorth.available) {
      milestones.push({
        id: 'setup-net-worth',
        title: '3. Centraliza activos, deudas e histórico mensual',
        detail:
          'Si quieres calcular patrimonio neto completo y guardar fotos mensuales reales, conecta Finanzas Personales.',
        category: 'perfil',
        status: 'setup',
        progressPercent: null,
        targetEur: null,
        remainingEur: null,
        estimatedDateLabel: 'Opcional',
        route: hasPremiumAccess ? 'finanzas' : 'precios',
        actionLabel: hasPremiumAccess ? 'Ir a Finanzas' : 'Ver Premium',
      });
    }
  }

  // -------------------------------------------------------------------------
  // 10. RECOMENDACIONES PRÁCTICAS BASADAS EN DATOS INTRODUCIDOS
  // -------------------------------------------------------------------------
  const recommendations: PracticalRecommendation[] = [];

  if (hasCalculatorMismatch) {
    recommendations.push({
      id: 'rec-sync-calculators',
      priority: 'alta',
      title: 'Sincroniza tus simuladores para evitar descuadres',
      description:
        'El precio o porcentaje de gastos entre Hipoteca, Gastos y Ahorro no coincide. Unifica los supuestos con un clic para obtener cifras coherentes.',
      route: 'hipoteca',
      actionLabel: 'Revisar hipoteca',
    });
  }

  if (
    goalProgress.available &&
    goalProgress.remainingEur !== null &&
    goalProgress.remainingEur > 0 &&
    goalProgress.requiredMonthlyForTargetDateEur !== null &&
    plannedMonthlySavingsEur !== null &&
    goalProgress.requiredMonthlyForTargetDateEur > plannedMonthlySavingsEur + 25
  ) {
    const extraPerMonth = round2(
      goalProgress.requiredMonthlyForTargetDateEur - plannedMonthlySavingsEur
    );
    recommendations.push({
      id: 'rec-close-monthly-gap',
      priority: 'alta',
      title: `Aumenta el ahorro en ${formatEUR(extraPerMonth, 0)}/mes o amplía plazo`,
      description: `Con tu aportación actual (${formatEUR(plannedMonthlySavingsEur, 0)}/mes) faltarían ${formatEUR(goalProgress.remainingEur)} para llegar en la fecha objetivo (${homeSavingsGoal.targetDate}). Necesitas ${formatEUR(goalProgress.requiredMonthlyForTargetDateEur, 0)}/mes o ajustar precio/financiación.`,
      metricTag: `Déficit ${formatEUR(extraPerMonth, 0)}/mes`,
      route: hasPurchasePlanData ? 'plan' : 'ahorro',
      actionLabel: 'Ajustar ritmo o fecha',
    });
  }

  if (
    estimatedMonthlyPayment.available &&
    estimatedMonthlyPayment.dtiPercent !== null &&
    estimatedMonthlyPayment.dtiPercent > 35
  ) {
    recommendations.push({
      id: 'rec-dti-alert',
      priority: 'alta',
      title: `Esfuerzo de cuota elevado (${formatPercentES(estimatedMonthlyPayment.dtiPercent, 1)} DTI)`,
      description:
        mortgageCapacity.maxPropertyByIncomeEur !== null
          ? `Supera el umbral prudencial del 35 % bancario. Para mantener la cuota dentro del límite, busca viviendas en torno a ${formatEUR(mortgageCapacity.maxPropertyByIncomeEur)} o aporta mayor entrada.`
          : 'La cuota supera el 35 % de tus ingresos netos, lo que dificulta la aprobación hipotecaria estándar.',
      metricTag: `Objetivo <= 35 %`,
      route: 'hipoteca',
      actionLabel: 'Recalcular límite',
    });
  }

  if (
    homeSavingsGoal.available &&
    homeSavingsGoal.targetAmountEur !== null &&
    allocatedForHousingGoalEur !== null &&
    monthlyExpensesEur !== null &&
    monthlyExpensesEur > 0
  ) {
    const postPurchaseCash = round2(
      allocatedForHousingGoalEur - homeSavingsGoal.targetAmountEur
    );
    if (postPurchaseCash >= 0 && postPurchaseCash < monthlyExpensesEur * 3) {
      recommendations.push({
        id: 'rec-post-purchase-buffer',
        priority: 'media',
        title: 'Reserva un colchón adicional tras la firma',
        description: `Tras pagar entrada y gastos quedarían ${formatEUR(postPurchaseCash)} de margen, por debajo de 3 meses de gastos (${formatEUR(monthlyExpensesEur * 3)}). Conviene acumular algo más antes de entregar arras.`,
        metricTag: `Colchón poscompra ${formatEUR(postPurchaseCash)}`,
        route: hasPurchasePlanData ? 'plan' : 'ahorro',
        actionLabel: 'Planificar colchón',
      });
    }
  }

  if (
    hasPersonalFinanceData &&
    pfSummary &&
    pfSummary.totalDebt > 0 &&
    personalFinance &&
    personalFinance.profile.debts.some((d) => d.annualInterestRate >= 6)
  ) {
    const topDebt = [...personalFinance.profile.debts].sort(
      (a, b) => b.annualInterestRate - a.annualInterestRate
    )[0];
    recommendations.push({
      id: 'rec-expensive-debt',
      priority: 'alta',
      title: `Prioriza reducir «${topDebt.name}» (${formatPercentES(topDebt.annualInterestRate, 1)} TIN)`,
      description: `Cada cuota de ${formatEUR(topDebt.monthlyPayment)}/mes resta capacidad hipotecaria directa y cuesta más que la rentabilidad libre de riesgo de cuentas remuneradas.`,
      metricTag: `${formatEUR(topDebt.balance)} deuda`,
      route: 'finanzas',
      actionLabel: 'Simular amortización',
    });
  }

  if (
    hasAnyUserData &&
    historyPoints.length === 0 &&
    (hasPersonalFinanceData || hasPurchasePlanData)
  ) {
    recommendations.push({
      id: 'rec-record-snapshot',
      priority: 'media',
      title: 'Guarda tu primera foto mensual real',
      description:
        'Registrar un punto mensual te permite comparar tu progreso real frente a la proyección teórica sin depender solo de estimaciones.',
      route: hasPersonalFinanceData ? 'finanzas' : 'plan',
      actionLabel: 'Registrar mes actual',
    });
  }

  if (
    goalProgress.available &&
    goalProgress.remainingEur === 0 &&
    estimatedMonthlyPayment.available &&
    (estimatedMonthlyPayment.dtiPercent === null ||
      estimatedMonthlyPayment.dtiPercent <= 35)
  ) {
    recommendations.push({
      id: 'rec-ready-to-compare',
      priority: 'positiva',
      title: 'Tu liquidez y ratio de esfuerzo están alineados para comparar ofertas',
      description:
        'Ya cubres la entrada y gastos previstos con una cuota asumible. Contrasta 2 o 3 viviendas y calcula la TAE real con vinculaciones antes de firmar arras.',
      metricTag: 'Capacidad validada',
      route: hasKitAccess ? 'kit' : 'comparador',
      actionLabel: hasKitAccess ? 'Abrir Homebuyer Kit' : 'Comparar escenarios',
    });
  }

  // Missing areas guidance
  const missingProfileAreas: DataSourceAvailability['missingProfileAreas'] = [];
  if (!accumulatedSavings.available) {
    missingProfileAreas.push({
      id: 'missing-savings',
      title: 'Ahorro e ingresos del hogar',
      description:
        'Necesarios para calcular tu capacidad hipotecaria, tasa de esfuerzo y horizonte real de compra.',
      route: 'plan',
      ctaLabel: 'Completar en Mi plan',
    });
  }
  if (!homeSavingsGoal.available) {
    missingProfileAreas.push({
      id: 'missing-goal',
      title: 'Objetivo de vivienda y comunidad autónoma',
      description:
        'Necesario para estimar entrada, ITP/IVA/AJD, notaría, registro y porcentaje alcanzado.',
      route: 'plan',
      ctaLabel: 'Definir vivienda objetivo',
    });
  }
  if (!netWorth.available) {
    missingProfileAreas.push({
      id: 'missing-networth',
      title: 'Balance patrimonial (activos y deudas)',
      description: hasPremiumAccess
        ? 'Añade liquidez, inversiones, inmuebles o préstamos en Finanzas Personales para ver tu patrimonio neto real.'
        : 'Disponible en Finanzas Premium para consolidar liquidez, inversiones, inmuebles y deudas.',
      route: hasPremiumAccess ? 'finanzas' : 'precios',
      ctaLabel: hasPremiumAccess ? 'Abrir Finanzas' : 'Ver Finanzas Premium',
    });
  }

  if (recommendations.length === 0 && !hasAnyUserData) {
    recommendations.push({
      id: 'rec-start-profile',
      priority: 'media',
      title: 'Empieza introduciendo tu ahorro actual y la vivienda que buscas',
      description:
        'En menos de dos minutos obtendrás tu presupuesto máximo orientativo, impuestos por comunidad autónoma y el plan mensual necesario.',
      route: 'plan',
      actionLabel: 'Configurar mi plan de compra',
    });
  }

  return {
    userUid,
    isAuthenticated,
    emailVerified,
    scenariosCount,
    sources: {
      hasCalculatorData,
      hasPurchasePlanData,
      hasPersonalFinanceData,
      hasHomebuyerKitData,
      hasAnyUserData,
      activeSources,
      missingProfileAreas,
    },
    calculatorSync: {
      hasCalculatorMismatch,
      mismatchSummary: hasCalculatorMismatch
        ? `Precio en Hipoteca (${formatEUR(finanToolState.mortgage.propertyPrice)}) o gastos (${formatPercentES(finanToolState.mortgage.estimatedExpenseRate, 2)}) difieren de Gastos (${formatEUR(finanToolState.purchaseCosts.propertyPrice)}) o del objetivo de ahorro.`
        : null,
    },
    netWorth,
    accumulatedSavings,
    homeSavingsGoal,
    goalProgress,
    mortgageCapacity,
    estimatedMonthlyPayment,
    plannedPurchaseCosts,
    savingsEvolution,
    milestones,
    recommendations,
  };
}
