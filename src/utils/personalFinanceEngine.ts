export type ExpenseCategory =
  | 'vivienda'
  | 'alimentacion'
  | 'transporte'
  | 'suministros'
  | 'ocio'
  | 'salud'
  | 'suscripciones'
  | 'educacion'
  | 'deudas'
  | 'otros';

export const EXPENSE_CATEGORIES: ReadonlyArray<{
  id: ExpenseCategory;
  label: string;
}> = [
  { id: 'vivienda', label: 'Vivienda y alquiler' },
  { id: 'alimentacion', label: 'Alimentación y súper' },
  { id: 'transporte', label: 'Transporte y movilidad' },
  { id: 'suministros', label: 'Suministros y hogar' },
  { id: 'ocio', label: 'Ocio y restauración' },
  { id: 'salud', label: 'Salud y seguros' },
  { id: 'suscripciones', label: 'Suscripciones y digital' },
  { id: 'educacion', label: 'Formación y familia' },
  { id: 'deudas', label: 'Cuotas y préstamos' },
  { id: 'otros', label: 'Otros gastos' },
];

export interface DebtObligation {
  id: string;
  name: string;
  balance: number;
  monthlyPayment: number;
  annualInterestRate: number;
}

export interface FinanceTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'income' | 'expense';
  category: ExpenseCategory | 'ingresos';
  description: string;
  amount: number; // positive EUR
  recurring?: boolean;
}

export type FinancialGoalType =
  | 'home'
  | 'car'
  | 'savings_milestone'
  | 'emergency_fund'
  | 'debt_payoff'
  | 'net_worth';

export interface FinancialGoal {
  id: string;
  type: FinancialGoalType;
  title: string;
  targetAmount: number;
  currentAllocated: number;
  targetMonths: number;
  monthlyContribution: number;
  expectedAnnualReturnPercent: number;
}

export interface MonthlyNetWorthSnapshot {
  month: string; // YYYY-MM
  netWorth: number;
  liquidCash: number;
  investments: number;
  totalDebt: number;
  savingsRatePercent: number;
}

export interface PersonalFinanceProfile {
  monthlyNetIncome: number;
  otherAnnualIncome: number;
  monthlyFixedExpenses: number;
  monthlyVariableExpenses: number;
  liquidCash: number;
  investments: number;
  realEstateAssets: number;
  otherAssets: number;
  debts: DebtObligation[];
  monthlyBudgets: Partial<Record<ExpenseCategory, number>>;
  currentAge: number;
  targetRetirementAge: number;
  inflationRatePercent: number;
  expectedInvestmentReturnPercent: number;
  safeWithdrawalRatePercent: number;
}

export interface PersonalFinanceWorkspace {
  profile: PersonalFinanceProfile;
  transactions: FinanceTransaction[];
  goals: FinancialGoal[];
  snapshots: MonthlyNetWorthSnapshot[];
  updatedAt: string;
}

export function createEmptyPersonalFinanceWorkspace(): PersonalFinanceWorkspace {
  return {
    profile: {
      monthlyNetIncome: 0,
      otherAnnualIncome: 0,
      monthlyFixedExpenses: 0,
      monthlyVariableExpenses: 0,
      liquidCash: 0,
      investments: 0,
      realEstateAssets: 0,
      otherAssets: 0,
      debts: [],
      monthlyBudgets: {},
      currentAge: 34,
      targetRetirementAge: 65,
      inflationRatePercent: 2.2,
      expectedInvestmentReturnPercent: 6.0,
      safeWithdrawalRatePercent: 3.5,
    },
    transactions: [],
    goals: [],
    snapshots: [],
    updatedAt: new Date().toISOString(),
  };
}

function clampNonNegative(n: number): number {
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export interface HealthIndicator {
  id: string;
  label: string;
  valueLabel: string;
  status: 'healthy' | 'attention' | 'risk' | 'empty';
  thresholdNote: string;
  explanation: string;
}

export interface DashboardSummary {
  hasUserData: boolean;
  monthlyIncome: number;
  annualIncome: number;
  monthlyFixedExpenses: number;
  monthlyVariableExpenses: number;
  monthlyDebtPayments: number;
  totalMonthlyExpenses: number;
  monthlySavingsCapacity: number;
  annualSavingsCapacity: number;
  savingsRatePercent: number;
  liquidCash: number;
  investments: number;
  realEstateAssets: number;
  otherAssets: number;
  totalAssets: number;
  totalDebt: number;
  netWorth: number;
  emergencyFundMonths: number;
  debtToIncomePercent: number;
  indicators: HealthIndicator[];
  dataRecommendations: string[];
}

export function calculateDashboardSummary(
  profile: PersonalFinanceProfile,
  transactions: FinanceTransaction[] = [],
  referenceMonth?: string
): DashboardSummary {
  const monthKey = referenceMonth || new Date().toISOString().slice(0, 7);
  const monthTxs = transactions.filter((t) => t.date.startsWith(monthKey));
  const txIncome = monthTxs
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + clampNonNegative(t.amount), 0);
  const txExpenses = monthTxs
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + clampNonNegative(t.amount), 0);

  const baseMonthlyIncome =
    clampNonNegative(profile.monthlyNetIncome) +
    clampNonNegative(profile.otherAnnualIncome) / 12;
  const monthlyIncome = baseMonthlyIncome > 0 ? baseMonthlyIncome : txIncome;
  const annualIncome = monthlyIncome * 12;

  const monthlyDebtPayments = profile.debts.reduce(
    (acc, d) => acc + clampNonNegative(d.monthlyPayment),
    0
  );
  const monthlyFixedExpenses = clampNonNegative(profile.monthlyFixedExpenses);
  const monthlyVariableExpenses =
    clampNonNegative(profile.monthlyVariableExpenses) > 0
      ? clampNonNegative(profile.monthlyVariableExpenses)
      : txExpenses;

  const totalMonthlyExpenses =
    monthlyFixedExpenses + monthlyVariableExpenses + monthlyDebtPayments;
  const monthlySavingsCapacity = monthlyIncome - totalMonthlyExpenses;
  const annualSavingsCapacity = monthlySavingsCapacity * 12;
  const savingsRatePercent =
    monthlyIncome > 0 ? (monthlySavingsCapacity / monthlyIncome) * 100 : 0;

  const liquidCash = clampNonNegative(profile.liquidCash);
  const investments = clampNonNegative(profile.investments);
  const realEstateAssets = clampNonNegative(profile.realEstateAssets);
  const otherAssets = clampNonNegative(profile.otherAssets);
  const totalAssets = liquidCash + investments + realEstateAssets + otherAssets;
  const totalDebt = profile.debts.reduce(
    (acc, d) => acc + clampNonNegative(d.balance),
    0
  );
  const netWorth = totalAssets - totalDebt;

  const emergencyFundMonths =
    totalMonthlyExpenses > 0 ? liquidCash / totalMonthlyExpenses : 0;
  const debtToIncomePercent =
    monthlyIncome > 0 ? (monthlyDebtPayments / monthlyIncome) * 100 : 0;

  const hasUserData =
    monthlyIncome > 0 ||
    totalMonthlyExpenses > 0 ||
    totalAssets > 0 ||
    totalDebt > 0 ||
    transactions.length > 0;

  const indicators: HealthIndicator[] = [
    {
      id: 'savings_rate',
      label: 'Tasa de ahorro mensual',
      valueLabel:
        monthlyIncome > 0 ? `${round2(savingsRatePercent).toFixed(1)} %` : 'Sin ingresos',
      status:
        monthlyIncome <= 0
          ? 'empty'
          : savingsRatePercent >= 20
            ? 'healthy'
            : savingsRatePercent >= 10
              ? 'attention'
              : 'risk',
      thresholdNote: 'Referencia orientativa: ≥ 20 % holgada, 10–20 % moderada, < 10 % ajustada.',
      explanation:
        monthlyIncome <= 0
          ? 'Introduce tus ingresos netos mensuales para calcular qué porcentaje consigues retener cada mes.'
          : savingsRatePercent >= 20
            ? 'Tu margen de ahorro mensual te permite construir patrimonio y absorber imprevistos con holgura.'
            : savingsRatePercent >= 10
              ? 'Ahorras cada mes, aunque revisar partidas variables o suscripciones aceleraría tus objetivos.'
              : monthlySavingsCapacity < 0
                ? 'Tus gastos totales superan los ingresos declarados: estás consumiendo liquidez cada mes.'
                : 'Tu margen mensual es estrecho; cualquier gasto extraordinario puede tensar tu liquidez.',
    },
    {
      id: 'emergency_fund',
      label: 'Cobertura de fondo de emergencia',
      valueLabel:
        totalMonthlyExpenses > 0
          ? `${round2(emergencyFundMonths).toFixed(1)} meses`
          : 'Sin gastos',
      status:
        totalMonthlyExpenses <= 0
          ? 'empty'
          : emergencyFundMonths >= 6
            ? 'healthy'
            : emergencyFundMonths >= 3
              ? 'attention'
              : 'risk',
      thresholdNote: 'Referencia orientativa: 3–6 meses de gastos cubiertos en liquidez.',
      explanation:
        totalMonthlyExpenses <= 0
          ? 'Registra tus gastos fijos y variables para medir cuántos meses cubre tu liquidez actual.'
          : emergencyFundMonths >= 6
            ? 'Tu efectivo líquido cubre 6 o más meses de gastos esenciales y recurrentes.'
            : emergencyFundMonths >= 3
              ? 'Cuentas con un colchón base (3–6 meses), suficiente para imprevistos moderados.'
              : 'Tu liquidez cubre menos de 3 meses de gastos; conviene priorizar el colchón de seguridad antes de asumir nueva deuda o inversión ilíquida.',
    },
    {
      id: 'debt_ratio',
      label: 'Carga financiera de deudas',
      valueLabel:
        monthlyIncome > 0
          ? `${round2(debtToIncomePercent).toFixed(1)} %`
          : 'Sin ingresos',
      status:
        monthlyIncome <= 0
          ? 'empty'
          : debtToIncomePercent <= 30
            ? 'healthy'
            : debtToIncomePercent <= 40
              ? 'attention'
              : 'risk',
      thresholdNote: 'Referencia prudencial: ≤ 30 % cómoda, 30–40 % exigente, > 40 % tensión.',
      explanation:
        monthlyIncome <= 0
          ? 'Indica tus ingresos y cuotas de deuda mensuales para medir tu ratio de endeudamiento.'
          : monthlyDebtPayments === 0
            ? 'No tienes cuotas de deuda registradas actualmente.'
            : debtToIncomePercent <= 30
              ? 'Tus cuotas de deuda están dentro del umbral prudencial habitual del 30 % de ingresos netos.'
              : debtToIncomePercent <= 40
                ? 'El peso de tus deudas es relevante; limita tu margen ante subidas de tipos o caídas de ingresos.'
                : 'Superas el 40 % de ingresos destinados a cuotas; conviene priorizar la reducción de deuda cara.',
    },
    {
      id: 'net_worth_composition',
      label: 'Liquidez sobre patrimonio bruto',
      valueLabel:
        totalAssets > 0
          ? `${round2((liquidCash / totalAssets) * 100).toFixed(1)} %`
          : 'Sin activos',
      status:
        totalAssets <= 0
          ? 'empty'
          : liquidCash / totalAssets >= 0.1 && liquidCash / totalAssets <= 0.6
            ? 'healthy'
            : 'attention',
      thresholdNote: 'Equilibrio entre liquidez disponible y capital productivo.',
      explanation:
        totalAssets <= 0
          ? 'Declara tu efectivo, inversiones o inmuebles para analizar la composición de tu patrimonio.'
          : liquidCash / totalAssets > 0.6
            ? 'Más del 60 % de tu patrimonio está en efectivo; la inflación erosiona su poder adquisitivo a largo plazo.'
            : liquidCash / totalAssets < 0.1
              ? 'Menos del 10 % de tus activos es líquido; verifica que tienes acceso rápido a efectivo ante imprevistos.'
              : 'Mantienes una proporción equilibrada entre liquidez inmediata y activos de largo plazo.',
    },
  ];

  const dataRecommendations: string[] = [];
  if (hasUserData) {
    if (monthlySavingsCapacity < 0) {
      dataRecommendations.push(
        `Tu balance mensual es negativo en ${Math.abs(round2(monthlySavingsCapacity)).toLocaleString('es-ES')} €/mes. Revisa primero los gastos variables y suscripciones para recuperar saldo positivo.`
      );
    }
    if (totalMonthlyExpenses > 0 && emergencyFundMonths < 3) {
      const needed = Math.max(0, round2(totalMonthlyExpenses * 3 - liquidCash));
      dataRecommendations.push(
        `Te faltan aproximadamente ${needed.toLocaleString('es-ES')} € en liquidez para completar un fondo de emergencia mínimo de 3 meses.`
      );
    }
    if (
      totalMonthlyExpenses > 0 &&
      emergencyFundMonths > 12 &&
      investments === 0 &&
      liquidCash > 15000
    ) {
      dataRecommendations.push(
        `Mantienes ${round2(emergencyFundMonths).toFixed(1)} meses de gastos en efectivo sin inversiones declaradas. Puedes simular en "Ahorrar vs Invertir" el impacto de la inflación sobre el excedente.`
      );
    }
    const expensiveDebt = profile.debts.find((d) => d.annualInterestRate >= 7 && d.balance > 0);
    if (expensiveDebt) {
      dataRecommendations.push(
        `Tienes una deuda con tipo alto ("${expensiveDebt.name}" al ${expensiveDebt.annualInterestRate}% TIN). Priorizar su amortización ofrece un ahorro garantizado equivalente a ese interés.`
      );
    }
    if (dataRecommendations.length === 0 && monthlySavingsCapacity > 0) {
      dataRecommendations.push(
        `Con tu capacidad actual de ${round2(monthlySavingsCapacity).toLocaleString('es-ES')} €/mes puedes asignar cuotas concretas en el Planificador de Objetivos o comparar decisiones a 5–20 años.`
      );
    }
  }

  return {
    hasUserData,
    monthlyIncome: round2(monthlyIncome),
    annualIncome: round2(annualIncome),
    monthlyFixedExpenses: round2(monthlyFixedExpenses),
    monthlyVariableExpenses: round2(monthlyVariableExpenses),
    monthlyDebtPayments: round2(monthlyDebtPayments),
    totalMonthlyExpenses: round2(totalMonthlyExpenses),
    monthlySavingsCapacity: round2(monthlySavingsCapacity),
    annualSavingsCapacity: round2(annualSavingsCapacity),
    savingsRatePercent: round2(savingsRatePercent),
    liquidCash: round2(liquidCash),
    investments: round2(investments),
    realEstateAssets: round2(realEstateAssets),
    otherAssets: round2(otherAssets),
    totalAssets: round2(totalAssets),
    totalDebt: round2(totalDebt),
    netWorth: round2(netWorth),
    emergencyFundMonths: round2(emergencyFundMonths),
    debtToIncomePercent: round2(debtToIncomePercent),
    indicators,
    dataRecommendations,
  };
}

// ---------------------------------------------------------------------------
// Expense Tracking, Budgets, Recurring Detection & CSV Import
// ---------------------------------------------------------------------------

export interface CategoryBudgetStatus {
  category: ExpenseCategory;
  label: string;
  spent: number;
  budget: number;
  variance: number; // budget - spent (negative = overspent)
  percentUsed: number;
  overspent: boolean;
}

export interface RecurringExpenseMatch {
  description: string;
  category: ExpenseCategory;
  averageAmount: number;
  occurrences: number;
  annualizedCost: number;
}

export interface ExpenseAnalysisResult {
  month: string;
  previousMonth: string;
  monthIncome: number;
  monthExpenses: number;
  monthNetSavings: number;
  previousMonthExpenses: number;
  monthOverMonthDeltaEur: number;
  monthOverMonthDeltaPercent: number | null;
  categoryBreakdown: CategoryBudgetStatus[];
  overspendingAlerts: string[];
  recurringExpenses: RecurringExpenseMatch[];
  projectedMonthEndExpenses: number;
  projectedMonthEndSavings: number;
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
  const prevDate = new Date(Date.UTC(y, m - 2, 1));
  return `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function analyzeExpenseLedger(
  transactions: FinanceTransaction[],
  budgets: Partial<Record<ExpenseCategory, number>>,
  monthKey: string,
  dayOfMonth: number = new Date().getDate()
): ExpenseAnalysisResult {
  const previousMonth = getPreviousMonthKey(monthKey);
  const currentTxs = transactions.filter((t) => t.date.startsWith(monthKey));
  const prevTxs = transactions.filter((t) => t.date.startsWith(previousMonth));

  const monthIncome = currentTxs
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + clampNonNegative(t.amount), 0);
  const monthExpenses = currentTxs
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + clampNonNegative(t.amount), 0);
  const previousMonthExpenses = prevTxs
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + clampNonNegative(t.amount), 0);

  const monthOverMonthDeltaEur = round2(monthExpenses - previousMonthExpenses);
  const monthOverMonthDeltaPercent =
    previousMonthExpenses > 0
      ? round2(((monthExpenses - previousMonthExpenses) / previousMonthExpenses) * 100)
      : null;

  const spentByCat = new Map<ExpenseCategory, number>();
  for (const tx of currentTxs) {
    if (tx.type !== 'expense' || tx.category === 'ingresos') continue;
    spentByCat.set(
      tx.category,
      (spentByCat.get(tx.category) ?? 0) + clampNonNegative(tx.amount)
    );
  }

  const overspendingAlerts: string[] = [];
  const categoryBreakdown: CategoryBudgetStatus[] = EXPENSE_CATEGORIES.map(
    ({ id, label }) => {
      const spent = round2(spentByCat.get(id) ?? 0);
      const budget = round2(clampNonNegative(budgets[id] ?? 0));
      const variance = round2(budget - spent);
      const percentUsed = budget > 0 ? round2((spent / budget) * 100) : 0;
      const overspent = budget > 0 && spent > budget;

      if (overspent) {
        overspendingAlerts.push(
          `${label}: superas tu presupuesto en ${Math.abs(variance).toLocaleString('es-ES')} € (${percentUsed.toFixed(0)} % usado).`
        );
      } else if (budget > 0 && percentUsed >= 85) {
        overspendingAlerts.push(
          `${label}: has consumido el ${percentUsed.toFixed(0)} % del presupuesto mensual.`
        );
      }

      return {
        category: id,
        label,
        spent,
        budget,
        variance,
        percentUsed,
        overspent,
      };
    }
  );

  // Recurring detection: transactions marked recurring OR appearing >= 2 times across distinct months with similar normalized description
  const grouped = new Map<
    string,
    {
      label: string;
      category: ExpenseCategory;
      amounts: number[];
      months: Set<string>;
      explicitRecurring: boolean;
    }
  >();

  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.category === 'ingresos') continue;
    const norm = tx.description
      .toLowerCase()
      .replace(/[0-9#/_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!norm) continue;
    const existing = grouped.get(norm) ?? {
      label: tx.description.trim(),
      category: tx.category,
      amounts: [],
      months: new Set<string>(),
      explicitRecurring: false,
    };
    existing.amounts.push(clampNonNegative(tx.amount));
    existing.months.add(tx.date.slice(0, 7));
    if (tx.recurring) existing.explicitRecurring = true;
    grouped.set(norm, existing);
  }

  const recurringExpenses: RecurringExpenseMatch[] = [];
  for (const entry of grouped.values()) {
    if (entry.explicitRecurring || entry.months.size >= 2) {
      const avg =
        entry.amounts.reduce((a, b) => a + b, 0) / Math.max(1, entry.amounts.length);
      recurringExpenses.push({
        description: entry.label,
        category: entry.category,
        averageAmount: round2(avg),
        occurrences: entry.amounts.length,
        annualizedCost: round2(avg * 12),
      });
    }
  }
  recurringExpenses.sort((a, b) => b.annualizedCost - a.annualizedCost);

  // Month-end projection
  const [yStr, mStr] = monthKey.split('-');
  const daysInMonth = new Date(Number(yStr) || 2026, Number(mStr) || 1, 0).getDate();
  const safeDay = Math.max(1, Math.min(daysInMonth, dayOfMonth));
  const currentMonthKey = new Date().toISOString().slice(0, 7);
  const projectedMonthEndExpenses =
    monthKey === currentMonthKey && safeDay < daysInMonth
      ? round2((monthExpenses / safeDay) * daysInMonth)
      : round2(monthExpenses);
  const projectedMonthEndSavings = round2(monthIncome - projectedMonthEndExpenses);

  return {
    month: monthKey,
    previousMonth,
    monthIncome: round2(monthIncome),
    monthExpenses: round2(monthExpenses),
    monthNetSavings: round2(monthIncome - monthExpenses),
    previousMonthExpenses: round2(previousMonthExpenses),
    monthOverMonthDeltaEur,
    monthOverMonthDeltaPercent,
    categoryBreakdown,
    overspendingAlerts,
    recurringExpenses,
    projectedMonthEndExpenses,
    projectedMonthEndSavings,
  };
}

function classifySpanishExpenseCategory(description: string): ExpenseCategory {
  const lower = description.toLowerCase();
  if (/alquiler|hipoteca|comunidad|ibi|inmobiliaria/.test(lower)) return 'vivienda';
  if (/mercadona|carrefour|lidl|aldi|dia|eroski|alcampo|super|hipercor|fruteria/.test(lower))
    return 'alimentacion';
  if (/renfe|metro|uber|cabify|repsol|cepsa|bp|gasolin|parking|peaje|emt|tmb/.test(lower))
    return 'transporte';
  if (/iberdrola|endesa|naturgy|agua|canal|vodafone|movistar|orange|digi|pepephone|luz|gas|fibra/.test(lower))
    return 'suministros';
  if (/netflix|spotify|disney|hbo|max|prime|icloud|youtube|apple|openai|gym|gimnasio/.test(lower))
    return 'suscripciones';
  if (/farmacia|dentista|clinica|hospital|sanitas|adeslas|asisa|seguro/.test(lower))
    return 'salud';
  if (/restaurante|bar|cafe|starbucks|glovo|just eat|cine|teatro|hotel|booking|ryanair|vueling|iberia/.test(lower))
    return 'ocio';
  if (/colegio|universidad|academia|guarderia|curso|libro/.test(lower))
    return 'educacion';
  if (/prestamo|cofidis|cetelem|wizink|tarjeta|financiacion/.test(lower))
    return 'deudas';
  return 'otros';
}

function parseLocalizedNumber(raw: string): number | null {
  let cleaned = raw.replace(/[€$\s"]/g, '').trim();
  if (!cleaned) return null;
  // European format e.g. 1.234,56 or -45,90
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseLocalizedDate(raw: string): string | null {
  const cleaned = raw.replace(/"/g, '').trim();
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(cleaned);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const euMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(cleaned);
  if (euMatch) {
    return `${euMatch[3]}-${euMatch[2].padStart(2, '0')}-${euMatch[1].padStart(2, '0')}`;
  }
  return null;
}

export function parseBankTransactionsCsv(csvText: string): {
  transactions: FinanceTransaction[];
  skippedRows: number;
} {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return { transactions: [], skippedRows: 0 };

  const delimiter = lines[0].includes(';')
    ? ';'
    : lines[0].includes('\t')
      ? '\t'
      : ',';

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const firstCols = splitRow(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader = firstCols.some((c) =>
    /fecha|date|concepto|descripcion|description|importe|amount|cantidad/.test(c)
  );

  let dateIdx = 0;
  let descIdx = 1;
  let amountIdx = 2;
  let typeIdx = -1;

  if (looksLikeHeader) {
    const foundDate = firstCols.findIndex((c) => /fecha|date/.test(c));
    const foundDesc = firstCols.findIndex((c) =>
      /concepto|descripcion|descripción|description|movimiento|comercio/.test(c)
    );
    const foundAmt = firstCols.findIndex((c) =>
      /importe|amount|cantidad|eur|valor/.test(c)
    );
    const foundType = firstCols.findIndex((c) => /tipo|type/.test(c));
    if (foundDate >= 0) dateIdx = foundDate;
    if (foundDesc >= 0) descIdx = foundDesc;
    if (foundAmt >= 0) amountIdx = foundAmt;
    if (foundType >= 0) typeIdx = foundType;
  }

  const startIndex = looksLikeHeader ? 1 : 0;
  const transactions: FinanceTransaction[] = [];
  let skippedRows = 0;

  for (let i = startIndex; i < lines.length && transactions.length < 500; i++) {
    const cols = splitRow(lines[i]);
    const date = parseLocalizedDate(cols[dateIdx] ?? '');
    const description = (cols[descIdx] ?? '').replace(/^"|"$/g, '').trim();
    const rawAmount = parseLocalizedNumber(cols[amountIdx] ?? '');

    if (!date || !description || rawAmount === null || rawAmount === 0) {
      skippedRows += 1;
      continue;
    }

    const explicitType = typeIdx >= 0 ? (cols[typeIdx] ?? '').toLowerCase() : '';
    const isIncome =
      explicitType.includes('ingreso') ||
      explicitType.includes('income') ||
      (!explicitType.includes('gasto') &&
        !explicitType.includes('expense') &&
        rawAmount > 0 &&
        /nomina|nómina|salario|abono|devolucion|ingreso|dividend|interes/.test(
          description.toLowerCase()
        )) ||
      (explicitType === '' && rawAmount > 0);

    const type: 'income' | 'expense' =
      explicitType.includes('gasto') || explicitType.includes('expense')
        ? 'expense'
        : rawAmount < 0
          ? 'expense'
          : isIncome
            ? 'income'
            : 'expense';

    transactions.push({
      id: `csv_${Date.now()}_${i}`,
      date,
      type,
      category:
        type === 'income' ? 'ingresos' : classifySpanishExpenseCategory(description),
      description: description.slice(0, 120),
      amount: round2(Math.abs(rawAmount)),
    });
  }

  return { transactions, skippedRows };
}

// ---------------------------------------------------------------------------
// Smart Financial Goal Planner
// ---------------------------------------------------------------------------

export interface GoalPlanAnalysis {
  goalId: string;
  remainingAmount: number;
  progressPercent: number;
  requiredMonthlySavings: number;
  monthsAtCurrentContribution: number | null;
  estimatedCompletionDate: string | null;
  monthlyGapVsCapacity: number; // positive = shortfall, negative = surplus
  feasibleWithCurrentCapacity: boolean;
  expenseCutLevers: Array<{
    cutPercent: number;
    monthlyFreedEur: number;
    newMonthsToGoal: number | null;
    monthsSaved: number | null;
  }>;
  incomeSensitivity: Array<{
    deltaPercent: number;
    newMonthlyCapacity: number;
    newMonthsToGoal: number | null;
  }>;
  scenarios: Array<{
    label: string;
    monthlyContribution: number;
    annualReturnPercent: number;
    monthsToGoal: number | null;
    projectedDate: string | null;
  }>;
}

function monthsToReachTarget(
  initial: number,
  monthlyContribution: number,
  target: number,
  annualReturnPercent: number
): number | null {
  if (initial >= target) return 0;
  if (monthlyContribution <= 0 && annualReturnPercent <= 0) return null;
  const r = annualReturnPercent / 100 / 12;
  let balance = initial;
  for (let m = 1; m <= 600; m++) {
    balance = balance * (1 + r) + monthlyContribution;
    if (balance >= target) return m;
  }
  return null;
}

function requiredMonthlyForTarget(
  initial: number,
  target: number,
  months: number,
  annualReturnPercent: number
): number {
  const safeMonths = Math.max(1, Math.round(months));
  const r = annualReturnPercent / 100 / 12;
  if (r <= 0) {
    return round2(Math.max(0, (target - initial) / safeMonths));
  }
  const factor = Math.pow(1 + r, safeMonths);
  const fvInitial = initial * factor;
  const gap = Math.max(0, target - fvInitial);
  const annuityFactor = (factor - 1) / r;
  return annuityFactor > 0 ? round2(gap / annuityFactor) : round2(gap / safeMonths);
}

function addMonthsIso(months: number | null): string | null {
  if (months === null) return null;
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + months);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function calculateGoalPlan(
  goal: FinancialGoal,
  monthlySavingsCapacity: number,
  monthlyIncome: number,
  monthlyExpenses: number
): GoalPlanAnalysis {
  const target = clampNonNegative(goal.targetAmount);
  const current = clampNonNegative(goal.currentAllocated);
  const remainingAmount = round2(Math.max(0, target - current));
  const progressPercent = target > 0 ? round2(Math.min(100, (current / target) * 100)) : 0;

  const requiredMonthlySavings = requiredMonthlyForTarget(
    current,
    target,
    goal.targetMonths,
    goal.expectedAnnualReturnPercent
  );

  const effectiveContribution =
    goal.monthlyContribution > 0
      ? goal.monthlyContribution
      : Math.max(0, monthlySavingsCapacity);

  const monthsAtCurrentContribution = monthsToReachTarget(
    current,
    effectiveContribution,
    target,
    goal.expectedAnnualReturnPercent
  );

  const monthlyGapVsCapacity = round2(
    requiredMonthlySavings - Math.max(0, monthlySavingsCapacity)
  );
  const feasibleWithCurrentCapacity = monthlySavingsCapacity >= requiredMonthlySavings;

  const expenseCutLevers = [5, 10, 15].map((cutPercent) => {
    const monthlyFreedEur = round2(clampNonNegative(monthlyExpenses) * (cutPercent / 100));
    const boosted = effectiveContribution + monthlyFreedEur;
    const newMonthsToGoal = monthsToReachTarget(
      current,
      boosted,
      target,
      goal.expectedAnnualReturnPercent
    );
    const monthsSaved =
      monthsAtCurrentContribution !== null && newMonthsToGoal !== null
        ? Math.max(0, monthsAtCurrentContribution - newMonthsToGoal)
        : null;
    return { cutPercent, monthlyFreedEur, newMonthsToGoal, monthsSaved };
  });

  const incomeSensitivity = [-10, 10, 20].map((deltaPercent) => {
    const deltaEur = clampNonNegative(monthlyIncome) * (deltaPercent / 100);
    const newMonthlyCapacity = round2(Math.max(0, monthlySavingsCapacity + deltaEur));
    const newMonthsToGoal = monthsToReachTarget(
      current,
      Math.max(0, effectiveContribution + deltaEur),
      target,
      goal.expectedAnnualReturnPercent
    );
    return { deltaPercent, newMonthlyCapacity, newMonthsToGoal };
  });

  const scenarios = [
    {
      label: 'Conservador (-20 % aportación)',
      monthlyContribution: round2(effectiveContribution * 0.8),
      annualReturnPercent: Math.max(0, round2(goal.expectedAnnualReturnPercent - 1.5)),
    },
    {
      label: 'Escenario base actual',
      monthlyContribution: round2(effectiveContribution),
      annualReturnPercent: round2(goal.expectedAnnualReturnPercent),
    },
    {
      label: 'Acelerado (+25 % aportación)',
      monthlyContribution: round2(effectiveContribution * 1.25),
      annualReturnPercent: round2(goal.expectedAnnualReturnPercent + 1),
    },
  ].map((s) => {
    const m = monthsToReachTarget(
      current,
      s.monthlyContribution,
      target,
      s.annualReturnPercent
    );
    return {
      ...s,
      monthsToGoal: m,
      projectedDate: addMonthsIso(m),
    };
  });

  return {
    goalId: goal.id,
    remainingAmount,
    progressPercent,
    requiredMonthlySavings,
    monthsAtCurrentContribution,
    estimatedCompletionDate: addMonthsIso(monthsAtCurrentContribution),
    monthlyGapVsCapacity,
    feasibleWithCurrentCapacity,
    expenseCutLevers,
    incomeSensitivity,
    scenarios,
  };
}

// ---------------------------------------------------------------------------
// Financial Decision Simulator (1, 3, 5, 10, 20 years) — Hero Premium Feature
// ---------------------------------------------------------------------------

export type DecisionScenarioType =
  | 'buy_vs_rent'
  | 'car_cash_vs_finance'
  | 'amortize_vs_invest'
  | 'save_vs_invest'
  | 'upgrade_home'
  | 'spending_level';

export interface DecisionHorizonPoint {
  year: 1 | 3 | 5 | 10 | 20;
  optionANetWorth: number;
  optionBNetWorth: number;
  differenceAminusB: number;
  realOptionANetWorth: number;
  realOptionBNetWorth: number;
}

export interface DecisionSimulationResult {
  type: DecisionScenarioType;
  optionALabel: string;
  optionBLabel: string;
  headlineWinner: string;
  summaryText: string;
  monthlyCashflowA: number;
  monthlyCashflowB: number;
  horizons: DecisionHorizonPoint[];
  assumptions: string[];
}

export const DECISION_HORIZONS: ReadonlyArray<1 | 3 | 5 | 10 | 20> = [1, 3, 5, 10, 20];

function monthlyMortgagePayment(
  principal: number,
  annualRatePercent: number,
  years: number
): number {
  const p = clampNonNegative(principal);
  const n = Math.max(1, Math.round(years * 12));
  const r = annualRatePercent / 100 / 12;
  if (p === 0) return 0;
  if (r <= 0) return p / n;
  return (p * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
}

function remainingLoanBalance(
  principal: number,
  annualRatePercent: number,
  totalYears: number,
  elapsedMonths: number
): number {
  const n = Math.max(1, Math.round(totalYears * 12));
  if (elapsedMonths >= n || principal <= 0) return 0;
  const r = annualRatePercent / 100 / 12;
  if (r <= 0) return principal * (1 - elapsedMonths / n);
  const factorTotal = Math.pow(1 + r, n);
  const factorElapsed = Math.pow(1 + r, elapsedMonths);
  return (principal * (factorTotal - factorElapsed)) / (factorTotal - 1);
}

function deflate(nominal: number, inflationPercent: number, years: number): number {
  return round2(nominal / Math.pow(1 + inflationPercent / 100, years));
}

export interface BuyVsRentInput {
  propertyPrice: number;
  downPayment: number;
  buyingCostsPercent: number;
  mortgageRatePercent: number;
  mortgageYears: number;
  annualMaintenanceAndTaxEur: number;
  annualAppreciationPercent: number;
  initialMonthlyRent: number;
  annualRentGrowthPercent: number;
  investmentReturnPercent: number;
  inflationPercent: number;
}

export function simulateBuyVsRent(input: BuyVsRentInput): DecisionSimulationResult {
  const buyingCosts = input.propertyPrice * (input.buyingCostsPercent / 100);
  const initialCashRequired = input.downPayment + buyingCosts;
  const loanPrincipal = Math.max(0, input.propertyPrice - input.downPayment);
  const mortgagePayment = monthlyMortgagePayment(
    loanPrincipal,
    input.mortgageRatePercent,
    input.mortgageYears
  );
  const monthlyOwnMaintenance = input.annualMaintenanceAndTaxEur / 12;
  const initialOwnMonthlyCost = mortgagePayment + monthlyOwnMaintenance;

  const monthlyInvRate = input.investmentReturnPercent / 100 / 12;
  const horizons: DecisionHorizonPoint[] = [];

  let renterPortfolio = initialCashRequired;
  let buyerSidePortfolio = 0;
  let currentRent = input.initialMonthlyRent;
  let currentMonthlyMaint = monthlyOwnMaintenance;

  for (let m = 1; m <= 240; m++) {
    if (m > 1 && (m - 1) % 12 === 0) {
      currentRent *= 1 + input.annualRentGrowthPercent / 100;
      currentMonthlyMaint *= 1 + input.inflationPercent / 100;
    }
    const activeMortgage = m <= input.mortgageYears * 12 ? mortgagePayment : 0;
    const buyMonthlyOutflow = activeMortgage + currentMonthlyMaint;
    const diff = buyMonthlyOutflow - currentRent;

    renterPortfolio = renterPortfolio * (1 + monthlyInvRate) + Math.max(0, diff);
    buyerSidePortfolio = buyerSidePortfolio * (1 + monthlyInvRate) + Math.max(0, -diff);

    const year = m / 12;
    if (DECISION_HORIZONS.includes(year as 1 | 3 | 5 | 10 | 20)) {
      const y = year as 1 | 3 | 5 | 10 | 20;
      const propertyVal =
        input.propertyPrice * Math.pow(1 + input.annualAppreciationPercent / 100, y);
      const remDebt = remainingLoanBalance(
        loanPrincipal,
        input.mortgageRatePercent,
        input.mortgageYears,
        m
      );
      const sellingCostsEst = propertyVal * 0.03;
      const buyNetWorth = round2(propertyVal - remDebt - sellingCostsEst + buyerSidePortfolio);
      const rentNetWorth = round2(renterPortfolio);
      horizons.push({
        year: y,
        optionANetWorth: buyNetWorth,
        optionBNetWorth: rentNetWorth,
        differenceAminusB: round2(buyNetWorth - rentNetWorth),
        realOptionANetWorth: deflate(buyNetWorth, input.inflationPercent, y),
        realOptionBNetWorth: deflate(rentNetWorth, input.inflationPercent, y),
      });
    }
  }

  const h10 = horizons.find((h) => h.year === 10)!;
  const winner =
    h10.differenceAminusB >= 0
      ? `Comprar genera +${Math.abs(h10.differenceAminusB).toLocaleString('es-ES')} € de patrimonio neto estimado a 10 años`
      : `Alquilar e invertir la diferencia genera +${Math.abs(h10.differenceAminusB).toLocaleString('es-ES')} € a 10 años`;

  return {
    type: 'buy_vs_rent',
    optionALabel: 'Comprar vivienda',
    optionBLabel: 'Alquilar e invertir diferencia',
    headlineWinner: winner,
    summaryText:
      'Compara el patrimonio neto tras gastos de compra, intereses hipotecarios, mantenimiento y revalorización frente a invertir la entrada y el ahorro mensual en alquiler.',
    monthlyCashflowA: round2(initialOwnMonthlyCost),
    monthlyCashflowB: round2(input.initialMonthlyRent),
    horizons,
    assumptions: [
      `Gastos de compra iniciales: ${input.buyingCostsPercent}% (${round2(buyingCosts).toLocaleString('es-ES')} €) y coste estimado de venta futura del 3%.`,
      `Revalorización anual supuesta de la vivienda: ${input.annualAppreciationPercent}% · Crecimiento anual del alquiler: ${input.annualRentGrowthPercent}%.`,
      `Rentabilidad anual esperada del capital invertido: ${input.investmentReturnPercent}% · Inflación anual: ${input.inflationPercent}%.`,
      'Proyección determinista orientativa antes de impuestos sobre plusvalías bursátiles o IRPF.',
    ],
  };
}

export interface CarCashVsFinanceInput {
  carPrice: number;
  downPaymentForFinance: number;
  financeRatePercent: number;
  financeYears: number;
  openingFeePercent: number;
  investmentReturnPercent: number;
  inflationPercent: number;
}

export function simulateCarCashVsFinance(
  input: CarCashVsFinanceInput
): DecisionSimulationResult {
  const loanPrincipal = Math.max(0, input.carPrice - input.downPaymentForFinance);
  const openingFee = loanPrincipal * (input.openingFeePercent / 100);
  const financePayment = monthlyMortgagePayment(
    loanPrincipal,
    input.financeRatePercent,
    input.financeYears
  );
  const rMonth = input.investmentReturnPercent / 100 / 12;

  // Both start with carPrice liquid cash.
  // Option A (Cash): spends carPrice today, invests financePayment every month during loan term.
  // Option B (Finance): spends downPayment + openingFee today, invests remaining cash, pays financePayment during loan term.
  let portfolioCashBuyer = 0;
  let portfolioFinancedBuyer = Math.max(
    0,
    input.carPrice - input.downPaymentForFinance - openingFee
  );

  const horizons: DecisionHorizonPoint[] = [];
  for (let m = 1; m <= 240; m++) {
    const isPayingLoan = m <= input.financeYears * 12;
    portfolioCashBuyer =
      portfolioCashBuyer * (1 + rMonth) + (isPayingLoan ? financePayment : 0);
    portfolioFinancedBuyer = portfolioFinancedBuyer * (1 + rMonth);

    const year = m / 12;
    if (DECISION_HORIZONS.includes(year as 1 | 3 | 5 | 10 | 20)) {
      const y = year as 1 | 3 | 5 | 10 | 20;
      const remDebt = remainingLoanBalance(
        loanPrincipal,
        input.financeRatePercent,
        input.financeYears,
        m
      );
      const netA = round2(portfolioCashBuyer);
      const netB = round2(portfolioFinancedBuyer - remDebt);
      horizons.push({
        year: y,
        optionANetWorth: netA,
        optionBNetWorth: netB,
        differenceAminusB: round2(netA - netB),
        realOptionANetWorth: deflate(netA, input.inflationPercent, y),
        realOptionBNetWorth: deflate(netB, input.inflationPercent, y),
      });
    }
  }

  const h5 = horizons.find((h) => h.year === 5)!;
  const totalInterest = round2(
    financePayment * input.financeYears * 12 - loanPrincipal + openingFee
  );

  return {
    type: 'car_cash_vs_finance',
    optionALabel: 'Pagar al contado (reinvirtiendo la cuota ahorrada)',
    optionBLabel: 'Financiar e invertir el efectivo',
    headlineWinner:
      h5.differenceAminusB >= 0
        ? `Pagar al contado aventaja en +${Math.abs(h5.differenceAminusB).toLocaleString('es-ES')} € a 5 años`
        : `Financiar e invertir el capital aventaja en +${Math.abs(h5.differenceAminusB).toLocaleString('es-ES')} € a 5 años`,
    summaryText: `La financiación suma ${totalInterest.toLocaleString('es-ES')} € en intereses y apertura; financiar solo compensa si la rentabilidad neta supera el coste efectivo del préstamo.`,
    monthlyCashflowA: 0,
    monthlyCashflowB: round2(financePayment),
    horizons,
    assumptions: [
      `Préstamo de ${round2(loanPrincipal).toLocaleString('es-ES')} € al ${input.financeRatePercent}% TIN a ${input.financeYears} años (+ ${input.openingFeePercent}% apertura).`,
      `Rentabilidad anual esperada del capital invertido: ${input.investmentReturnPercent}% · Inflación: ${input.inflationPercent}%.`,
      'Se asume el mismo vehículo y depreciación en ambas opciones; solo se compara el impacto financiero neto.',
    ],
  };
}

export interface AmortizeVsInvestInput {
  lumpSumAvailable: number;
  monthlyExtraAmount: number;
  remainingMortgageBalance: number;
  mortgageRatePercent: number;
  remainingMortgageYears: number;
  investmentReturnPercent: number;
  capitalGainsTaxPercent: number;
  inflationPercent: number;
}

export function simulateAmortizeVsInvest(
  input: AmortizeVsInvestInput
): DecisionSimulationResult {
  const basePayment = monthlyMortgagePayment(
    input.remainingMortgageBalance,
    input.mortgageRatePercent,
    input.remainingMortgageYears
  );
  const rMort = input.mortgageRatePercent / 100 / 12;
  const rInv = input.investmentReturnPercent / 100 / 12;

  // Option A: Apply lumpSum + monthlyExtra to mortgage principal (reducing term); once mortgage is 0, invest basePayment + monthlyExtra.
  let debtA = Math.max(0, input.remainingMortgageBalance - input.lumpSumAvailable);
  let invA = Math.max(0, input.lumpSumAvailable - input.remainingMortgageBalance);
  let costBasisA = invA;

  // Option B: Keep regular mortgage, invest lumpSum + monthlyExtra.
  let debtB = input.remainingMortgageBalance;
  let invB = input.lumpSumAvailable;
  let costBasisB = input.lumpSumAvailable;

  const horizons: DecisionHorizonPoint[] = [];

  for (let m = 1; m <= 240; m++) {
    // Option A step
    invA *= 1 + rInv;
    if (debtA > 0) {
      const interestA = debtA * rMort;
      const totalPaymentA = basePayment + input.monthlyExtraAmount;
      const principalPaidA = Math.max(0, totalPaymentA - interestA);
      if (principalPaidA >= debtA) {
        const leftover = principalPaidA - debtA;
        debtA = 0;
        invA += leftover;
        costBasisA += leftover;
      } else {
        debtA -= principalPaidA;
      }
    } else {
      const contribA =
        (m <= input.remainingMortgageYears * 12 ? basePayment : 0) +
        input.monthlyExtraAmount;
      invA += contribA;
      costBasisA += contribA;
    }

    // Option B step
    invB = invB * (1 + rInv) + input.monthlyExtraAmount;
    costBasisB += input.monthlyExtraAmount;
    if (debtB > 0) {
      const interestB = debtB * rMort;
      const principalPaidB = Math.max(0, basePayment - interestB);
      debtB = Math.max(0, debtB - principalPaidB);
    }

    const year = m / 12;
    if (DECISION_HORIZONS.includes(year as 1 | 3 | 5 | 10 | 20)) {
      const y = year as 1 | 3 | 5 | 10 | 20;
      const taxA = Math.max(0, invA - costBasisA) * (input.capitalGainsTaxPercent / 100);
      const taxB = Math.max(0, invB - costBasisB) * (input.capitalGainsTaxPercent / 100);
      const netA = round2(invA - taxA - debtA);
      const netB = round2(invB - taxB - debtB);
      horizons.push({
        year: y,
        optionANetWorth: netA,
        optionBNetWorth: netB,
        differenceAminusB: round2(netA - netB),
        realOptionANetWorth: deflate(netA, input.inflationPercent, y),
        realOptionBNetWorth: deflate(netB, input.inflationPercent, y),
      });
    }
  }

  const h10 = horizons.find((h) => h.year === 10)!;

  return {
    type: 'amortize_vs_invest',
    optionALabel: 'Amortizar hipoteca anticipadamente',
    optionBLabel: 'Invertir ese dinero y mantener hipoteca',
    headlineWinner:
      h10.differenceAminusB >= 0
        ? `Amortizar hipoteca supera en +${Math.abs(h10.differenceAminusB).toLocaleString('es-ES')} € netos a 10 años`
        : `Invertir supera a amortizar en +${Math.abs(h10.differenceAminusB).toLocaleString('es-ES')} € netos a 10 años`,
    summaryText:
      'Amortizar garantiza un ahorro igual al tipo hipotecario sin volatilidad; invertir puede generar más patrimonio a largo plazo si la rentabilidad neta tras impuestos supera el TIN.',
    monthlyCashflowA: round2(basePayment + input.monthlyExtraAmount),
    monthlyCashflowB: round2(basePayment + input.monthlyExtraAmount),
    horizons,
    assumptions: [
      `Hipoteca actual: ${round2(input.remainingMortgageBalance).toLocaleString('es-ES')} € al ${input.mortgageRatePercent}% durante ${input.remainingMortgageYears} años.`,
      `Rentabilidad bruta esperada de inversión: ${input.investmentReturnPercent}% · Impuesto estimado sobre plusvalías: ${input.capitalGainsTaxPercent}%.`,
      'No se incluyen comisiones por amortización anticipada ni deducciones fiscales históricas pre-2013.',
    ],
  };
}

export interface SaveVsInvestInput {
  initialCapital: number;
  monthlyContribution: number;
  cashDepositYieldPercent: number;
  investmentReturnPercent: number;
  capitalGainsTaxPercent: number;
  inflationPercent: number;
}

export function simulateSaveVsInvest(
  input: SaveVsInvestInput
): DecisionSimulationResult {
  const rCash = (input.cashDepositYieldPercent / 100 / 12) * (1 - input.capitalGainsTaxPercent / 100);
  const rInv = input.investmentReturnPercent / 100 / 12;

  let cashBal = input.initialCapital;
  let invBal = input.initialCapital;
  let costBasis = input.initialCapital;
  const horizons: DecisionHorizonPoint[] = [];

  for (let m = 1; m <= 240; m++) {
    cashBal = cashBal * (1 + rCash) + input.monthlyContribution;
    invBal = invBal * (1 + rInv) + input.monthlyContribution;
    costBasis += input.monthlyContribution;

    const year = m / 12;
    if (DECISION_HORIZONS.includes(year as 1 | 3 | 5 | 10 | 20)) {
      const y = year as 1 | 3 | 5 | 10 | 20;
      const invTax = Math.max(0, invBal - costBasis) * (input.capitalGainsTaxPercent / 100);
      const netA = round2(cashBal);
      const netB = round2(invBal - invTax);
      horizons.push({
        year: y,
        optionANetWorth: netA,
        optionBNetWorth: netB,
        differenceAminusB: round2(netA - netB),
        realOptionANetWorth: deflate(netA, input.inflationPercent, y),
        realOptionBNetWorth: deflate(netB, input.inflationPercent, y),
      });
    }
  }

  const h10 = horizons.find((h) => h.year === 10)!;
  const h20 = horizons.find((h) => h.year === 20)!;

  return {
    type: 'save_vs_invest',
    optionALabel: 'Ahorro en cuenta / depósito',
    optionBLabel: 'Inversión diversificada a largo plazo',
    headlineWinner:
      h10.optionBNetWorth >= h10.optionANetWorth
        ? `Invertir genera +${round2(h10.optionBNetWorth - h10.optionANetWorth).toLocaleString('es-ES')} € extra a 10 años (+${round2(h20.optionBNetWorth - h20.optionANetWorth).toLocaleString('es-ES')} € a 20 años)`
        : `El depósito supera a la inversión en este supuesto por +${round2(h10.optionANetWorth - h10.optionBNetWorth).toLocaleString('es-ES')} € a 10 años`,
    summaryText:
      'Muestra el efecto compuesto de la rentabilidad neta y la pérdida de poder adquisitivo de mantener excedentes en efectivo frente a la inflación.',
    monthlyCashflowA: round2(input.monthlyContribution),
    monthlyCashflowB: round2(input.monthlyContribution),
    horizons,
    assumptions: [
      `Ahorro líquido remunerado al ${input.cashDepositYieldPercent}% TIN · Inversión estimada al ${input.investmentReturnPercent}% anual.`,
      `Fiscalidad aplicada sobre rendimientos: ${input.capitalGainsTaxPercent}% · Inflación estimada: ${input.inflationPercent}%.`,
      'La rentabilidad de inversión es una hipótesis compuesta constante; en mercados reales existen fluctuaciones y riesgo de pérdida.',
    ],
  };
}

export interface UpgradeHomeInput {
  currentHomeValue: number;
  currentRemainingMortgage: number;
  currentMortgageRatePercent: number;
  currentRemainingYears: number;
  sellingCostsPercent: number;
  newHomePrice: number;
  buyingCostsPercent: number;
  newMortgageRatePercent: number;
  newMortgageYears: number;
  extraCashAdded: number;
  propertyAppreciationPercent: number;
  investmentReturnPercent: number;
  inflationPercent: number;
}

export function simulateUpgradeHome(
  input: UpgradeHomeInput
): DecisionSimulationResult {
  const currentPayment = monthlyMortgagePayment(
    input.currentRemainingMortgage,
    input.currentMortgageRatePercent,
    input.currentRemainingYears
  );

  const saleProceedsNet =
    input.currentHomeValue * (1 - input.sellingCostsPercent / 100) -
    input.currentRemainingMortgage;
  const newBuyingCosts = input.newHomePrice * (input.buyingCostsPercent / 100);
  const equityForNewHome = Math.max(0, saleProceedsNet + input.extraCashAdded - newBuyingCosts);
  const newLoanPrincipal = Math.max(0, input.newHomePrice - equityForNewHome);
  const newPayment = monthlyMortgagePayment(
    newLoanPrincipal,
    input.newMortgageRatePercent,
    input.newMortgageYears
  );

  const rInv = input.investmentReturnPercent / 100 / 12;
  let stayPortfolio = input.extraCashAdded;
  let upgradePortfolio = 0;
  const horizons: DecisionHorizonPoint[] = [];

  for (let m = 1; m <= 240; m++) {
    const payStay = m <= input.currentRemainingYears * 12 ? currentPayment : 0;
    const payUpgrade = m <= input.newMortgageYears * 12 ? newPayment : 0;
    const diff = payUpgrade - payStay;

    stayPortfolio = stayPortfolio * (1 + rInv) + Math.max(0, diff);
    upgradePortfolio = upgradePortfolio * (1 + rInv) + Math.max(0, -diff);

    const year = m / 12;
    if (DECISION_HORIZONS.includes(year as 1 | 3 | 5 | 10 | 20)) {
      const y = year as 1 | 3 | 5 | 10 | 20;
      const stayHomeVal =
        input.currentHomeValue * Math.pow(1 + input.propertyAppreciationPercent / 100, y);
      const stayDebt = remainingLoanBalance(
        input.currentRemainingMortgage,
        input.currentMortgageRatePercent,
        input.currentRemainingYears,
        m
      );
      const newHomeVal =
        input.newHomePrice * Math.pow(1 + input.propertyAppreciationPercent / 100, y);
      const newDebt = remainingLoanBalance(
        newLoanPrincipal,
        input.newMortgageRatePercent,
        input.newMortgageYears,
        m
      );

      const netStay = round2(stayHomeVal - stayDebt + stayPortfolio);
      const netUpgrade = round2(newHomeVal - newDebt + upgradePortfolio);
      horizons.push({
        year: y,
        optionANetWorth: netUpgrade,
        optionBNetWorth: netStay,
        differenceAminusB: round2(netUpgrade - netStay),
        realOptionANetWorth: deflate(netUpgrade, input.inflationPercent, y),
        realOptionBNetWorth: deflate(netStay, input.inflationPercent, y),
      });
    }
  }

  const h10 = horizons.find((h) => h.year === 10)!;

  return {
    type: 'upgrade_home',
    optionALabel: 'Cambiar a vivienda superior',
    optionBLabel: 'Mantener vivienda actual e invertir diferencia',
    headlineWinner:
      h10.differenceAminusB >= 0
        ? `Cambiar de vivienda mejora el patrimonio estimado en +${Math.abs(h10.differenceAminusB).toLocaleString('es-ES')} € a 10 años`
        : `Mantener vivienda actual e invertir la diferencia aporta +${Math.abs(h10.differenceAminusB).toLocaleString('es-ES')} € a 10 años`,
    summaryText: `Los costes de transacción (venta + compra) suman ${round2(input.currentHomeValue * (input.sellingCostsPercent / 100) + newBuyingCosts).toLocaleString('es-ES')} €; tu cuota pasaría de ${round2(currentPayment).toLocaleString('es-ES')} € a ${round2(newPayment).toLocaleString('es-ES')} €/mes.`,
    monthlyCashflowA: round2(newPayment),
    monthlyCashflowB: round2(currentPayment),
    horizons,
    assumptions: [
      `Coste de venta estimado: ${input.sellingCostsPercent}% · Coste de compra nueva vivienda: ${input.buyingCostsPercent}%.`,
      `Nueva hipoteca estimada: ${round2(newLoanPrincipal).toLocaleString('es-ES')} € al ${input.newMortgageRatePercent}% a ${input.newMortgageYears} años.`,
      `Revalorización anual supuesta: ${input.propertyAppreciationPercent}% · Inversión alternativa: ${input.investmentReturnPercent}%.`,
    ],
  };
}

export interface SpendingLevelInput {
  currentMonthlySavings: number;
  monthlySpendingDeltaEur: number; // positive = spend less (save more), compared against current baseline OR spend more
  investmentReturnPercent: number;
  inflationPercent: number;
}

export function simulateSpendingLevel(
  input: SpendingLevelInput
): DecisionSimulationResult {
  const delta = Math.abs(input.monthlySpendingDeltaEur);
  const saveReducedSpending = Math.max(0, input.currentMonthlySavings + delta);
  const saveIncreasedSpending = Math.max(0, input.currentMonthlySavings - delta);
  const rInv = input.investmentReturnPercent / 100 / 12;

  let balReduce = 0;
  let balIncrease = 0;
  const horizons: DecisionHorizonPoint[] = [];

  for (let m = 1; m <= 240; m++) {
    balReduce = balReduce * (1 + rInv) + saveReducedSpending;
    balIncrease = balIncrease * (1 + rInv) + saveIncreasedSpending;

    const year = m / 12;
    if (DECISION_HORIZONS.includes(year as 1 | 3 | 5 | 10 | 20)) {
      const y = year as 1 | 3 | 5 | 10 | 20;
      const netA = round2(balReduce);
      const netB = round2(balIncrease);
      horizons.push({
        year: y,
        optionANetWorth: netA,
        optionBNetWorth: netB,
        differenceAminusB: round2(netA - netB),
        realOptionANetWorth: deflate(netA, input.inflationPercent, y),
        realOptionBNetWorth: deflate(netB, input.inflationPercent, y),
      });
    }
  }

  const h10 = horizons.find((h) => h.year === 10)!;

  return {
    type: 'spending_level',
    optionALabel: `Reducir gasto (-${round2(delta).toLocaleString('es-ES')} €/mes)`,
    optionBLabel: `Subir nivel de gasto (+${round2(delta).toLocaleString('es-ES')} €/mes)`,
    headlineWinner: `Una diferencia de ±${round2(delta).toLocaleString('es-ES')} €/mes crea una brecha patrimonial de ${h10.differenceAminusB.toLocaleString('es-ES')} € en 10 años`,
    summaryText:
      'Cuantifica el impacto real de ajustar tu estilo de vida mensual cuando la diferencia se invierte de forma disciplinada.',
    monthlyCashflowA: round2(saveReducedSpending),
    monthlyCashflowB: round2(saveIncreasedSpending),
    horizons,
    assumptions: [
      `Ahorro base actual: ${round2(input.currentMonthlySavings).toLocaleString('es-ES')} €/mes · Ajuste mensual comparado: ±${round2(delta).toLocaleString('es-ES')} €/mes.`,
      `Rentabilidad anual compuesta estimada: ${input.investmentReturnPercent}% · Inflación: ${input.inflationPercent}%.`,
    ],
  };
}

// ---------------------------------------------------------------------------
// Emergency Fund, FIRE & Retirement Planner
// ---------------------------------------------------------------------------

export interface FireAndRetirementInput {
  currentAge: number;
  targetRetirementAge: number;
  currentInvestedCapital: number;
  currentLiquidCash: number;
  monthlyExpenses: number;
  monthlyInvestmentContribution: number;
  expectedAnnualReturnPercent: number;
  inflationRatePercent: number;
  safeWithdrawalRatePercent: number;
}

export interface FireAndRetirementResult {
  emergencyFund3m: number;
  emergencyFund6m: number;
  emergencyFund12m: number;
  emergencyFundGap6m: number;
  fireTargetNumber: number;
  fireProgressPercent: number;
  yearsToFire: number | null;
  estimatedFireAge: number | null;
  yearsToRetirement: number;
  projectedRetirementNominal: number;
  projectedRetirementReal: number;
  estimatedMonthlyRetirementIncomeReal: number;
  realAnnualReturnPercent: number;
}

export function calculateFireAndRetirement(
  input: FireAndRetirementInput
): FireAndRetirementResult {
  const expenses = clampNonNegative(input.monthlyExpenses);
  const cash = clampNonNegative(input.currentLiquidCash);
  const invested = clampNonNegative(input.currentInvestedCapital);
  const swr = Math.max(1, Math.min(8, input.safeWithdrawalRatePercent || 3.5));

  const emergencyFund3m = round2(expenses * 3);
  const emergencyFund6m = round2(expenses * 6);
  const emergencyFund12m = round2(expenses * 12);
  const emergencyFundGap6m = round2(Math.max(0, emergencyFund6m - cash));

  const annualExpenses = expenses * 12;
  const fireTargetNumber = annualExpenses > 0 ? round2(annualExpenses / (swr / 100)) : 0;
  const fireProgressPercent =
    fireTargetNumber > 0 ? round2(Math.min(100, (invested / fireTargetNumber) * 100)) : 0;

  // Real return using Fisher formula
  const realAnnualReturn =
    ((1 + input.expectedAnnualReturnPercent / 100) /
      (1 + input.inflationRatePercent / 100) -
      1) *
    100;

  let yearsToFire: number | null = null;
  if (fireTargetNumber > 0) {
    const months = monthsToReachTarget(
      invested,
      clampNonNegative(input.monthlyInvestmentContribution),
      fireTargetNumber,
      realAnnualReturn
    );
    yearsToFire = months !== null ? round2(months / 12) : null;
  }

  const yearsToRetirement = Math.max(
    1,
    Math.round(input.targetRetirementAge - input.currentAge)
  );
  const rNomMonth = input.expectedAnnualReturnPercent / 100 / 12;
  let nominalBal = invested;
  for (let m = 0; m < yearsToRetirement * 12; m++) {
    nominalBal =
      nominalBal * (1 + rNomMonth) + clampNonNegative(input.monthlyInvestmentContribution);
  }
  const projectedRetirementNominal = round2(nominalBal);
  const projectedRetirementReal = deflate(
    projectedRetirementNominal,
    input.inflationRatePercent,
    yearsToRetirement
  );
  const estimatedMonthlyRetirementIncomeReal = round2(
    (projectedRetirementReal * (swr / 100)) / 12
  );

  return {
    emergencyFund3m,
    emergencyFund6m,
    emergencyFund12m,
    emergencyFundGap6m,
    fireTargetNumber,
    fireProgressPercent,
    yearsToFire,
    estimatedFireAge:
      yearsToFire !== null ? round2(input.currentAge + yearsToFire) : null,
    yearsToRetirement,
    projectedRetirementNominal,
    projectedRetirementReal,
    estimatedMonthlyRetirementIncomeReal,
    realAnnualReturnPercent: round2(realAnnualReturn),
  };
}
