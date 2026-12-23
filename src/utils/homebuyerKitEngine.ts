import {
  type AutonomousCommunity,
  type PropertyType,
} from './finance.ts';
import {
  estimateClosingCosts,
  type ClosingCostsBreakdown,
  type ClosingCostsOverrides,
} from './regionalTaxes.ts';

export type PropertyCondition = 'obra_nueva' | 'buen_estado' | 'a_reformar';
export type BuyerProfileType =
  | 'primera_vivienda'
  | 'joven_menor_35'
  | 'familia_numerosa'
  | 'inversion_segunda';
export type MortgageModality = 'fixed' | 'variable' | 'mixed';

export interface HomebuyerPropertyInput {
  id: string;
  name: string;
  community: AutonomousCommunity;
  municipality: string;
  propertyType: PropertyType;
  condition: PropertyCondition;
  price: number;
  areaSqm: number;
  bedrooms: number;
  renovationBudget: number;
  realEstateCommissionEur: number;
  desiredFinancingPercent: number;
  mortgageModality: MortgageModality;
  fixedRatePercent: number;
  euriborPercent: number;
  variableSpreadPercent: number;
  mixedFixedYears: number;
  durationYears: number;
  monthlyCommunityFee: number;
  annualIbiEur: number;
  annualHomeInsuranceEur: number;
  taxOverrides?: ClosingCostsOverrides;
}

export interface HomebuyerFinancialProfile {
  buyerProfile: BuyerProfileType;
  buyersCount: 1 | 2;
  monthlyNetHouseholdIncome: number;
  availableSavings: number;
  otherMonthlyDebts: number;
  monthlyLivingExpenses: number;
}

export interface BankMortgageOffer {
  id: string;
  bankName: string;
  modality: MortgageModality;
  fixedRatePercent: number;
  euriborPercent: number;
  variableSpreadPercent: number;
  mixedFixedYears: number;
  durationYears: number;
  openingFeePercent: number;
  annualLinkedProductsCostEur: number;
  earlyRepaymentFeePercent: number;
}

export interface HomebuyerStageNoteMap {
  [stageId: string]: string;
}

export interface HomebuyerWorkspaceState {
  buyer: HomebuyerFinancialProfile;
  activeProperty: HomebuyerPropertyInput;
  savedProperties: HomebuyerPropertyInput[];
  bankOffers: BankMortgageOffer[];
  completedTaskIds: string[];
  stageNotes: HomebuyerStageNoteMap;
  earlyRepaymentAmount: number;
  earlyRepaymentAtYear: number;
  updatedAt: string;
}

function clamp(n: number, min = 0): number {
  return Number.isFinite(n) ? Math.max(min, n) : min;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function frenchMonthlyPayment(
  principal: number,
  annualRatePercent: number,
  months: number
): number {
  const p = clamp(principal);
  const n = Math.max(1, Math.round(months));
  const r = Math.max(0, annualRatePercent) / 100 / 12;
  if (p === 0) return 0;
  if (r === 0) return p / n;
  return (p * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
}

// ---------------------------------------------------------------------------
// A. Complete Property Analyzer
// ---------------------------------------------------------------------------

export interface PropertyAnalysisResult {
  property: HomebuyerPropertyInput;
  pricePerSqm: number;
  closingCosts: ClosingCostsBreakdown;
  loanAmount: number;
  ltvPercent: number;
  downPayment: number;
  totalCashNeeded: number;
  remainingLiquidityAfterPurchase: number;
  cashGap: number;
  initialMonthlyMortgagePayment: number;
  postFixedMonthlyMortgagePayment: number;
  estimatedMonthlyMaintenance: number;
  totalMonthlyHousingOutflow: number;
  dtiMortgageOnlyPercent: number;
  dtiTotalDebtPercent: number;
  totalMortgageInterest: number;
  totalOperationCost: number;
}

export interface AdvancedMortgageResult {
  modality: MortgageModality;
  loanAmount: number;
  durationYears: number;
  initialMonthlyPayment: number;
  subsequentMonthlyPayment: number;
  totalInterest: number;
  totalPaidToBank: number;
  effectiveAnnualRateApproxPercent: number;
  remainingBalanceAtYear5: number;
  remainingBalanceAtYear10: number;
  remainingBalanceAtYear15: number;
}

export function simulateAdvancedMortgage(params: {
  loanAmount: number;
  modality: MortgageModality;
  fixedRatePercent: number;
  euriborPercent: number;
  variableSpreadPercent: number;
  mixedFixedYears: number;
  durationYears: number;
  openingFeePercent?: number;
  annualLinkedProductsCostEur?: number;
}): AdvancedMortgageResult {
  const principal = clamp(params.loanAmount);
  const years = Math.max(1, Math.min(40, Math.round(params.durationYears)));
  const totalMonths = years * 12;
  const variableRate = Math.max(
    0,
    params.euriborPercent + params.variableSpreadPercent
  );

  const initialRate =
    params.modality === 'variable'
      ? variableRate
      : Math.max(0, params.fixedRatePercent);
  const fixedMonths =
    params.modality === 'fixed'
      ? totalMonths
      : params.modality === 'variable'
        ? 0
        : Math.min(totalMonths, Math.max(1, Math.round(params.mixedFixedYears)) * 12);

  let balance = principal;
  let totalInterest = 0;
  let initialPayment = 0;
  let subsequentPayment = 0;
  let bal5 = 0;
  let bal10 = 0;
  let bal15 = 0;

  let currentPayment = frenchMonthlyPayment(principal, initialRate, totalMonths);
  initialPayment = currentPayment;
  subsequentPayment = currentPayment;

  for (let m = 1; m <= totalMonths; m++) {
    const inFixedPhase = m <= fixedMonths;
    if (params.modality === 'mixed' && m === fixedMonths + 1 && balance > 0) {
      currentPayment = frenchMonthlyPayment(
        balance,
        variableRate,
        totalMonths - fixedMonths
      );
      subsequentPayment = currentPayment;
    }

    const r = (inFixedPhase ? initialRate : variableRate) / 100 / 12;
    const interest = balance * r;
    const principalPaid = Math.min(balance, Math.max(0, currentPayment - interest));
    balance = Math.max(0, balance - principalPaid);
    totalInterest += interest;

    if (m === 60) bal5 = balance;
    if (m === 120) bal10 = balance;
    if (m === 180) bal15 = balance;
  }

  const openingFee = principal * (clamp(params.openingFeePercent ?? 0) / 100);
  const linkedCost = clamp(params.annualLinkedProductsCostEur ?? 0) * years;
  const totalPaidToBank = principal + totalInterest + openingFee + linkedCost;

  const avgAnnualCostPercent =
    principal > 0 ? ((totalInterest + openingFee + linkedCost) / principal / years) * 100 : 0;

  return {
    modality: params.modality,
    loanAmount: round2(principal),
    durationYears: years,
    initialMonthlyPayment: round2(initialPayment),
    subsequentMonthlyPayment: round2(subsequentPayment),
    totalInterest: round2(totalInterest),
    totalPaidToBank: round2(totalPaidToBank),
    effectiveAnnualRateApproxPercent: round2(avgAnnualCostPercent * 1.9),
    remainingBalanceAtYear5: round2(bal5),
    remainingBalanceAtYear10: round2(bal10),
    remainingBalanceAtYear15: round2(bal15),
  };
}

export function analyzePropertyPurchase(
  property: HomebuyerPropertyInput,
  buyer: HomebuyerFinancialProfile
): PropertyAnalysisResult {
  const price = clamp(property.price);
  const area = clamp(property.areaSqm);
  const pricePerSqm = area > 0 ? round2(price / area) : 0;

  const closingCosts = estimateClosingCosts(
    price,
    property.community,
    property.propertyType,
    property.taxOverrides
  );

  const ltvPercent = Math.min(100, clamp(property.desiredFinancingPercent));
  const loanAmount = round2(price * (ltvPercent / 100));
  const downPayment = round2(price - loanAmount);
  const renovation = clamp(property.renovationBudget);
  const realEstateCommission = clamp(property.realEstateCommissionEur);

  const totalCashNeeded = round2(
    downPayment + closingCosts.totalClosingCosts + renovation + realEstateCommission
  );
  const remainingLiquidityAfterPurchase = round2(
    clamp(buyer.availableSavings) - totalCashNeeded
  );
  const cashGap = round2(Math.max(0, totalCashNeeded - clamp(buyer.availableSavings)));

  const mortgage = simulateAdvancedMortgage({
    loanAmount,
    modality: property.mortgageModality,
    fixedRatePercent: property.fixedRatePercent,
    euriborPercent: property.euriborPercent,
    variableSpreadPercent: property.variableSpreadPercent,
    mixedFixedYears: property.mixedFixedYears,
    durationYears: property.durationYears,
  });

  const estimatedMonthlyMaintenance = round2(
    clamp(property.monthlyCommunityFee) +
      clamp(property.annualIbiEur) / 12 +
      clamp(property.annualHomeInsuranceEur) / 12
  );
  const totalMonthlyHousingOutflow = round2(
    mortgage.initialMonthlyPayment + estimatedMonthlyMaintenance
  );

  const income = clamp(buyer.monthlyNetHouseholdIncome);
  const dtiMortgageOnlyPercent =
    income > 0 ? round2((mortgage.initialMonthlyPayment / income) * 100) : 0;
  const dtiTotalDebtPercent =
    income > 0
      ? round2(
          ((mortgage.initialMonthlyPayment + clamp(buyer.otherMonthlyDebts)) / income) * 100
        )
      : 0;

  const totalOperationCost = round2(
    price +
      closingCosts.totalClosingCosts +
      renovation +
      realEstateCommission +
      mortgage.totalInterest
  );

  return {
    property,
    pricePerSqm,
    closingCosts,
    loanAmount,
    ltvPercent: round2(ltvPercent),
    downPayment,
    totalCashNeeded,
    remainingLiquidityAfterPurchase,
    cashGap,
    initialMonthlyMortgagePayment: mortgage.initialMonthlyPayment,
    postFixedMonthlyMortgagePayment: mortgage.subsequentMonthlyPayment,
    estimatedMonthlyMaintenance,
    totalMonthlyHousingOutflow,
    dtiMortgageOnlyPercent,
    dtiTotalDebtPercent,
    totalMortgageInterest: mortgage.totalInterest,
    totalOperationCost,
  };
}

// ---------------------------------------------------------------------------
// B. Early Repayment & Interest Rate Stress Tests
// ---------------------------------------------------------------------------

export interface EarlyRepaymentComparison {
  lumpSum: number;
  atYear: number;
  balanceBeforeRepayment: number;
  baselineTotalInterest: number;
  reducePayment: {
    newMonthlyPayment: number;
    monthlySavings: number;
    totalInterest: number;
    interestSaved: number;
  };
  reduceTerm: {
    monthlyPayment: number;
    monthsEliminated: number;
    yearsEliminated: number;
    totalInterest: number;
    interestSaved: number;
  };
}

export function simulateEarlyRepayment(params: {
  loanAmount: number;
  annualRatePercent: number;
  durationYears: number;
  lumpSum: number;
  atYear: number;
}): EarlyRepaymentComparison {
  const principal = clamp(params.loanAmount);
  const totalMonths = Math.max(12, Math.round(params.durationYears * 12));
  const r = Math.max(0, params.annualRatePercent) / 100 / 12;
  const basePayment = frenchMonthlyPayment(principal, params.annualRatePercent, totalMonths);
  const targetMonth = Math.min(totalMonths - 1, Math.max(1, Math.round(params.atYear * 12)));

  // Baseline interest + balance at targetMonth
  let balBase = principal;
  let interestBase = 0;
  let interestUpToTarget = 0;
  let balanceAtTarget = principal;

  for (let m = 1; m <= totalMonths; m++) {
    const intr = balBase * r;
    const paidP = Math.min(balBase, Math.max(0, basePayment - intr));
    balBase = Math.max(0, balBase - paidP);
    interestBase += intr;
    if (m === targetMonth) {
      balanceAtTarget = balBase;
      interestUpToTarget = interestBase;
    }
  }

  const effectiveLump = Math.min(balanceAtTarget, clamp(params.lumpSum));
  const reducedBal = Math.max(0, balanceAtTarget - effectiveLump);
  const remainingMonths = totalMonths - targetMonth;

  // Strategy 1: Reduce monthly payment, keep term
  const newPayment = frenchMonthlyPayment(
    reducedBal,
    params.annualRatePercent,
    remainingMonths
  );
  let balRP = reducedBal;
  let intrRP = interestUpToTarget;
  for (let m = 1; m <= remainingMonths && balRP > 0.01; m++) {
    const intr = balRP * r;
    const paidP = Math.min(balRP, Math.max(0, newPayment - intr));
    balRP = Math.max(0, balRP - paidP);
    intrRP += intr;
  }

  // Strategy 2: Keep monthly payment, reduce term
  let balRT = reducedBal;
  let intrRT = interestUpToTarget;
  let monthsUsedAfter = 0;
  while (balRT > 0.01 && monthsUsedAfter < remainingMonths) {
    monthsUsedAfter += 1;
    const intr = balRT * r;
    const paidP = Math.min(balRT, Math.max(0, basePayment - intr));
    if (paidP <= 0) break;
    balRT = Math.max(0, balRT - paidP);
    intrRT += intr;
  }
  const monthsEliminated = Math.max(0, remainingMonths - monthsUsedAfter);

  return {
    lumpSum: round2(effectiveLump),
    atYear: params.atYear,
    balanceBeforeRepayment: round2(balanceAtTarget),
    baselineTotalInterest: round2(interestBase),
    reducePayment: {
      newMonthlyPayment: round2(newPayment),
      monthlySavings: round2(Math.max(0, basePayment - newPayment)),
      totalInterest: round2(intrRP),
      interestSaved: round2(Math.max(0, interestBase - intrRP)),
    },
    reduceTerm: {
      monthlyPayment: round2(basePayment),
      monthsEliminated,
      yearsEliminated: round2(monthsEliminated / 12),
      totalInterest: round2(intrRT),
      interestSaved: round2(Math.max(0, interestBase - intrRT)),
    },
  };
}

export interface RateStressScenario {
  label: string;
  rateDeltaPercent: number;
  appliedRatePercent: number;
  monthlyPayment: number;
  deltaMonthlyEur: number;
  stressedDtiPercent: number;
  totalInterest: number;
}

export function simulateRateStressTest(params: {
  loanAmount: number;
  baseAnnualRatePercent: number;
  durationYears: number;
  monthlyNetIncome: number;
  otherMonthlyDebts: number;
}): RateStressScenario[] {
  const totalMonths = Math.max(12, Math.round(params.durationYears * 12));
  const basePay = frenchMonthlyPayment(
    params.loanAmount,
    params.baseAnnualRatePercent,
    totalMonths
  );

  return [0, 1, 2, 3].map((delta) => {
    const rate = Math.max(0, params.baseAnnualRatePercent + delta);
    const pay = frenchMonthlyPayment(params.loanAmount, rate, totalMonths);
    const totalInterest = Math.max(0, pay * totalMonths - params.loanAmount);
    const dti =
      params.monthlyNetIncome > 0
        ? ((pay + clamp(params.otherMonthlyDebts)) / params.monthlyNetIncome) * 100
        : 0;
    return {
      label: delta === 0 ? 'Escenario base' : `Subida de tipos +${delta} %`,
      rateDeltaPercent: delta,
      appliedRatePercent: round2(rate),
      monthlyPayment: round2(pay),
      deltaMonthlyEur: round2(pay - basePay),
      stressedDtiPercent: round2(dti),
      totalInterest: round2(totalInterest),
    };
  });
}

// ---------------------------------------------------------------------------
// C. Purchase Viability Analyzer (Metric-backed, no black-box score)
// ---------------------------------------------------------------------------

export interface ViabilityCriterion {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'critical';
  metric: string;
  explanation: string;
}

export interface PurchaseViabilityResult {
  verdict: 'viable' | 'tight' | 'high_risk';
  verdictTitle: string;
  verdictSummary: string;
  postPurchaseCushionMonths: number;
  recommendedMaxPropertyPrice: number;
  priceLimitedBy: 'cash' | 'income' | 'balanced';
  criteria: ViabilityCriterion[];
  risks: string[];
}

export function evaluatePurchaseViability(
  analysis: PropertyAnalysisResult,
  buyer: HomebuyerFinancialProfile
): PurchaseViabilityResult {
  const income = clamp(buyer.monthlyNetHouseholdIncome);
  const savings = clamp(buyer.availableSavings);
  const livingExpenses = clamp(buyer.monthlyLivingExpenses);
  const monthlyObligationsAfterPurchase =
    livingExpenses +
    analysis.totalMonthlyHousingOutflow +
    clamp(buyer.otherMonthlyDebts);

  const postPurchaseCushionMonths =
    monthlyObligationsAfterPurchase > 0
      ? round2(
          Math.max(0, analysis.remainingLiquidityAfterPurchase) /
            monthlyObligationsAfterPurchase
        )
      : 0;

  const effectiveCostRatio =
    analysis.property.price > 0
      ? analysis.closingCosts.totalClosingCosts / analysis.property.price
      : 0.1;
  const downPaymentRatio = 1 - analysis.ltvPercent / 100;
  // Reserve at least 3 months of basic cushion (approx 3 * livingExpenses or 6000 EUR min)
  const minSafetyReserve = Math.max(6000, livingExpenses * 3);
  const cashAvailableForPurchase = Math.max(
    0,
    savings - minSafetyReserve - clamp(analysis.property.renovationBudget) - clamp(analysis.property.realEstateCommissionEur)
  );
  const maxPriceByCash =
    downPaymentRatio + effectiveCostRatio > 0
      ? cashAvailableForPurchase / (downPaymentRatio + effectiveCostRatio)
      : 0;

  // Max monthly payment at 35% total DTI
  const maxAllowedMortgagePayment = Math.max(
    0,
    income * 0.35 - clamp(buyer.otherMonthlyDebts)
  );
  const effectiveRate =
    analysis.property.mortgageModality === 'variable'
      ? analysis.property.euriborPercent + analysis.property.variableSpreadPercent
      : analysis.property.fixedRatePercent;
  const months = Math.max(12, Math.round(analysis.property.durationYears * 12));
  const r = Math.max(0, effectiveRate) / 100 / 12;
  const maxLoanByIncome =
    r === 0
      ? maxAllowedMortgagePayment * months
      : (maxAllowedMortgagePayment * (Math.pow(1 + r, months) - 1)) /
        (r * Math.pow(1 + r, months));
  const maxPriceByIncome =
    analysis.ltvPercent > 0 ? maxLoanByIncome / (analysis.ltvPercent / 100) : maxPriceByCash;

  const recommendedMaxPropertyPrice = round2(
    Math.max(0, Math.min(maxPriceByCash, maxPriceByIncome))
  );
  const priceLimitedBy: 'cash' | 'income' | 'balanced' =
    Math.abs(maxPriceByCash - maxPriceByIncome) < 10000
      ? 'balanced'
      : maxPriceByCash < maxPriceByIncome
        ? 'cash'
        : 'income';

  const criteria: ViabilityCriterion[] = [
    {
      id: 'cash_coverage',
      label: 'Cobertura de entrada, impuestos y gastos',
      status:
        analysis.cashGap > 0
          ? 'critical'
          : analysis.remainingLiquidityAfterPurchase < minSafetyReserve
            ? 'warning'
            : 'ok',
      metric:
        analysis.cashGap > 0
          ? `Faltan ${Math.round(analysis.cashGap).toLocaleString('es-ES')} €`
          : `Sobran ${Math.round(analysis.remainingLiquidityAfterPurchase).toLocaleString('es-ES')} €`,
      explanation:
        analysis.cashGap > 0
          ? `Necesitas ${Math.round(analysis.totalCashNeeded).toLocaleString('es-ES')} € al contado y dispones de ${Math.round(savings).toLocaleString('es-ES')} €.`
          : analysis.remainingLiquidityAfterPurchase < minSafetyReserve
            ? `Cubres el desembolso inicial, pero te quedarías con menos de ${Math.round(minSafetyReserve).toLocaleString('es-ES')} € de colchón post-compra.`
            : 'Cubres entrada, impuestos y gastos manteniendo un colchón de seguridad tras firmar.',
    },
    {
      id: 'dti_effort',
      label: 'Ratio de esfuerzo hipotecario y deudas (DTI)',
      status:
        income <= 0
          ? 'critical'
          : analysis.dtiTotalDebtPercent <= 32
            ? 'ok'
            : analysis.dtiTotalDebtPercent <= 38
              ? 'warning'
              : 'critical',
      metric: `${analysis.dtiTotalDebtPercent.toFixed(1)} % de ingresos`,
      explanation:
        income <= 0
          ? 'Introduce los ingresos netos mensuales del hogar para evaluar el ratio de esfuerzo.'
          : analysis.dtiTotalDebtPercent <= 32
            ? 'Por debajo del límite prudencial habitual de la banca (30–35 %).'
            : analysis.dtiTotalDebtPercent <= 38
              ? 'En zona exigente (32–38 %): muchas entidades pedirán mayor entrada o solvencia adicional.'
              : 'Supera el 38 % de ingresos netos: riesgo alto de denegación bancaria o tensión mensual.',
    },
    {
      id: 'ltv_ratio',
      label: 'Porcentaje de financiación solicitado (LTV)',
      status:
        analysis.ltvPercent <= 80
          ? 'ok'
          : analysis.ltvPercent <= 90
            ? 'warning'
            : 'critical',
      metric: `${analysis.ltvPercent.toFixed(0)} % del precio`,
      explanation:
        analysis.ltvPercent <= 80
          ? 'Dentro del estándar bancario del 80 % sobre menor valor de tasación/compraventa.'
          : 'Por encima del 80 % suele requerir aval público, perfil joven bonificado o condiciones más caras.',
    },
    {
      id: 'cushion',
      label: 'Liquidez restante tras la compra',
      status:
        analysis.remainingLiquidityAfterPurchase <= 0
          ? 'critical'
          : postPurchaseCushionMonths >= 4
            ? 'ok'
            : 'warning',
      metric: `${postPurchaseCushionMonths.toFixed(1)} meses cubiertos`,
      explanation:
        analysis.remainingLiquidityAfterPurchase <= 0
          ? 'No quedaría margen líquido para mudanza, altas de suministros o imprevistos.'
          : postPurchaseCushionMonths >= 4
            ? 'Colchón post-firma sólido para afrontar mudanza, mobiliario e imprevistos.'
            : 'Colchón ajustado tras firmar (< 4 meses de gastos totales).',
    },
  ];

  const criticalCount = criteria.filter((c) => c.status === 'critical').length;
  const warningCount = criteria.filter((c) => c.status === 'warning').length;

  const verdict: 'viable' | 'tight' | 'high_risk' =
    criticalCount > 0 ? 'high_risk' : warningCount >= 2 ? 'tight' : 'viable';

  const verdictTitle =
    verdict === 'viable'
      ? 'Operación financieramente viable con tus datos actuales'
      : verdict === 'tight'
        ? 'Operación viable pero ajustada — revisa liquidez y condiciones'
        : 'Operación con riesgo elevado o déficit de liquidez/capacidad';

  const verdictSummary =
    verdict === 'viable'
      ? `Cubres el desembolso inicial de ${Math.round(analysis.totalCashNeeded).toLocaleString('es-ES')} €, mantienes ${Math.round(analysis.remainingLiquidityAfterPurchase).toLocaleString('es-ES')} € de reserva y tu esfuerzo total es del ${analysis.dtiTotalDebtPercent.toFixed(1)} %.`
      : verdict === 'tight'
        ? `La compra es abordable si negocias precio o condiciones, pero deja margen estrecho. Tu precio máximo cómodo estimado es ${Math.round(recommendedMaxPropertyPrice).toLocaleString('es-ES')} €.`
        : `Con tus números actuales existe una restricción crítica (${priceLimitedBy === 'cash' ? 'liquidez inicial' : 'cuota frente a ingresos'}). El precio máximo prudente calculado es ${Math.round(recommendedMaxPropertyPrice).toLocaleString('es-ES')} €.`;

  const risks: string[] = [];
  if (analysis.cashGap > 0) {
    risks.push(
      `Déficit de efectivo de ${Math.round(analysis.cashGap).toLocaleString('es-ES')} € para cubrir entrada, impuestos y gastos.`
    );
  }
  if (analysis.dtiTotalDebtPercent > 35) {
    risks.push(
      `El esfuerzo total (${analysis.dtiTotalDebtPercent.toFixed(1)} %) supera el criterio estándar del 35 % de ingresos netos.`
    );
  }
  if (analysis.property.mortgageModality !== 'fixed') {
    risks.push(
      'Hipoteca variable o mixta: una subida de +2 % en el Euríbor incrementaría sensiblemente tu cuota mensual.'
    );
  }
  if (analysis.property.condition === 'a_reformar' && analysis.property.renovationBudget < 15000) {
    risks.push(
      'Vivienda marcada "a reformar" con presupuesto de reforma bajo: conviene reservar al menos un 15 % adicional por desviaciones de obra.'
    );
  }
  if (analysis.ltvPercent > 80) {
    risks.push(
      `Financiación del ${analysis.ltvPercent.toFixed(0)} %: si la tasación sale por debajo del precio de compra, necesitarás más ahorro en efectivo.`
    );
  }

  return {
    verdict,
    verdictTitle,
    verdictSummary,
    postPurchaseCushionMonths,
    recommendedMaxPropertyPrice,
    priceLimitedBy,
    criteria,
    risks,
  };
}

// ---------------------------------------------------------------------------
// E. Interactive 9-Stage Buying Checklist
// ---------------------------------------------------------------------------

export interface BuyingStageTask {
  id: string;
  label: string;
  detail: string;
}

export interface BuyingStageDefinition {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  documents: string[];
  warnings: string[];
  tasks: BuyingStageTask[];
}

export const HOMEBUYER_9_STAGES: ReadonlyArray<BuyingStageDefinition> = [
  {
    id: 'stage_1_prep',
    number: 1,
    title: 'Preparación financiera',
    subtitle: 'Define presupuesto real, liquidez neta y solvencia antes de visitar.',
    documents: [
      'Últimas 3 nóminas y contrato laboral (o 2 últimos modelos trimestrales + renta si autónomo)',
      'Última declaración de la Renta (IRPF)',
      'Vida laboral actualizada y extractos bancarios de los últimos 6 meses',
      'Informe CIRBE del Banco de España si tienes préstamos o tarjetas',
    ],
    warnings: [
      'No destines el 100 % de tus ahorros a la entrada: guarda siempre un colchón post-firma para mudanza e imprevistos.',
      'Recuerda que los impuestos (ITP/IVA+AJD) y gastos no se financian con la hipoteca habitual.',
    ],
    tasks: [
      { id: 's1_t1', label: 'Calcular precio máximo prudente (liquidez + DTI ≤ 35 %)', detail: 'Valida con el Analizador de Viabilidad antes de reservar.' },
      { id: 's1_t2', label: 'Preparar dossier financiero completo en PDF', detail: 'Acelera la preaprobación bancaria y mejora tu poder negociador.' },
      { id: 's1_t3', label: 'Confirmar impuestos orientativos y bonificaciones de tu CCAA', detail: 'Verifica posibles reducciones por edad, vivienda habitual o discapacidad.' },
    ],
  },
  {
    id: 'stage_2_search',
    number: 2,
    title: 'Búsqueda de vivienda',
    subtitle: 'Filtra zonas, compara €/m² reales y evita visitas improductivas.',
    documents: [
      'Ficha técnica de anuncios guardados con precio, m² útiles y construidos',
      'Referencia catastral para consultar superficie y año de construcción en el Catastro',
    ],
    warnings: [
      'Distingue siempre m² construidos (con zonas comunes) de m² útiles reales.',
      'Pregunta desde el primer contacto si hay honorarios de agencia a cargo del comprador.',
    ],
    tasks: [
      { id: 's2_t1', label: 'Comparar al menos 3–5 viviendas reales en el Comparador', detail: 'Evalúa coste total de compra y mantenimiento mensual, no solo el precio anunciado.' },
      { id: 's2_t2', label: 'Comprobar zona a distintas horas (ruido, transporte, servicios)', detail: 'Visita de día laborable y de noche o fin de semana.' },
      { id: 's2_t3', label: 'Verificar IBI anual, cuota de comunidad y derramas previstas', detail: 'Un edificio con derrama próxima puede añadir miles de euros al coste real.' },
    ],
  },
  {
    id: 'stage_3_visit',
    number: 3,
    title: 'Visita y evaluación técnica',
    subtitle: 'Inspecciona estructura, instalaciones, luz y estado real del edificio.',
    documents: [
      'Certificado de Eficiencia Energética (obligatorio en venta)',
      'Últimas 2 actas de junta de propietarios e ITE / IEE del edificio',
      'Planos con cotas si existen reformas previas',
    ],
    warnings: [
      'Olor a pintura reciente o humedades tapadas pueden ocultar filtraciones graves.',
      'Comprueba orientación, presión de agua, cuadro eléctrico y estado de ventanas.',
    ],
    tasks: [
      { id: 's3_t1', label: 'Revisar humedades, grietas, bajantes y cuadro eléctrico', detail: 'Haz fotos y anota cada partida que requiera reforma.' },
      { id: 's3_t2', label: 'Confirmar ausencia de derramas aprobadas o pendientes', detail: 'Pide copia de las actas de la comunidad de los últimos 12 meses.' },
      { id: 's3_t3', label: 'Presupuestar reforma realista antes de ofertar', detail: 'Incluye un margen mínimo del 15 % para imprevistos de obra.' },
    ],
  },
  {
    id: 'stage_4_negotiation',
    number: 4,
    title: 'Negociación y oferta',
    subtitle: 'Presenta una oferta fundamentada con plazos y condiciones claros.',
    documents: [
      'Propuesta de oferta por escrito con validez temporal limitada',
      'Presupuesto orientativo de reforma (si se usa como argumento de rebaja)',
    ],
    warnings: [
      'No firmes reservas ambiguas sin leer si el dinero se pierde en caso de no conseguir hipoteca.',
      'Deja constancia por escrito de qué mobiliario o electrodomésticos quedan incluidos.',
    ],
    tasks: [
      { id: 's4_t1', label: 'Fijar precio máximo innegociable antes de ofertar', detail: 'Evita sobrepagar por presión emocional o urgencia comercial.' },
      { id: 's4_t2', label: 'Negociar plazo suficiente para tasación y FEIN (mín. 60–90 días)', detail: 'La ley hipotecaria exige 10 días naturales de reflexión tras la FEIN (14 en Cataluña).' },
      { id: 's4_t3', label: 'Aclarar reparto de gastos, muebles e inventario por escrito', detail: 'Evita malentendidos el día de entrega de llaves.' },
    ],
  },
  {
    id: 'stage_5_financing',
    number: 5,
    title: 'Financiación bancaria',
    subtitle: 'Compara al menos 3–4 bancos y analiza TAE real con vinculaciones.',
    documents: [
      'FEIN (Ficha Europea de Información Normalizada) vinculante',
      'FiAE (Ficha de Advertencias Estandarizadas)',
      'Informe de tasación homologada por el Banco de España',
    ],
    warnings: [
      'Compara siempre el coste total de la hipoteca incluyendo seguros bonificados frente a seguros externos.',
      'Revisa las comisiones por amortización anticipada parcial y total en la FEIN.',
    ],
    tasks: [
      { id: 's5_t1', label: 'Solicitar ofertas en firme a mínimo 3 entidades y cargarlas en el Simulador', detail: 'Compara fija, mixta y variable con estrés de tipos.' },
      { id: 's5_t2', label: 'Encargar tasación homologada independiente o aceptada por varios bancos', detail: 'Te permite cambiar de banco sin pagar dos tasaciones.' },
      { id: 's5_t3', label: 'Revisar la FEIN y comparar con el borrador de escritura', detail: 'Asegúrate de que no aparecen comisiones o vinculaciones no pactadas.' },
    ],
  },
  {
    id: 'stage_6_arras',
    number: 6,
    title: 'Contrato de arras',
    subtitle: 'Blindaje jurídico de la reserva antes de comprometer el 10 %.',
    documents: [
      'Nota simple registral actualizada (emitida hace menos de 7 días)',
      'Borrador completo de contrato de arras (penitenciales, confirmatorias o penales)',
      'DNI/NIE de todos los titulares vendedores o poderes notariales si firma representante',
    ],
    warnings: [
      'En arras penitenciales (art. 1454 CC), si desistes pierdes la señal salvo cláusula suspensiva de financiación expresa.',
      'Verifica que quien cobra las arras es el propietario registral o existe cuenta escrow con mandato claro.',
    ],
    tasks: [
      { id: 's6_t1', label: 'Verificar titularidad y cargas en la Nota Simple antes de pagar', detail: 'Comprueba hipotecas previas, embargos, usufructos o afecciones fiscales.' },
      { id: 's6_t2', label: 'Incluir cláusula condicionada a financiación si necesitas hipoteca', detail: 'Define plazo y número de denegaciones para recuperar la señal.' },
      { id: 's6_t3', label: 'Pactar fecha límite realista y reparto exacto de gastos (plusvalía, IBI)', detail: 'Revisa el documento con el Analizador de Documentos y un profesional jurídico.' },
    ],
  },
  {
    id: 'stage_7_docs',
    number: 7,
    title: 'Revisión documental previa a notaría',
    subtitle: 'Verifica que el inmueble llega libre de deudas, cargas y ocupantes.',
    documents: [
      'Certificado de estar al corriente de pago con la Comunidad de Propietarios',
      'Último recibo pagado del IBI y comprobante de suministros al día',
      'Certificado de deuda cero o saldo pendiente para cancelación simultánea de hipoteca vendedora',
      'Cédula de habitabilidad / licencia de primera ocupación (según CCAA)',
    ],
    warnings: [
      'La vivienda responde por las deudas de comunidad del año en curso y los 3 anteriores (afección real).',
      'Realiza el Acta de Transparencia (LCCI) en notaría al menos 1 día antes de firmar la hipoteca.',
    ],
    tasks: [
      { id: 's7_t1', label: 'Confirmar certificado de deudas cero con comunidad e IBI', detail: 'Debe estar firmado por administrador y presidente.' },
      { id: 's7_t2', label: 'Asistir al Acta de Transparencia notarial (gratuita por ley)', detail: 'El notario verifica que entiendes tu FEIN y responde dudas sin coste.' },
      { id: 's7_t3', label: 'Comprobar que el borrador de escritura coincide con arras y FEIN', detail: 'Revisa precio, cantidades entregadas a cuenta y forma de pago.' },
    ],
  },
  {
    id: 'stage_8_notary',
    number: 8,
    title: 'Firma ante notario',
    subtitle: 'Otorgamiento de escrituras de compraventa e hipoteca y entrega de llaves.',
    documents: [
      'DNI/NIE en vigor de todos los compradores y vendedores',
      'Justificantes bancarios de arras previas y cheques bancarios nominativos / OMF',
      'Provisión de fondos para impuestos, notaría, registro y gestoría',
    ],
    warnings: [
      'Verifica el estado físico del inmueble el mismo día o el día anterior a la firma (sin desperfectos ni ocupantes).',
      'Comprueba que recibes todos los juegos de llaves, mandos de garaje y accesos de trastero.',
    ],
    tasks: [
      { id: 's8_t1', label: 'Realizar visita de comprobación final antes de ir a notaría', detail: 'Confirma que el piso está vacío y coincide con lo pactado.' },
      { id: 's8_t2', label: 'Verificar cheques bancarios / transferencias OMF y retenciones de cancelación', detail: 'Si el vendedor tiene hipoteca previa, se retiene el importe y gastos de cancelación.' },
      { id: 's8_t3', label: 'Recoger copia simple de escrituras y llaves completas', detail: 'Guarda todos los justificantes de pago para la liquidación de impuestos.' },
    ],
  },
  {
    id: 'stage_9_post',
    number: 9,
    title: 'Gastos y trámites posteriores a la compra',
    subtitle: 'Liquidación de impuestos, inscripción registral y cambios de titularidad.',
    documents: [
      'Modelo de autoliquidación de ITP (30 días hábiles habitual) o IVA/AJD',
      'Facturas detalladas de notaría, registro y gestoría (para revisar sobrante de provisión)',
      'Copia autorizada de escritura inscrita en el Registro de la Propiedad',
    ],
    warnings: [
      'La provisión de fondos suele sobrar parcialmente: exige liquidación detallada y devolución del remanente.',
      'Comprueba los plazos autonómicos de liquidación del ITP/AJD para evitar recargos.',
    ],
    tasks: [
      { id: 's9_t1', label: 'Confirmar liquidación de ITP/IVA+AJD e inscripción registral', detail: 'Pide justificantes oficiales a la gestoría.' },
      { id: 's9_t2', label: 'Cambiar titularidad de suministros (luz, agua, gas, internet) y comunidad', detail: 'Anota lecturas de contadores el día de entrega de llaves.' },
      { id: 's9_t3', label: 'Revisar devolución del sobrante de provisión de fondos y actualizar empadronamiento', detail: 'Comprueba también el alta del seguro de hogar y recibo de IBI futuro.' },
    ],
  },
];

export const TOTAL_9_STAGE_TASKS = HOMEBUYER_9_STAGES.reduce(
  (acc, s) => acc + s.tasks.length,
  0
);

export function createInitialHomebuyerWorkspace(): HomebuyerWorkspaceState {
  return {
    buyer: {
      buyerProfile: 'primera_vivienda',
      buyersCount: 2,
      monthlyNetHouseholdIncome: 3400,
      availableSavings: 68000,
      otherMonthlyDebts: 0,
      monthlyLivingExpenses: 1400,
    },
    activeProperty: {
      id: 'prop_active',
      name: 'Vivienda principal en análisis',
      community: 'Madrid (Comunidad de)',
      municipality: '',
      propertyType: 'second-hand',
      condition: 'buen_estado',
      price: 260000,
      areaSqm: 85,
      bedrooms: 2,
      renovationBudget: 0,
      realEstateCommissionEur: 0,
      desiredFinancingPercent: 80,
      mortgageModality: 'fixed',
      fixedRatePercent: 3.0,
      euriborPercent: 2.6,
      variableSpreadPercent: 0.65,
      mixedFixedYears: 5,
      durationYears: 30,
      monthlyCommunityFee: 90,
      annualIbiEur: 480,
      annualHomeInsuranceEur: 320,
    },
    savedProperties: [],
    bankOffers: [
      {
        id: 'offer_1',
        bankName: 'Oferta Fija Referencia',
        modality: 'fixed',
        fixedRatePercent: 2.95,
        euriborPercent: 2.6,
        variableSpreadPercent: 0.65,
        mixedFixedYears: 5,
        durationYears: 30,
        openingFeePercent: 0,
        annualLinkedProductsCostEur: 350,
        earlyRepaymentFeePercent: 0.5,
      },
      {
        id: 'offer_2',
        bankName: 'Oferta Mixta 5 años',
        modality: 'mixed',
        fixedRatePercent: 2.35,
        euriborPercent: 2.6,
        variableSpreadPercent: 0.6,
        mixedFixedYears: 5,
        durationYears: 30,
        openingFeePercent: 0,
        annualLinkedProductsCostEur: 450,
        earlyRepaymentFeePercent: 0.25,
      },
    ],
    completedTaskIds: [],
    stageNotes: {},
    earlyRepaymentAmount: 15000,
    earlyRepaymentAtYear: 5,
    updatedAt: new Date().toISOString(),
  };
}
