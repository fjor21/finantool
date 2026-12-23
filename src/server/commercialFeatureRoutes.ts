import express, { type Response, type Router } from 'express';
import { jsPDF } from 'jspdf';
import {
  createFirebaseAuthMiddleware,
  requireEmailVerified,
  type AuthenticatedRequest,
  type VerifyIdTokenFn,
} from './authMiddleware.ts';
import {
  classifyFirestoreServerError,
  readUserEntitlementsFromFirestore,
  type ServerAccountEntitlements,
} from './firebaseAdmin.ts';
import {
  KIT_DOCUMENT_DEFAULT_DAILY_LIMIT,
  KitDocumentQuotaTracker,
  KitDocumentValidationError,
  analyzeKitDocumentWithGemini,
  validateAndNormalizeKitDocumentInput,
  type KitDocumentAnalyzeFn,
} from './kitDocumentAnalyzer.ts';

export interface KitChecklistItem {
  id: string;
  title: string;
  detail: string;
}

export interface KitChecklistSection {
  id:
    | 'financial_prep'
    | 'mortgage_docs'
    | 'property_visit'
    | 'pre_signing';
  number: string;
  title: string;
  subtitle: string;
  items: KitChecklistItem[];
}

export const KIT_CHECKLIST_SECTIONS: KitChecklistSection[] = [
  {
    id: 'financial_prep',
    number: '01',
    title: 'Checklist de preparación financiera',
    subtitle:
      'Comprobaciones previas antes de solicitar ofertas vinculantes o entregar una señal.',
    items: [
      {
        id: 'fp-dti',
        title: 'Mantener el endeudamiento total por debajo del 30 % - 35 %',
        detail:
          'Suma la futura cuota hipotecaria y cualquier préstamo personal o financiación de coche vigente sobre tus ingresos netos mensuales.',
      },
      {
        id: 'fp-buffer',
        title: 'Reservar un colchón de emergencia tras la firma',
        detail:
          'Evita agotar el 100 % de tus ahorros en la entrada e impuestos; conserva al menos entre 3 y 6 meses de gastos fijos.',
      },
      {
        id: 'fp-debts',
        title: 'Cancelar tarjetas revolving o microcréditos antes del estudio',
        detail:
          'Incluso cuotas pequeñas reducen el capital máximo concedido por el banco y penalizan la evaluación de riesgo.',
      },
      {
        id: 'fp-cirbe',
        title: 'Revisar tu historial gratuito en la CIRBE del Banco de España',
        detail:
          'Comprueba que no figuran avales antiguos ni riesgos mal declarados antes de iniciar la solicitud hipotecaria.',
      },
      {
        id: 'fp-stress',
        title: 'Simular un escenario de estrés (+1,5 % en tipo de interés)',
        detail:
          'Si valoras hipoteca variable o mixta, verifica que seguirías cómodo si el tipo subiese tras el tramo fijo.',
      },
      {
        id: 'fp-liquidity',
        title: 'Consolidar la liquidez en una cuenta disponible con 30 días de margen',
        detail:
          'Facilita la trazabilidad de origen de fondos (PBC) y evita demoras al emitir el cheque bancario o transferencia OMF.',
      },
    ],
  },
  {
    id: 'mortgage_docs',
    number: '02',
    title: 'Checklist de documentación hipotecaria',
    subtitle:
      'Carpeta ordenada para agilizar el estudio en varias entidades y comparar FEIN en igualdad.',
    items: [
      {
        id: 'md-id',
        title: 'DNI o NIE en vigor de todos los titulares',
        detail:
          'Digitalizado por ambas caras con fecha de validez posterior a la firma prevista.',
      },
      {
        id: 'md-payslips',
        title: 'Últimas 3 a 6 nóminas completas (cuenta ajena)',
        detail:
          'Incluye pagas extras o justificantes de variables si conforman parte estable de tus ingresos.',
      },
      {
        id: 'md-irpf',
        title: 'Última Declaración de la Renta (IRPF) presentada',
        detail:
          'Con código seguro de verificación (CSV) de la Agencia Tributaria para validar rendimientos netos.',
      },
      {
        id: 'md-worklife',
        title: 'Informe de Vida Laboral actualizado',
        detail:
          'Descargable al instante desde la sede electrónica de la Seguridad Social.',
      },
      {
        id: 'md-selfemployed',
        title: 'Documentación adicional de autónomos (si aplica)',
        detail:
          'Últimos 4 trimestres de IVA (303) e IRPF (130), resumen anual 390 y recibos RETA.',
      },
      {
        id: 'md-bank',
        title: 'Extractos bancarios de los últimos 6 meses',
        detail:
          'De las cuentas principales donde recibes nómina y mantienes el ahorro para la entrada.',
      },
      {
        id: 'md-loans',
        title: 'Últimos recibos de préstamos o alquiler actual',
        detail:
          'Permite acreditar puntualidad en pagos y cierre de préstamos que venzan pronto.',
      },
      {
        id: 'md-property',
        title: 'Nota Simple y contrato de reserva o arras del inmueble',
        detail:
          'Imprescindible una vez elegida la vivienda para encargar la tasación homologada.',
      },
    ],
  },
  {
    id: 'property_visit',
    number: '03',
    title: 'Checklist de visita a viviendas',
    subtitle: 'Aspectos técnicos y de edificio que condicionan el coste real tras comprar.',
    items: [
      {
        id: 'pv-orientation',
        title: 'Orientación, luz natural y ventilación cruzada',
        detail:
          'Comprueba horas de sol directo y si da a calle principal o patio interior.',
      },
      {
        id: 'pv-damp',
        title: 'Ausencia de humedades, condensaciones y fisuras',
        detail:
          'Revisa esquinas superiores, bajos de ventanas, rodapiés y techos bajo cuartos húmedos de vecinos.',
      },
      {
        id: 'pv-windows',
        title: 'Carpintería exterior y aislamiento térmico/acústico',
        detail:
          'Verifica rotura de puente térmico, doble acristalamiento y cajas de persianas sin corrientes.',
      },
      {
        id: 'pv-installations',
        title: 'Cuadro eléctrico, presión de agua y sistema de climatización',
        detail:
          'Abre varios grifos simultáneamente y pregunta antigüedad de caldera, radiadores o bomba de calor.',
      },
      {
        id: 'pv-building',
        title: 'Estado del portal, fachada, ascensor y últimas actas',
        detail:
          'Pregunta expresamente por ITE/IEE pasada y si hay derramas aprobadas o pendientes de votación.',
      },
      {
        id: 'pv-community',
        title: 'Cuota mensual de comunidad, IBI anual y Certificado Energético',
        detail:
          'Pide importes verificables por escrito para incorporarlos a tu presupuesto mensual real.',
      },
    ],
  },
  {
    id: 'pre_signing',
    number: '07',
    title: 'Lista de comprobaciones antes de firmar',
    subtitle: 'Control jurídico y bancario previo a arras y escritura pública ante notario.',
    items: [
      {
        id: 'ps-notasimple',
        title: 'Solicitar Nota Simple registral actualizada',
        detail:
          'Verifica titularidad real de los vendedores, superficie inscrita, posibles hipotecas previas, embargos o afecciones fiscales.',
      },
      {
        id: 'ps-arras-cond',
        title: 'Revisar cláusula de financiación y plazos en arras',
        detail:
          'Asegura un plazo realista (al menos 45-60 días) y, si es posible, condición resolutoria por denegación bancaria.',
      },
      {
        id: 'ps-debtzero',
        title: 'Exigir certificado de deuda cero de la comunidad',
        detail:
          'Emitido por el administrador o secretario-presidente con fecha cercana a la notaría.',
      },
      {
        id: 'ps-ibi',
        title: 'Confirmar pago del último IBI y tasa de basuras',
        detail:
          'Solicita justificantes al corriente de pago y lecturas finales de agua, luz y gas.',
      },
      {
        id: 'ps-fein',
        title: 'Analizar la FEIN y FIAE con al menos 10 días de antelación',
        detail:
          'Según la Ley de Crédito Inmobiliario (LCCI), tienes derecho a revisar condiciones definitivas, comisiones y vinculaciones.',
      },
      {
        id: 'ps-notary-act',
        title: 'Acudir al Acta de Transparencia notarial previa',
        detail:
          'El notario elegido por el comprador comprueba gratis que comprendes cláusulas, TAE y escenarios de cuota.',
      },
      {
        id: 'ps-payment',
        title: 'Confirmar medio de pago y provisión de fondos final',
        detail:
          'Coordina con la gestoría cheque nominativo o transferencia OMF y cancelación registral si existe carga previa.',
      },
    ],
  },
];

export const KIT_SAVINGS_PRACTICAL_RULES: string[] = [
  'Automatiza la transferencia mensual al fondo de entrada el mismo día que cobras la nómina.',
  'Mantén el fondo de vivienda separado de tu cuenta de gasto diario y de tu colchón de emergencia.',
  'Destina el 50 %-70 % de pagas extras o devoluciones de IRPF a acelerar el hito siguiente.',
  'Prioriza cuentas remuneradas o depósitos sin riesgo de pérdida de capital si compras en menos de 3 años.',
];

interface ScenarioInputPayload {
  name: string;
  propertyPrice: number;
  downPaymentAvailable: number;
  expenseRatePercent: number;
  annualInterestRate: number;
  durationYears: number;
}

interface SavedScenarioPayload {
  id: string;
  input: ScenarioInputPayload;
  inComparator: boolean;
  createdAt: string;
  updatedAt: string;
}

interface KitFinancialStatePayload {
  mortgage: {
    monthlyNetIncome: number;
    existingMonthlyDebt: number;
    availableSavings: number;
    propertyPrice: number;
    annualInterestRate: number;
    durationYears: number;
    financingPercentage: number;
    maxDtiRatio: number;
    estimatedExpenseRate: number;
  };
  purchaseCosts: {
    propertyPrice: number;
    community: string;
    propertyType: 'second-hand' | 'new';
    itpRatePercent: number;
    ivaRatePercent: number;
    ajdRatePercent: number;
    notaryFee: number;
    registryFee: number;
    appraisalFee: number;
    agencyFee: number;
    otherFees: number;
  };
  savings: {
    currentSavings: number;
    monthlySavings: number;
    annualInterestRate: number;
    targetAmount: number;
    targetDate: string;
  };
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function formatNumberES(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

function formatPercentES(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${formatNumberES(safe, decimals)} %`;
}

function formatMonthsDuration(totalMonths: number): string {
  if (!Number.isFinite(totalMonths) || totalMonths <= 0) return '0 meses';
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) return `${months} ${months === 1 ? 'mes' : 'meses'}`;
  if (months === 0) return `${years} ${years === 1 ? 'año' : 'años'}`;
  return `${years} ${years === 1 ? 'año' : 'años'} y ${months} ${months === 1 ? 'mes' : 'meses'}`;
}

function pdfEUR(value: number, decimals = 0): string {
  return `${formatNumberES(value, decimals)} EUR`;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  if (
    raw.includes(';') ||
    raw.includes('"') ||
    raw.includes('\n') ||
    raw.includes('\r')
  ) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function csvDecimal(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(decimals).replace('.', ',');
}

function formatIsoDateES(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function sanitizeScenarioRecords(raw: unknown, maxCount = 50): SavedScenarioPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedScenarioPayload[] = [];
  for (const item of raw.slice(0, maxCount)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const inp = rec.input as Record<string, unknown> | undefined;
    if (!inp || typeof inp !== 'object') continue;
    const price = clamp(inp.propertyPrice, 1000, 100_000_000, 230000);
    const down = clamp(inp.downPaymentAvailable, 0, price, 46000);
    out.push({
      id: typeof rec.id === 'string' ? rec.id.slice(0, 128) : `scn_${out.length + 1}`,
      input: {
        name:
          typeof inp.name === 'string' && inp.name.trim()
            ? inp.name.trim().slice(0, 120)
            : `Vivienda ${out.length + 1}`,
        propertyPrice: price,
        downPaymentAvailable: down,
        expenseRatePercent: clamp(inp.expenseRatePercent, 0, 30, 10),
        annualInterestRate: clamp(inp.annualInterestRate, 0, 25, 3.1),
        durationYears: Math.round(clamp(inp.durationYears, 1, 40, 30)),
      },
      inComparator: Boolean(rec.inComparator),
      createdAt:
        typeof rec.createdAt === 'string' ? rec.createdAt.slice(0, 40) : new Date().toISOString(),
      updatedAt:
        typeof rec.updatedAt === 'string' ? rec.updatedAt.slice(0, 40) : new Date().toISOString(),
    });
  }
  return out;
}

function sanitizeKitState(raw: unknown): KitFinancialStatePayload {
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const m =
    root.mortgage && typeof root.mortgage === 'object'
      ? (root.mortgage as Record<string, unknown>)
      : {};
  const p =
    root.purchaseCosts && typeof root.purchaseCosts === 'object'
      ? (root.purchaseCosts as Record<string, unknown>)
      : {};
  const s =
    root.savings && typeof root.savings === 'object'
      ? (root.savings as Record<string, unknown>)
      : {};

  const defaultFuture = new Date();
  defaultFuture.setMonth(defaultFuture.getMonth() + 36);
  const fallbackTargetDate = `${defaultFuture.getFullYear()}-${String(
    defaultFuture.getMonth() + 1
  ).padStart(2, '0')}`;
  const rawDate = typeof s.targetDate === 'string' ? s.targetDate.trim() : '';
  const targetDate = /^\d{4}-\d{2}$/.test(rawDate) ? rawDate : fallbackTargetDate;

  return {
    mortgage: {
      monthlyNetIncome: clamp(m.monthlyNetIncome, 1, 5_000_000, 3100),
      existingMonthlyDebt: clamp(m.existingMonthlyDebt, 0, 2_000_000, 0),
      availableSavings: clamp(m.availableSavings, 0, 250_000_000, 60000),
      propertyPrice: clamp(m.propertyPrice, 1000, 100_000_000, 230000),
      annualInterestRate: clamp(m.annualInterestRate, 0, 25, 3.1),
      durationYears: Math.round(clamp(m.durationYears, 1, 40, 30)),
      financingPercentage: clamp(m.financingPercentage, 1, 100, 80),
      maxDtiRatio: clamp(m.maxDtiRatio, 1, 60, 35),
      estimatedExpenseRate: clamp(m.estimatedExpenseRate, 0, 30, 10),
    },
    purchaseCosts: {
      propertyPrice: clamp(p.propertyPrice, 1000, 100_000_000, 230000),
      community:
        typeof p.community === 'string' && p.community.trim()
          ? p.community.trim().slice(0, 60)
          : 'Madrid (Comunidad de)',
      propertyType: p.propertyType === 'new' ? 'new' : 'second-hand',
      itpRatePercent: clamp(p.itpRatePercent, 0, 25, 6),
      ivaRatePercent: clamp(p.ivaRatePercent, 0, 25, 10),
      ajdRatePercent: clamp(p.ajdRatePercent, 0, 10, 0.75),
      notaryFee: clamp(p.notaryFee, 0, 1_000_000, 900),
      registryFee: clamp(p.registryFee, 0, 1_000_000, 550),
      appraisalFee: clamp(p.appraisalFee, 0, 1_000_000, 400),
      agencyFee: clamp(p.agencyFee, 0, 1_000_000, 450),
      otherFees: clamp(p.otherFees, 0, 1_000_000, 200),
    },
    savings: {
      currentSavings: clamp(s.currentSavings, 0, 250_000_000, 35000),
      monthlySavings: clamp(s.monthlySavings, 0, 5_000_000, 950),
      annualInterestRate: clamp(s.annualInterestRate, 0, 25, 2),
      targetAmount: clamp(s.targetAmount, 1, 250_000_000, 69000),
      targetDate,
    },
  };
}

function calculatePropertyScenarioServer(input: ScenarioInputPayload) {
  const price = Math.max(0, input.propertyPrice);
  const downPayment = Math.min(price, Math.max(0, input.downPaymentAvailable));
  const loanAmount = Math.max(0, price - downPayment);
  const financingPercentage = price > 0 ? (loanAmount / price) * 100 : 0;
  const estimatedExpenses = (price * input.expenseRatePercent) / 100;
  const totalInitialCashNeeded = downPayment + estimatedExpenses;
  const n = input.durationYears * 12;
  const r = input.annualInterestRate / 100 / 12;
  let monthlyPayment = 0;
  if (loanAmount > 0 && n > 0) {
    if (r === 0) {
      monthlyPayment = loanAmount / n;
    } else {
      const factor = Math.pow(1 + r, n);
      monthlyPayment = (loanAmount * (r * factor)) / (factor - 1);
    }
  }
  const totalLoanCost = monthlyPayment * n;
  const totalInterestPaid = Math.max(0, totalLoanCost - loanAmount);
  const totalEstimatedCost = downPayment + estimatedExpenses + totalLoanCost;
  return {
    loanAmount,
    financingPercentage,
    estimatedExpenses,
    totalInitialCashNeeded,
    monthlyPayment,
    totalInterestPaid,
    totalLoanCost,
    totalEstimatedCost,
  };
}

function calculateMortgageForKit(m: KitFinancialStatePayload['mortgage']) {
  const loanAmount = (m.propertyPrice * m.financingPercentage) / 100;
  const n = m.durationYears * 12;
  const r = m.annualInterestRate / 100 / 12;
  let monthlyPayment = 0;
  if (loanAmount > 0 && n > 0) {
    if (r === 0) {
      monthlyPayment = loanAmount / n;
    } else {
      const factor = Math.pow(1 + r, n);
      monthlyPayment = (loanAmount * (r * factor)) / (factor - 1);
    }
  }
  const requiredDownPayment = Math.max(0, m.propertyPrice - loanAmount);
  const estimatedPurchaseExpenses = (m.propertyPrice * m.estimatedExpenseRate) / 100;
  const totalCashNeeded = requiredDownPayment + estimatedPurchaseExpenses;
  return {
    loanAmount,
    monthlyPayment,
    requiredDownPayment,
    estimatedPurchaseExpenses,
    totalCashNeeded,
  };
}

function calculateCostsForKit(p: KitFinancialStatePayload['purchaseCosts']) {
  let primaryTaxLabel = `ITP estimado (${formatPercentES(p.itpRatePercent, 2)})`;
  let primaryTaxAmount = (p.propertyPrice * p.itpRatePercent) / 100;
  let secondaryTaxLabel: string | null = null;
  let secondaryTaxAmount = 0;
  if (p.propertyType === 'new') {
    primaryTaxLabel = `IVA estimado (${formatPercentES(p.ivaRatePercent, 2)})`;
    primaryTaxAmount = (p.propertyPrice * p.ivaRatePercent) / 100;
    secondaryTaxLabel = `AJD estimado (${formatPercentES(p.ajdRatePercent, 2)})`;
    secondaryTaxAmount = (p.propertyPrice * p.ajdRatePercent) / 100;
  }
  const totalTaxes = primaryTaxAmount + secondaryTaxAmount;
  const totalAdminFees =
    p.notaryFee + p.registryFee + p.appraisalFee + p.agencyFee + p.otherFees;
  return {
    primaryTaxLabel,
    primaryTaxAmount,
    secondaryTaxLabel,
    secondaryTaxAmount,
    totalPurchaseCosts: totalTaxes + totalAdminFees,
  };
}

function calculateSavingsForKit(s: KitFinancialStatePayload['savings']) {
  const targetAlreadyReached = s.currentSavings >= s.targetAmount && s.targetAmount > 0;
  const rMonth = s.annualInterestRate / 100 / 12;
  let monthsToTarget: number | null = targetAlreadyReached ? 0 : null;
  let balance = s.currentSavings;
  let month = 0;
  while (month < 600 && monthsToTarget === null) {
    month += 1;
    balance = balance + balance * rMonth + s.monthlySavings;
    if (balance >= s.targetAmount && s.targetAmount > 0) {
      monthsToTarget = month;
    }
    if (s.monthlySavings === 0 && rMonth === 0 && month >= 36) break;
  }

  const match = /^(\d{4})-(\d{2})$/.exec(s.targetDate);
  const now = new Date();
  const monthsUntilDate = match
    ? Math.max(
        1,
        Number(match[1]) * 12 +
          (Number(match[2]) - 1) -
          (now.getFullYear() * 12 + now.getMonth())
      )
    : 36;
  const compoundFactor = Math.pow(1 + rMonth, monthsUntilDate);
  const futureCurrent = s.currentSavings * compoundFactor;
  let requiredMonthlySavingsForDate = 0;
  if (s.targetAmount > futureCurrent && monthsUntilDate > 0) {
    requiredMonthlySavingsForDate =
      rMonth === 0
        ? (s.targetAmount - futureCurrent) / monthsUntilDate
        : (s.targetAmount - futureCurrent) / ((compoundFactor - 1) / rMonth);
  }

  const estimatedCompletionLabel = targetAlreadyReached
    ? 'Objetivo ya alcanzado'
    : monthsToTarget !== null
      ? (() => {
          const target = new Date(now.getFullYear(), now.getMonth() + monthsToTarget, 1);
          return new Intl.DateTimeFormat('es-ES', {
            month: 'long',
            year: 'numeric',
          }).format(target);
        })()
      : 'No alcanzable en 50 años con los datos actuales';

  return {
    monthsToTarget,
    requiredMonthlySavingsForDate,
    estimatedCompletionLabel,
  };
}

function buildComparisonTemplateRows(compared: SavedScenarioPayload[]) {
  const rows = compared.slice(0, 5).map((rec) => {
    const calc = calculatePropertyScenarioServer(rec.input);
    return {
      label: rec.input.name,
      propertyPrice: rec.input.propertyPrice,
      downPayment: rec.input.downPaymentAvailable,
      expenses: calc.estimatedExpenses,
      loanAmount: calc.loanAmount,
      monthlyPayment: calc.monthlyPayment,
      interestRate: rec.input.annualInterestRate,
      durationYears: rec.input.durationYears,
      totalCost: calc.totalEstimatedCost,
      isBlank: false,
    };
  });
  while (rows.length < 5) {
    rows.push({
      label: `Vivienda ${rows.length + 1} (por rellenar)`,
      propertyPrice: 0,
      downPayment: 0,
      expenses: 0,
      loanAmount: 0,
      monthlyPayment: 0,
      interestRate: 0,
      durationYears: 0,
      totalCost: 0,
      isBlank: true,
    });
  }
  return rows;
}

function buildBudgetTemplateRows(state: KitFinancialStatePayload) {
  const costs = calculateCostsForKit(state.purchaseCosts);
  const mortgageForBudget = calculateMortgageForKit({
    ...state.mortgage,
    propertyPrice: state.purchaseCosts.propertyPrice,
  });
  const totalCashForBudget =
    mortgageForBudget.requiredDownPayment + costs.totalPurchaseCosts;

  return [
    {
      concept: 'Precio de compraventa de la vivienda',
      category: 'Inmueble',
      estimatedEur: state.purchaseCosts.propertyPrice,
      notes: `${state.purchaseCosts.propertyType === 'second-hand' ? 'Segunda mano' : 'Obra nueva'} · ${state.purchaseCosts.community}`,
    },
    {
      concept: costs.primaryTaxLabel,
      category: 'Impuestos',
      estimatedEur: costs.primaryTaxAmount,
      notes: 'Supuesto fiscal configurable según comunidad autónoma y bonificaciones.',
    },
    ...(costs.secondaryTaxLabel
      ? [
          {
            concept: costs.secondaryTaxLabel,
            category: 'Impuestos',
            estimatedEur: costs.secondaryTaxAmount,
            notes: 'Aplicable en obra nueva sobre escritura.',
          },
        ]
      : []),
    {
      concept: 'Notaría',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.notaryFee,
      notes: 'Arancel orientativo de escritura de compraventa.',
    },
    {
      concept: 'Registro de la Propiedad',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.registryFee,
      notes: 'Inscripción de titularidad.',
    },
    {
      concept: 'Tasación homologada',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.appraisalFee,
      notes: 'Exigida por la entidad si solicitas hipoteca.',
    },
    {
      concept: 'Gestoría y tramitación',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.agencyFee,
      notes: 'Liquidación de impuestos e inscripción.',
    },
    {
      concept: 'Otros gastos iniciales (mudanza / altas / pequeños ajustes)',
      category: 'Aranceles y gestión',
      estimatedEur: state.purchaseCosts.otherFees,
      notes: 'Partida editable para no quedar sin margen.',
    },
    {
      concept: `Financiación hipotecaria estimada (${formatPercentES(
        state.mortgage.financingPercentage,
        state.mortgage.financingPercentage % 1 === 0 ? 0 : 2
      )})`,
      category: 'Financiación',
      estimatedEur: mortgageForBudget.loanAmount,
      notes: `Cuota orientativa sobre este importe (${formatNumberES(
        state.mortgage.annualInterestRate,
        2
      )} %, ${state.mortgage.durationYears} años): ${formatNumberES(
        mortgageForBudget.monthlyPayment,
        2
      )} EUR/mes`,
    },
    {
      concept: 'Entrada + Gastos totales (Liquidez necesaria)',
      category: 'Resumen liquidez',
      estimatedEur: totalCashForBudget,
      notes: 'Importe que debes aportar con ahorro propio antes de firmar.',
    },
  ];
}

function buildSavingsPlanServer(state: KitFinancialStatePayload) {
  const mortgage = calculateMortgageForKit(state.mortgage);
  const targetCash = Math.max(state.savings.targetAmount, mortgage.totalCashNeeded);
  const savings = calculateSavingsForKit({
    ...state.savings,
    targetAmount: targetCash,
  });
  const current = state.savings.currentSavings;
  const remaining = Math.max(0, targetCash - current);
  const milestones = [25, 50, 75, 100].map((pct) => {
    const amount = (targetCash * pct) / 100;
    return {
      percent: pct,
      label:
        pct === 100
          ? '100 % · Liquidez completa (entrada + impuestos + gastos)'
          : `${pct} % del objetivo de compra`,
      targetBalanceEur: amount,
      status: current >= amount ? ('Alcanzado' as const) : ('Pendiente' as const),
    };
  });

  return {
    targetCashNeededEur: targetCash,
    currentSavingsEur: current,
    remainingToSaveEur: remaining,
    monthlySavingsEur: state.savings.monthlySavings,
    requiredMonthlyForDateEur: savings.requiredMonthlySavingsForDate,
    targetDate: state.savings.targetDate,
    estimatedCompletionLabel: savings.estimatedCompletionLabel,
    monthsToTarget: savings.monthsToTarget,
    milestones,
    practicalRules: KIT_SAVINGS_PRACTICAL_RULES,
  };
}

function buildKitPdfBuffer(
  state: KitFinancialStatePayload,
  comparedScenarios: SavedScenarioPayload[]
): Buffer {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  const drawSectionTitle = (num: string, title: string, subtitle?: string) => {
    ensureSpace(18);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(11, 27, 50);
    doc.text(`${num}. ${title}`, margin, y);
    y += 5;
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      const lines = doc.splitTextToSize(subtitle, contentWidth);
      doc.text(lines, margin, y);
      y += lines.length * 4 + 2;
    }
  };

  const drawChecklistBlock = (section: KitChecklistSection) => {
    drawSectionTitle(section.number, section.title, section.subtitle);
    for (const item of section.items) {
      const detailLines = doc.splitTextToSize(item.detail, contentWidth - 9);
      ensureSpace(7 + detailLines.length * 4);
      doc.setDrawColor(148, 163, 184);
      doc.rect(margin, y - 3, 3.4, 3.4);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(11, 27, 50);
      doc.text(item.title, margin + 6, y);
      y += 4.3;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(detailLines, margin + 6, y);
      y += detailLines.length * 3.9 + 2.5;
    }
    y += 2;
  };

  doc.setFillColor(11, 27, 50);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FinanTool · Kit Completo de Compra de Vivienda', margin, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const generatedAt = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long',
  }).format(new Date());
  doc.text(
    `Checklists, plantillas financieras y plan de ahorro personalizados · ${generatedAt}`,
    margin,
    24
  );

  y = 44;
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[0]);
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[1]);
  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[2]);

  const compRows = buildComparisonTemplateRows(comparedScenarios);
  drawSectionTitle(
    '04',
    'Plantilla de comparación de inmuebles',
    'Incluye tus escenarios activos del comparador y filas en blanco para visitas nuevas.'
  );
  for (const row of compRows) {
    const summaryLine = row.isBlank
      ? 'Precio: ________ EUR  |  Entrada: ________ EUR  |  Cuota: ________ EUR/mes  |  Coste total: ________ EUR'
      : `Precio: ${pdfEUR(row.propertyPrice)}  |  Entrada: ${pdfEUR(row.downPayment)}  |  Gastos: ${pdfEUR(row.expenses)}  |  Cuota: ${pdfEUR(row.monthlyPayment, 2)}/mes  |  Coste total: ${pdfEUR(row.totalCost)}`;
    const summaryLines = doc.splitTextToSize(summaryLine, contentWidth - 4);
    const boxHeight = 7 + summaryLines.length * 3.8;
    ensureSpace(boxHeight + 4);
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y - 3.5, contentWidth, boxHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(11, 27, 50);
    doc.text(doc.splitTextToSize(row.label, contentWidth - 4)[0], margin + 2, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(summaryLines, margin + 2, y);
    y += summaryLines.length * 3.8 + 3;
  }

  const budgetRows = buildBudgetTemplateRows(state);
  drawSectionTitle(
    '05',
    'Plantilla de presupuesto de compraventa',
    'Pre-rellenada con tus parámetros actuales de gastos e hipoteca para revisar antes de ofertar.'
  );
  for (const item of budgetRows) {
    const conceptText = `${item.concept} (${item.category})`;
    const conceptLines = doc.splitTextToSize(conceptText, contentWidth - 36);
    const notesLines = doc.splitTextToSize(item.notes, contentWidth - 8);
    ensureSpace(conceptLines.length * 4 + notesLines.length * 3.6 + 3);
    doc.setFont('helvetica', item.category === 'Resumen liquidez' ? 'bold' : 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(11, 27, 50);
    doc.text(conceptLines, margin, y);
    doc.text(pdfEUR(item.estimatedEur), pageWidth - margin, y, { align: 'right' });
    y += conceptLines.length * 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(notesLines, margin, y);
    y += notesLines.length * 3.6 + 2;
  }

  const plan = buildSavingsPlanServer(state);
  drawSectionTitle(
    '06',
    'Plan de ahorro para la entrada',
    'Hoja de ruta mensual con hitos progresivos para reunir la liquidez inicial necesaria.'
  );
  ensureSpace(24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(11, 27, 50);
  doc.text(
    `Objetivo de liquidez: ${pdfEUR(plan.targetCashNeededEur)}  |  Ahorro actual: ${pdfEUR(plan.currentSavingsEur)}  |  Pendiente: ${pdfEUR(plan.remainingToSaveEur)}`,
    margin,
    y
  );
  y += 5;
  doc.text(
    `Ritmo actual: ${pdfEUR(plan.monthlySavingsEur)}/mes  |  Plazo estimado: ${
      plan.monthsToTarget !== null
        ? formatMonthsDuration(plan.monthsToTarget)
        : plan.estimatedCompletionLabel
    }  |  Meta ${plan.targetDate}: ${pdfEUR(plan.requiredMonthlyForDateEur)}/mes`,
    margin,
    y
  );
  y += 6;
  for (const ms of plan.milestones) {
    ensureSpace(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`${ms.label} — [${ms.status}]`, margin + 2, y);
    doc.text(pdfEUR(ms.targetBalanceEur), pageWidth - margin, y, { align: 'right' });
    y += 5;
  }
  y += 2;
  for (const rule of plan.practicalRules) {
    const rLines = doc.splitTextToSize(`• ${rule}`, contentWidth - 4);
    ensureSpace(rLines.length * 4 + 2);
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(rLines, margin + 2, y);
    y += rLines.length * 3.8 + 1.5;
  }

  drawChecklistBlock(KIT_CHECKLIST_SECTIONS[3]);

  ensureSpace(14);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const disclaimer = doc.splitTextToSize(
    'Aviso informativo: este kit es material de apoyo para planificación financiera personal. No sustituye asesoramiento jurídico, fiscal o notarial oficial ni constituye oferta hipotecaria vinculante.',
    contentWidth
  );
  doc.text(disclaimer, margin, y);

  return Buffer.from(doc.output('arraybuffer'));
}

function buildKitCsvString(
  state: KitFinancialStatePayload,
  comparedScenarios: SavedScenarioPayload[]
): string {
  const rows: string[] = [];
  const pushRow = (cells: (string | number)[]) => {
    rows.push(cells.map(escapeCsvCell).join(';'));
  };

  pushRow(['FINANTOOL - PLANTILLAS DEL KIT DE COMPRA DE VIVIENDA']);
  pushRow([]);
  pushRow(['1. PLANTILLA DE COMPARACION DE INMUEBLES']);
  pushRow([
    'Inmueble / Escenario',
    'Precio de compra (EUR)',
    'Entrada disponible (EUR)',
    'Gastos e impuestos (EUR)',
    'Importe hipoteca (EUR)',
    'Cuota mensual (EUR)',
    'Tipo de interes (%)',
    'Plazo (anos)',
    'Coste total estimado (EUR)',
    'Comunidad mensual (EUR)',
    'IBI anual (EUR)',
    'Notas de visita',
  ]);
  for (const item of buildComparisonTemplateRows(comparedScenarios)) {
    pushRow([
      item.label,
      !item.isBlank ? csvDecimal(item.propertyPrice, 2) : '',
      !item.isBlank ? csvDecimal(item.downPayment, 2) : '',
      !item.isBlank ? csvDecimal(item.expenses, 2) : '',
      !item.isBlank ? csvDecimal(item.loanAmount, 2) : '',
      !item.isBlank ? csvDecimal(item.monthlyPayment, 2) : '',
      !item.isBlank ? csvDecimal(item.interestRate, 2) : '',
      !item.isBlank ? item.durationYears : '',
      !item.isBlank ? csvDecimal(item.totalCost, 2) : '',
      '',
      '',
      '',
    ]);
  }
  pushRow([]);
  pushRow(['2. PLANTILLA DE PRESUPUESTO DE COMPRAVENTA']);
  pushRow([
    'Concepto',
    'Categoria',
    'Importe estimado (EUR)',
    'Importe real cerrado (EUR)',
    'Observaciones',
  ]);
  for (const b of buildBudgetTemplateRows(state)) {
    pushRow([b.concept, b.category, csvDecimal(b.estimatedEur, 2), '', b.notes]);
  }
  pushRow([]);
  const plan = buildSavingsPlanServer(state);
  pushRow(['3. PLAN DE AHORRO PARA LA ENTRADA']);
  pushRow(['Hito', 'Objetivo acumulado (EUR)', 'Estado actual', 'Fecha prevista']);
  for (const m of plan.milestones) {
    pushRow([m.label, csvDecimal(m.targetBalanceEur, 2), m.status, plan.targetDate]);
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

function buildKitTxtString(
  state: KitFinancialStatePayload,
  comparedScenarios: SavedScenarioPayload[]
): string {
  const lines: string[] = [];
  lines.push('====================================================================');
  lines.push('FINANTOOL — KIT COMPLETO DE COMPRA DE VIVIENDA');
  lines.push('====================================================================');
  lines.push('');

  for (const sec of KIT_CHECKLIST_SECTIONS) {
    lines.push(`${sec.number}. ${sec.title.toUpperCase()}`);
    lines.push(sec.subtitle);
    lines.push('--------------------------------------------------------------------');
    for (const item of sec.items) {
      lines.push(`[ ] ${item.title}`);
      lines.push(`    ${item.detail}`);
    }
    lines.push('');
  }

  lines.push('04. PLANTILLA DE COMPARACION DE INMUEBLES');
  lines.push('--------------------------------------------------------------------');
  for (const row of buildComparisonTemplateRows(comparedScenarios)) {
    lines.push(
      row.isBlank
        ? `- ${row.label}: Precio ____ EUR | Entrada ____ EUR | Cuota ____ EUR/mes | Total ____ EUR`
        : `- ${row.label}: Precio ${pdfEUR(row.propertyPrice)} | Entrada ${pdfEUR(row.downPayment)} | Gastos ${pdfEUR(row.expenses)} | Hipoteca ${pdfEUR(row.loanAmount)} | Cuota ${pdfEUR(row.monthlyPayment, 2)}/mes | Coste total ${pdfEUR(row.totalCost)}`
    );
  }
  lines.push('');

  lines.push('05. PLANTILLA DE PRESUPUESTO DE COMPRAVENTA');
  lines.push('--------------------------------------------------------------------');
  for (const b of buildBudgetTemplateRows(state)) {
    lines.push(`- ${b.concept}: ${pdfEUR(b.estimatedEur)} (${b.notes})`);
  }
  lines.push('');

  const plan = buildSavingsPlanServer(state);
  lines.push('06. PLAN DE AHORRO PARA LA ENTRADA');
  lines.push('--------------------------------------------------------------------');
  lines.push(`Objetivo liquidez inicial: ${pdfEUR(plan.targetCashNeededEur)}`);
  lines.push(`Ahorro actual: ${pdfEUR(plan.currentSavingsEur)}`);
  lines.push(`Pendiente por ahorrar: ${pdfEUR(plan.remainingToSaveEur)}`);
  lines.push(`Ahorro mensual actual: ${pdfEUR(plan.monthlySavingsEur)}/mes`);
  lines.push(
    `Ahorro mensual necesario para ${plan.targetDate}: ${pdfEUR(plan.requiredMonthlyForDateEur)}/mes`
  );
  for (const ms of plan.milestones) {
    lines.push(
      `  [${ms.status === 'Alcanzado' ? 'x' : ' '}] ${ms.label}: ${pdfEUR(ms.targetBalanceEur)}`
    );
  }
  lines.push('');
  lines.push(
    'Aviso informativo: documento orientativo sin validez fiscal ni vinculacion bancaria.'
  );
  return lines.join('\n');
}

function buildScenariosCsvServer(records: SavedScenarioPayload[]): string {
  const headers = [
    'Escenario',
    'En comparador',
    'Precio de compra (EUR)',
    'Entrada disponible (EUR)',
    'Gastos e impuestos (%)',
    'Gastos e impuestos (EUR)',
    'Liquidez inicial necesaria (EUR)',
    'Importe hipoteca (EUR)',
    'Financiacion (%)',
    'Tipo de interes anual (%)',
    'Plazo (anos)',
    'Cuota mensual (EUR)',
    'Intereses totales (EUR)',
    'Coste total estimado (EUR)',
    'Fecha de creacion',
    'Ultima modificacion',
  ];

  const rows = records.map((rec) => {
    const calc = calculatePropertyScenarioServer(rec.input);
    return [
      rec.input.name,
      rec.inComparator ? 'Si' : 'No',
      csvDecimal(rec.input.propertyPrice, 2),
      csvDecimal(rec.input.downPaymentAvailable, 2),
      csvDecimal(rec.input.expenseRatePercent, 2),
      csvDecimal(calc.estimatedExpenses, 2),
      csvDecimal(calc.totalInitialCashNeeded, 2),
      csvDecimal(calc.loanAmount, 2),
      csvDecimal(calc.financingPercentage, 2),
      csvDecimal(rec.input.annualInterestRate, 2),
      String(Math.round(rec.input.durationYears)),
      csvDecimal(calc.monthlyPayment, 2),
      csvDecimal(calc.totalInterestPaid, 2),
      csvDecimal(calc.totalEstimatedCost, 2),
      formatIsoDateES(rec.createdAt),
      formatIsoDateES(rec.updatedAt),
    ]
      .map(escapeCsvCell)
      .join(';');
  });

  const csvBody = [headers.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
  return `\uFEFF${csvBody}`;
}

export interface KitRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  readEntitlements?: (uid: string) => Promise<ServerAccountEntitlements>;
  analyzeDocumentFn?: KitDocumentAnalyzeFn;
  documentDailyLimit?: number;
  nowMs?: () => number;
}

export interface ComparatorRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  readEntitlements?: (uid: string) => Promise<ServerAccountEntitlements>;
}

export function createKitRouter(deps: KitRouterDeps = {}): Router {
  const router = express.Router();
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const readEntitlements =
    deps.readEntitlements ?? readUserEntitlementsFromFirestore;
  const analyzeDocumentFn =
    deps.analyzeDocumentFn ?? analyzeKitDocumentWithGemini;
  const documentDailyLimit =
    deps.documentDailyLimit ?? KIT_DOCUMENT_DEFAULT_DAILY_LIMIT;
  const nowMs = deps.nowMs ?? (() => Date.now());
  const quotaTracker = new KitDocumentQuotaTracker();

  router.get(
    '/content',
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      try {
        const account = await readEntitlements(uid);
        if (!account.entitlements.homebuyerKit) {
          res.status(403).json({
            error:
              'Necesitas adquirir el Kit de compra de vivienda (29 € pago único) para acceder a este contenido.',
            code: 'KIT_PURCHASE_REQUIRED',
          });
          return;
        }

        res.status(200).json({
          sections: KIT_CHECKLIST_SECTIONS,
          practicalRules: KIT_SAVINGS_PRACTICAL_RULES,
        });
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo cargar el contenido del Kit de compra.',
          code: 'KIT_CONTENT_ERROR',
        });
      }
    }
  );

  router.post(
    '/download',
    express.json({ limit: '64kb' }),
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      try {
        const account = await readEntitlements(uid);
        if (!account.entitlements.homebuyerKit) {
          res.status(403).json({
            error:
              'Necesitas adquirir el Kit de compra de vivienda (29 € pago único) para descargar estos archivos.',
            code: 'KIT_PURCHASE_REQUIRED',
          });
          return;
        }

        const body =
          req.body && typeof req.body === 'object'
            ? (req.body as Record<string, unknown>)
            : {};
        const format = body.format;
        if (format !== 'pdf' && format !== 'csv' && format !== 'txt') {
          res.status(400).json({
            error: 'Formato de descarga no válido. Usa pdf, csv o txt.',
            code: 'INVALID_DOWNLOAD_FORMAT',
          });
          return;
        }

        const safeState = sanitizeKitState(body.state);
        const safeScenarios = sanitizeScenarioRecords(body.comparedScenarios, 5);
        const datePart = new Date().toISOString().slice(0, 10);

        if (format === 'pdf') {
          const buffer = buildKitPdfBuffer(safeState, safeScenarios);
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="FinanTool-Kit-Compra-${datePart}.pdf"`
          );
          res.status(200).send(buffer);
          return;
        }

        if (format === 'csv') {
          const csv = buildKitCsvString(safeState, safeScenarios);
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="FinanTool-Kit-Plantillas-Excel-${datePart}.csv"`
          );
          res.status(200).send(csv);
          return;
        }

        const txt = buildKitTxtString(safeState, safeScenarios);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="FinanTool-Kit-Checklists-${datePart}.txt"`
        );
        res.status(200).send(txt);
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo generar la descarga del Kit de compra.',
          code: 'KIT_DOWNLOAD_ERROR',
        });
      }
    }
  );

  router.post(
    '/analyze-document',
    express.json({ limit: '6mb' }),
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      try {
        const account = await readEntitlements(uid);
        if (!account.entitlements.homebuyerKit) {
          res.status(403).json({
            error:
              'El analizador documental con IA forma parte exclusiva del Homebuyer Kit (29 € pago único). La suscripción Premium no incluye este producto independiente.',
            code: 'KIT_PURCHASE_REQUIRED',
          });
          return;
        }

        const normalizedInput = validateAndNormalizeKitDocumentInput(req.body);
        const quota = quotaTracker.checkAndConsume(uid, documentDailyLimit, nowMs());
        if (!quota.allowed) {
          res.status(429).json({
            error: quota.message,
            code: quota.code,
            quota: {
              usedToday: quota.used,
              dailyLimit: quota.limit,
              remainingToday: Math.max(0, quota.limit - quota.used),
            },
          });
          return;
        }

        const analysis = await analyzeDocumentFn(normalizedInput);
        res.status(200).json({
          analysis,
          quota: {
            usedToday: quota.used,
            dailyLimit: quota.limit,
            remainingToday: Math.max(0, quota.limit - quota.used),
          },
        });
      } catch (error) {
        if (error instanceof KitDocumentValidationError) {
          res.status(error.httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo completar el análisis del documento.',
          code: 'KIT_DOCUMENT_ANALYZE_ERROR',
        });
      }
    }
  );

  return router;
}

export function createComparatorRouter(
  deps: ComparatorRouterDeps = {}
): Router {
  const router = express.Router();
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const readEntitlements =
    deps.readEntitlements ?? readUserEntitlementsFromFirestore;

  router.post(
    '/export-csv',
    express.json({ limit: '64kb' }),
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      try {
        const account = await readEntitlements(uid);
        if (!account.entitlements.csvExport) {
          res.status(403).json({
            error:
              'La exportación CSV de viviendas e historial requiere una suscripción FinanTool Premium activa.',
            code: 'PREMIUM_REQUIRED',
          });
          return;
        }

        const body =
          req.body && typeof req.body === 'object'
            ? (req.body as Record<string, unknown>)
            : {};
        const mode = body.mode === 'all' ? 'all' : 'compared';
        const records = sanitizeScenarioRecords(body.records, 50);

        if (records.length === 0) {
          res.status(400).json({
            error: 'No hay escenarios válidos para exportar en CSV.',
            code: 'EMPTY_SCENARIOS',
          });
          return;
        }

        const csv = buildScenariosCsvServer(records);
        const datePart = new Date().toISOString().slice(0, 10);
        const prefix =
          mode === 'compared'
            ? 'FinanTool-Comparador-Viviendas'
            : 'FinanTool-Historial-Escenarios';

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${prefix}-${datePart}.csv"`
        );
        res.status(200).send(csv);
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo generar el archivo CSV.',
          code: 'COMPARATOR_CSV_ERROR',
        });
      }
    }
  );

  return router;
}
