import {
  type AppRoute,
  calculateMortgageAffordability,
  formatEUR,
} from './finance.ts';

export type IncomeStabilityOption =
  | 'funcionario'
  | 'indefinido_estable'
  | 'indefinido_reciente'
  | 'autonomo_consolidado'
  | 'temporal_o_variable';

export const INCOME_STABILITY_LABELS: Record<IncomeStabilityOption, string> = {
  funcionario: 'Funcionario / empleo público',
  indefinido_estable: 'Indefinido (> 2 años)',
  indefinido_reciente: 'Indefinido (< 2 años)',
  autonomo_consolidado: 'Autónomo consolidado (> 2 años)',
  temporal_o_variable: 'Temporal / ingresos variables',
};

const STABILITY_SCORE_MAP: Record<IncomeStabilityOption, number> = {
  funcionario: 15,
  indefinido_estable: 13,
  autonomo_consolidado: 10,
  indefinido_reciente: 9,
  temporal_o_variable: 5,
};

export interface ReadinessScoreInput {
  monthlyNetIncome: number;
  existingMonthlyDebt: number;
  monthlyFixedExpenses: number;
  availableSavings: number;
  monthlySavings: number;
  propertyPrice: number;
  financingPercentage: number;
  annualInterestRate: number;
  durationYears: number;
  estimatedExpenseRate: number;
  incomeStability: IncomeStabilityOption;
  hasUserConfirmedStability?: boolean;
}

export type ReadinessBand =
  | 'preparado'
  | 'casi_listo'
  | 'en_construccion'
  | 'riesgo_alto';

export type PillarStatus = 'strong' | 'moderate' | 'weak';

export interface ReadinessPillar {
  id:
    | 'liquidity'
    | 'dti'
    | 'emergency_fund'
    | 'savings_rate'
    | 'stability';
  label: string;
  score: number;
  maxScore: number;
  metricValue: string;
  targetLabel: string;
  status: PillarStatus;
  explanation: string;
}

export interface ReadinessAction {
  id: string;
  priority: 'alta' | 'media' | 'baja';
  title: string;
  description: string;
  potentialPointsGain: number;
  targetRoute: AppRoute;
  ctaLabel: string;
}

export interface ReadinessImprovementGoal {
  id: string;
  label: string;
  currentLabel: string;
  targetLabel: string;
  estimatedPointsGain: number;
}

export interface ReadinessScoreResult {
  score: number;
  maxScore: 100;
  band: ReadinessBand;
  bandLabel: string;
  diagnosis: string;
  isComputable: boolean;
  // Métricas derivadas transparentes
  monthlyMortgagePayment: number;
  totalCashNeeded: number;
  cashGap: number;
  remainingSavingsAfterPurchase: number;
  postPurchaseEmergencyMonths: number;
  dtiRatioPercent: number;
  savingsRatePercent: number;
  // Desglose explicable
  pillars: ReadinessPillar[];
  strengths: string[];
  weaknesses: string[];
  risks: string[];
  recommendedActions: ReadinessAction[];
  improvementGoals: ReadinessImprovementGoal[];
  disclaimer: string;
}

export interface ReadinessHistorySnapshot {
  id: string;
  createdAt: string; // ISO
  label: string;
  score: number;
  band: ReadinessBand;
  propertyPrice: number;
  availableSavings: number;
  dtiRatioPercent: number;
  postPurchaseEmergencyMonths: number;
  cashGap: number;
}

export const READINESS_HISTORY_STORAGE_KEY = 'finantool_readiness_history_v1';
const MAX_READINESS_SNAPSHOTS = 12;

export const READINESS_DISCLAIMER =
  'Este índice de preparación (0–100) es una herramienta educativa y orientativa basada únicamente en tus datos y supuestos introducidos. No es una puntuación crediticia bancaria (scoring) ni garantiza la aprobación real de una hipoteca.';

function safeNum(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function getBandMeta(score: number): {
  band: ReadinessBand;
  bandLabel: string;
} {
  if (score >= 80) {
    return { band: 'preparado', bandLabel: 'Posición sólida' };
  }
  if (score >= 62) {
    return { band: 'casi_listo', bandLabel: 'Casi preparado' };
  }
  if (score >= 42) {
    return { band: 'en_construccion', bandLabel: 'En construcción' };
  }
  return { band: 'riesgo_alto', bandLabel: 'Esfuerzo elevado' };
}

export function calculateReadinessScore(
  input: ReadinessScoreInput
): ReadinessScoreResult {
  const income = Math.max(0, safeNum(input.monthlyNetIncome));
  const existingDebt = Math.max(0, safeNum(input.existingMonthlyDebt));
  const fixedExpenses = Math.max(0, safeNum(input.monthlyFixedExpenses));
  const savings = Math.max(0, safeNum(input.availableSavings));
  const monthlySavings = Math.max(0, safeNum(input.monthlySavings));
  const propertyPrice = Math.max(0, safeNum(input.propertyPrice));
  const financingPct = clamp(safeNum(input.financingPercentage, 80), 1, 100);
  const annualRate = clamp(safeNum(input.annualInterestRate, 3.1), 0, 25);
  const durationYears = clamp(Math.round(safeNum(input.durationYears, 30)), 1, 40);
  const expenseRate = clamp(safeNum(input.estimatedExpenseRate, 10), 0, 30);

  if (income <= 0 || propertyPrice <= 0) {
    return {
      score: 0,
      maxScore: 100,
      band: 'riesgo_alto',
      bandLabel: 'Faltan datos',
      diagnosis:
        'Introduce tus ingresos netos mensuales y el precio objetivo de la vivienda para calcular un índice explicable.',
      isComputable: false,
      monthlyMortgagePayment: 0,
      totalCashNeeded: 0,
      cashGap: 0,
      remainingSavingsAfterPurchase: savings,
      postPurchaseEmergencyMonths: 0,
      dtiRatioPercent: 0,
      savingsRatePercent: 0,
      pillars: [],
      strengths: [],
      weaknesses: ['Faltan ingresos netos o precio objetivo de vivienda.'],
      risks: [],
      recommendedActions: [
        {
          id: 'complete-profile',
          priority: 'alta',
          title: 'Completa tus ingresos y vivienda objetivo',
          description:
            'El índice necesita al menos tu ingreso neto mensual y el precio estimado del inmueble.',
          potentialPointsGain: 0,
          targetRoute: 'hipoteca',
          ctaLabel: 'Ir a hipoteca',
        },
      ],
      improvementGoals: [],
      disclaimer: READINESS_DISCLAIMER,
    };
  }

  const mortgageCalc = calculateMortgageAffordability({
    monthlyNetIncome: income,
    existingMonthlyDebt: existingDebt,
    availableSavings: savings,
    propertyPrice,
    annualInterestRate: annualRate,
    durationYears,
    financingPercentage: financingPct,
    maxDtiRatio: 35,
    estimatedExpenseRate: expenseRate,
  });

  const monthlyPayment = mortgageCalc.monthlyPayment;
  const totalCashNeeded = mortgageCalc.totalCashNeeded;
  const cashGap = Math.max(0, totalCashNeeded - savings);
  const remainingAfterPurchase = Math.max(0, savings - totalCashNeeded);

  const monthlyCoreObligations = Math.max(
    1,
    monthlyPayment + existingDebt + fixedExpenses
  );
  const postPurchaseEmergencyMonths =
    savings >= totalCashNeeded
      ? remainingAfterPurchase / monthlyCoreObligations
      : 0;

  const dtiRatioPercent = ((monthlyPayment + existingDebt) / income) * 100;
  const savingsRatePercent = (monthlySavings / income) * 100;

  // 1. Liquidez inicial (entrada + gastos) — 25 puntos
  const cashCoverageRatio =
    totalCashNeeded > 0 ? clamp(savings / totalCashNeeded, 0, 1.2) : 1;
  const liquidityScore = Math.round(
    cashCoverageRatio >= 1
      ? 25
      : Math.pow(cashCoverageRatio, 1.15) * 24
  );

  // 2. Ratio de esfuerzo total (DTI) — 25 puntos
  let dtiScore = 0;
  if (dtiRatioPercent <= 25) {
    dtiScore = 25;
  } else if (dtiRatioPercent <= 30) {
    dtiScore = Math.round(25 - (dtiRatioPercent - 25) * 0.6); // 25..22
  } else if (dtiRatioPercent <= 35) {
    dtiScore = Math.round(22 - (dtiRatioPercent - 30) * 1.2); // 22..16
  } else if (dtiRatioPercent <= 40) {
    dtiScore = Math.round(16 - (dtiRatioPercent - 35) * 1.6); // 16..8
  } else if (dtiRatioPercent <= 50) {
    dtiScore = Math.round(8 - (dtiRatioPercent - 40) * 0.6); // 8..2
  } else {
    dtiScore = 0;
  }
  dtiScore = clamp(dtiScore, 0, 25);

  // 3. Colchón de emergencia tras comprar — 20 puntos
  let emergencyScore = 0;
  if (postPurchaseEmergencyMonths >= 6) {
    emergencyScore = 20;
  } else if (postPurchaseEmergencyMonths >= 3) {
    emergencyScore = Math.round(12 + ((postPurchaseEmergencyMonths - 3) / 3) * 8);
  } else if (postPurchaseEmergencyMonths > 0) {
    emergencyScore = Math.round((postPurchaseEmergencyMonths / 3) * 12);
  }
  emergencyScore = clamp(emergencyScore, 0, 20);

  // 4. Capacidad de ahorro mensual — 15 puntos
  let savingsRateScore = 0;
  if (savingsRatePercent >= 25) {
    savingsRateScore = 15;
  } else if (savingsRatePercent >= 15) {
    savingsRateScore = Math.round(10 + ((savingsRatePercent - 15) / 10) * 5);
  } else if (savingsRatePercent > 0) {
    savingsRateScore = Math.round((savingsRatePercent / 15) * 10);
  }
  savingsRateScore = clamp(savingsRateScore, 0, 15);

  // 5. Estabilidad de ingresos — 15 puntos
  const stabilityScore = STABILITY_SCORE_MAP[input.incomeStability] ?? 11;

  const totalScore = clamp(
    liquidityScore + dtiScore + emergencyScore + savingsRateScore + stabilityScore,
    0,
    100
  );
  const { band, bandLabel } = getBandMeta(totalScore);

  const pillars: ReadinessPillar[] = [
    {
      id: 'liquidity',
      label: 'Entrada y gastos cubiertos',
      score: liquidityScore,
      maxScore: 25,
      metricValue: `${Math.round(Math.min(cashCoverageRatio, 1) * 100)} %`,
      targetLabel: `Objetivo: ${formatEUR(totalCashNeeded)}`,
      status:
        liquidityScore >= 22 ? 'strong' : liquidityScore >= 14 ? 'moderate' : 'weak',
      explanation:
        cashGap > 0
          ? `Te faltan ${formatEUR(cashGap)} para cubrir entrada y gastos estimados (${formatEUR(totalCashNeeded)}).`
          : `Cubres el 100 % de la entrada y los gastos estimados (${formatEUR(totalCashNeeded)}).`,
    },
    {
      id: 'dti',
      label: 'Esfuerzo mensual (DTI)',
      score: dtiScore,
      maxScore: 25,
      metricValue: `${round1(dtiRatioPercent).toFixed(1).replace('.', ',')} %`,
      targetLabel: 'Referencia prudente: ≤ 35 %',
      status: dtiScore >= 20 ? 'strong' : dtiScore >= 13 ? 'moderate' : 'weak',
      explanation:
        dtiRatioPercent <= 30
          ? 'La cuota sumada a otras deudas mantiene un margen mensual cómodo.'
          : dtiRatioPercent <= 35
            ? 'Estás dentro del límite orientativo del 35 %, con margen moderado ante subidas de tipos.'
            : 'El esfuerzo supera el 35 % habitual en banca; conviene ajustar precio, plazo o deudas previas.',
    },
    {
      id: 'emergency_fund',
      label: 'Colchón post-compra',
      score: emergencyScore,
      maxScore: 20,
      metricValue: `${round1(postPurchaseEmergencyMonths).toFixed(1).replace('.', ',')} meses`,
      targetLabel: 'Referencia: 3–6 meses',
      status:
        emergencyScore >= 16 ? 'strong' : emergencyScore >= 10 ? 'moderate' : 'weak',
      explanation:
        savings < totalCashNeeded
          ? 'Todavía no queda reserva libre después de cubrir entrada y gastos.'
          : `Tras comprar te quedarían ${formatEUR(remainingAfterPurchase)} para cubrir unos ${round1(postPurchaseEmergencyMonths).toFixed(1).replace('.', ',')} meses de gastos esenciales.`,
    },
    {
      id: 'savings_rate',
      label: 'Tasa de ahorro mensual',
      score: savingsRateScore,
      maxScore: 15,
      metricValue: `${round1(savingsRatePercent).toFixed(1).replace('.', ',')} %`,
      targetLabel: 'Referencia: ≥ 15–20 %',
      status:
        savingsRateScore >= 12 ? 'strong' : savingsRateScore >= 7 ? 'moderate' : 'weak',
      explanation: `Con una aportación de ${formatEUR(monthlySavings)}/mes ahorras un ${round1(savingsRatePercent).toFixed(1).replace('.', ',')} % de tus ingresos netos.`,
    },
    {
      id: 'stability',
      label: 'Estabilidad de ingresos',
      score: stabilityScore,
      maxScore: 15,
      metricValue: INCOME_STABILITY_LABELS[input.incomeStability],
      targetLabel: input.hasUserConfirmedStability ? 'Declarado por ti' : 'Supuesto editable',
      status:
        stabilityScore >= 12 ? 'strong' : stabilityScore >= 9 ? 'moderate' : 'weak',
      explanation:
        'Los bancos valoran la antigüedad laboral y la recurrencia de ingresos en el análisis de riesgos.',
    },
  ];

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const risks: string[] = [];
  const recommendedActions: ReadinessAction[] = [];
  const improvementGoals: ReadinessImprovementGoal[] = [];

  if (cashGap === 0) {
    strengths.push(`Liquidez inicial cubierta (${formatEUR(totalCashNeeded)} para entrada y gastos).`);
  } else {
    weaknesses.push(`Faltan ${formatEUR(cashGap)} para cubrir la entrada y los gastos de compraventa.`);
    recommendedActions.push({
      id: 'close-cash-gap',
      priority: 'alta',
      title: `Completar ${formatEUR(cashGap)} de liquidez inicial`,
      description:
        monthlySavings > 0
          ? `Al ritmo actual de ${formatEUR(monthlySavings)}/mes, podrías cubrirlo en unos ${Math.ceil(cashGap / monthlySavings)} meses (sin contar rentabilidad).`
          : 'Define una aportación mensual en el simulador de ahorro para estimar tu fecha realista.',
      potentialPointsGain: Math.max(1, 25 - liquidityScore),
      targetRoute: 'ahorro',
      ctaLabel: 'Planificar ahorro',
    });
    improvementGoals.push({
      id: 'goal-liquidity',
      label: 'Cubrir entrada y gastos',
      currentLabel: formatEUR(savings),
      targetLabel: formatEUR(totalCashNeeded),
      estimatedPointsGain: Math.max(1, 25 - liquidityScore),
    });
  }

  if (dtiRatioPercent <= 30) {
    strengths.push(
      `Ratio de esfuerzo muy saludable (${round1(dtiRatioPercent).toFixed(1).replace('.', ',')} % sobre ingresos netos).`
    );
  } else if (dtiRatioPercent <= 35) {
    strengths.push(
      `Endeudamiento dentro de la referencia habitual (${round1(dtiRatioPercent).toFixed(1).replace('.', ',')} % ≤ 35 %).`
    );
  } else {
    weaknesses.push(
      `Ratio DTI por encima del 35 % (${round1(dtiRatioPercent).toFixed(1).replace('.', ',')} %).`
    );
    risks.push(
      'Un esfuerzo superior al 35 % reduce tu capacidad de reacción ante subidas de tipos o imprevistos.'
    );
    recommendedActions.push({
      id: 'reduce-dti',
      priority: 'alta',
      title: 'Reducir el esfuerzo mensual por debajo del 35 %',
      description: `Ajusta el precio objetivo (${formatEUR(mortgageCalc.maxAffordablePropertyByIncome)} máximo por ingresos), amplía plazo o cancela deudas previas (${formatEUR(existingDebt)}/mes).`,
      potentialPointsGain: Math.max(2, 20 - dtiScore),
      targetRoute: 'hipoteca',
      ctaLabel: 'Ajustar hipoteca',
    });
    improvementGoals.push({
      id: 'goal-dti',
      label: 'Bajar esfuerzo (DTI) al 30–35 %',
      currentLabel: `${round1(dtiRatioPercent).toFixed(1).replace('.', ',')} %`,
      targetLabel: '≤ 35 %',
      estimatedPointsGain: Math.max(2, 20 - dtiScore),
    });
  }

  if (postPurchaseEmergencyMonths >= 6) {
    strengths.push(
      `Colchón post-compra excelente (${round1(postPurchaseEmergencyMonths).toFixed(1).replace('.', ',')} meses de gastos esenciales).`
    );
  } else if (postPurchaseEmergencyMonths >= 3) {
    strengths.push(
      `Mantendrías una reserva básica de ${round1(postPurchaseEmergencyMonths).toFixed(1).replace('.', ',')} meses tras firmar.`
    );
  } else {
    const targetBufferEur = monthlyCoreObligations * 3;
    const bufferGap = Math.max(0, targetBufferEur - remainingAfterPurchase);
    weaknesses.push(
      'Tu fondo de emergencia tras la compra quedaría por debajo de 3 meses de gastos esenciales.'
    );
    risks.push(
      'Entrar sin colchón líquido te expone a reparaciones, mudanza o bajadas temporales de ingresos.'
    );
    recommendedActions.push({
      id: 'build-emergency-buffer',
      priority: cashGap === 0 ? 'alta' : 'media',
      title: 'Reservar un colchón mínimo de 3 meses post-compra',
      description: `Acumular ${formatEUR(bufferGap)} adicionales además de entrada y gastos te situaría en ${formatEUR(targetBufferEur)} de reserva.`,
      potentialPointsGain: Math.max(2, 16 - emergencyScore),
      targetRoute: 'ahorro',
      ctaLabel: 'Ver plan de ahorro',
    });
    improvementGoals.push({
      id: 'goal-buffer',
      label: 'Alcanzar 3 meses de colchón post-compra',
      currentLabel: `${round1(postPurchaseEmergencyMonths).toFixed(1).replace('.', ',')} meses`,
      targetLabel: '3 meses',
      estimatedPointsGain: Math.max(2, 16 - emergencyScore),
    });
  }

  if (savingsRatePercent >= 20) {
    strengths.push(
      `Buena disciplina de ahorro (${round1(savingsRatePercent).toFixed(1).replace('.', ',')} % de tus ingresos).`
    );
  } else if (savingsRatePercent < 12) {
    weaknesses.push(
      `Tasa de ahorro mensual baja (${round1(savingsRatePercent).toFixed(1).replace('.', ',')} %).`
    );
    recommendedActions.push({
      id: 'boost-savings-rate',
      priority: 'media',
      title: 'Aumentar tu tasa de ahorro hacia el 15–20 %',
      description: `Cada ${formatEUR(150)}/mes adicionales aceleran la entrada y refuerzan el colchón post-compra.`,
      potentialPointsGain: Math.max(1, 12 - savingsRateScore),
      targetRoute: 'plan',
      ctaLabel: 'Abrir Mi plan',
    });
  }

  if (financingPct > 80) {
    risks.push(
      `Solicitar el ${round1(financingPct)} % de financiación suele requerir condiciones especiales, aval público o tasación favorable.`
    );
  }
  if (stabilityScore <= 9) {
    risks.push(
      'Una estabilidad laboral menor de 2 años o variable puede limitar las ofertas bancarias o exigir más entrada.'
    );
  }

  if (recommendedActions.length === 0) {
    recommendedActions.push({
      id: 'compare-options',
      priority: 'baja',
      title: 'Compara ofertas y somete la operación a estrés de tipos',
      description:
        'Tu base financiera es sólida: contrasta viviendas candidatas y simula subidas de tipos o imprevistos antes de firmar.',
      potentialPointsGain: 0,
      targetRoute: 'comparador',
      ctaLabel: 'Comparar viviendas',
    });
  }

  let diagnosis = '';
  if (totalScore >= 80) {
    diagnosis =
      'Tienes una base financiera sólida para abordar la compra con margen de seguridad. El siguiente paso es comparar viviendas y ofertas hipotecarias.';
  } else if (totalScore >= 62) {
    diagnosis =
      'Estás cerca de una posición óptima. Ajustar uno o dos factores clave (entrada, colchón o esfuerzo mensual) te dará mayor tranquilidad.';
  } else if (totalScore >= 42) {
    diagnosis =
      'La compra todavía requiere preparación adicional. Reforzar ahorro y revisar el precio objetivo reducirá el riesgo antes de comprometerte.';
  } else {
    diagnosis =
      'Comprar en estos términos supondría un esfuerzo elevado o un desfase importante de liquidez. Conviene esperar, ahorrar más o ajustar el presupuesto.';
  }

  return {
    score: totalScore,
    maxScore: 100,
    band,
    bandLabel,
    diagnosis,
    isComputable: true,
    monthlyMortgagePayment: mortgageCalc.monthlyPayment,
    totalCashNeeded,
    cashGap,
    remainingSavingsAfterPurchase: remainingAfterPurchase,
    postPurchaseEmergencyMonths: round1(postPurchaseEmergencyMonths),
    dtiRatioPercent: round1(dtiRatioPercent),
    savingsRatePercent: round1(savingsRatePercent),
    pillars,
    strengths,
    weaknesses,
    risks,
    recommendedActions,
    improvementGoals,
    disclaimer: READINESS_DISCLAIMER,
  };
}

export function createReadinessSnapshot(
  result: ReadinessScoreResult,
  input: Pick<ReadinessScoreInput, 'propertyPrice' | 'availableSavings'>,
  label?: string
): ReadinessHistorySnapshot {
  const now = new Date();
  const formattedDate = now.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return {
    id: `rs_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now.toISOString(),
    label: (label || `Evaluación · ${formattedDate}`).trim().slice(0, 60),
    score: result.score,
    band: result.band,
    propertyPrice: Math.round(safeNum(input.propertyPrice)),
    availableSavings: Math.round(safeNum(input.availableSavings)),
    dtiRatioPercent: result.dtiRatioPercent,
    postPurchaseEmergencyMonths: result.postPurchaseEmergencyMonths,
    cashGap: Math.round(result.cashGap),
  };
}

export function loadReadinessHistory(): ReadinessHistorySnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(READINESS_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ReadinessHistorySnapshot =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ReadinessHistorySnapshot).id === 'string' &&
          typeof (item as ReadinessHistorySnapshot).score === 'number'
      )
      .slice(0, MAX_READINESS_SNAPSHOTS);
  } catch {
    return [];
  }
}

export function saveReadinessHistory(
  snapshots: ReadinessHistorySnapshot[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      READINESS_HISTORY_STORAGE_KEY,
      JSON.stringify(snapshots.slice(0, MAX_READINESS_SNAPSHOTS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function compareReadinessSnapshots(
  current: ReadinessScoreResult,
  previous: ReadinessHistorySnapshot
): {
  scoreDelta: number;
  dtiDelta: number;
  cashGapDelta: number;
  emergencyMonthsDelta: number;
} {
  return {
    scoreDelta: current.score - previous.score,
    dtiDelta: round1(current.dtiRatioPercent - previous.dtiRatioPercent),
    cashGapDelta: Math.round(current.cashGap - previous.cashGap),
    emergencyMonthsDelta: round1(
      current.postPurchaseEmergencyMonths - previous.postPurchaseEmergencyMonths
    ),
  };
}
