import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bot,
  Calculator,
  CheckCircle2,
  Cloud,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { FeaturePaywall } from '../components/FeaturePaywall';
import { AppRoute, formatEUR as formatCurrency } from '../utils/finance';
import { type StripeProductChoice } from '../lib/billingApi';
import { usePersonalFinanceStore } from '../hooks/usePersonalFinanceStore';
import {
  EXPENSE_CATEGORIES,
  analyzeExpenseLedger,
  calculateDashboardSummary,
  calculateFireAndRetirement,
  calculateGoalPlan,
  parseBankTransactionsCsv,
  simulateAmortizeVsInvest,
  simulateBuyVsRent,
  simulateCarCashVsFinance,
  simulateSaveVsInvest,
  simulateSpendingLevel,
  simulateUpgradeHome,
  type DecisionScenarioType,
  type ExpenseCategory,
  type FinancialGoalType,
} from '../utils/personalFinanceEngine';
import {
  downloadPersonalFinancePdfReport,
  downloadPersonalFinanceTransactionsCsv,
} from '../utils/personalFinanceReportPdf';
import {
  AssistantApiError,
  fetchAssistantUsage,
  sendAssistantMessage,
  updateAssistantConsent,
  type AssistantUsageDto,
} from '../lib/assistantApi';

interface PremiumFinancePageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth?: (mode?: 'login' | 'register', contextMessage?: string) => void;
  onRequireAuth?: (product?: StripeProductChoice) => void;
}

type PremiumTab =
  | 'dashboard'
  | 'expenses'
  | 'goals'
  | 'decisions'
  | 'fire'
  | 'assistant'
  | 'reports';

const TABS: ReadonlyArray<{
  id: PremiumTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Panel financiero', icon: Wallet },
  { id: 'expenses', label: 'Gastos y presupuestos', icon: BarChart3 },
  { id: 'goals', label: 'Objetivos', icon: Target },
  { id: 'decisions', label: 'Simulador de decisiones', icon: Scale },
  { id: 'fire', label: 'Patrimonio y FIRE', icon: Flame },
  { id: 'assistant', label: 'Asistente IA', icon: Bot },
  { id: 'reports', label: 'Informes y evolución', icon: FileText },
];

const DECISION_TABS: ReadonlyArray<{
  id: DecisionScenarioType;
  label: string;
  shortDesc: string;
}> = [
  { id: 'buy_vs_rent', label: 'Comprar vs Alquilar', shortDesc: 'Patrimonio neto a 1–20 años' },
  { id: 'car_cash_vs_finance', label: 'Coche contado vs Financiado', shortDesc: 'Coste financiero real' },
  { id: 'amortize_vs_invest', label: 'Amortizar hipoteca vs Invertir', shortDesc: 'Ahorro garantizado vs retorno' },
  { id: 'save_vs_invest', label: 'Ahorrar vs Invertir', shortDesc: 'Impacto compuesto e inflación' },
  { id: 'upgrade_home', label: 'Cambiar de vivienda', shortDesc: 'Costes de venta/compra vs mejora' },
  { id: 'spending_level', label: 'Subir vs Reducir gastos', shortDesc: 'Efecto compuesto del estilo de vida' },
];

function num(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export const PremiumFinancePage: React.FC<PremiumFinancePageProps> = ({
  onNavigate,
  onOpenAuth,
  onRequireAuth,
}) => {
  const { user, emailVerified, entitlements } = useAuth();
  const hasPremiumAccess =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';

  const {
    workspace,
    syncState,
    canCloudSync,
    updateProfile,
    setCategoryBudget,
    addDebt,
    removeDebt,
    addTransaction,
    importTransactions,
    removeTransaction,
    addGoal,
    removeGoal,
    recordMonthlySnapshot,
  } = usePersonalFinanceStore();

  const [activeTab, setActiveTab] = useState<PremiumTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );

  // Debt form
  const [debtName, setDebtName] = useState('');
  const [debtBalance, setDebtBalance] = useState('');
  const [debtPayment, setDebtPayment] = useState('');
  const [debtRate, setDebtRate] = useState('');

  // Transaction form
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [txCategory, setTxCategory] = useState<ExpenseCategory>('alimentacion');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txRecurring, setTxRecurring] = useState(false);
  const [csvFeedback, setCsvFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Goal form
  const [goalType, setGoalType] = useState<FinancialGoalType>('home');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalMonths, setGoalMonths] = useState('36');
  const [goalContrib, setGoalContrib] = useState('');
  const [goalReturn, setGoalReturn] = useState('3');

  // Decision simulator state
  const [decisionType, setDecisionType] = useState<DecisionScenarioType>('buy_vs_rent');
  const [buyRentIn, setBuyRentIn] = useState({
    propertyPrice: 280000,
    downPayment: 56000,
    buyingCostsPercent: 10,
    mortgageRatePercent: 3.1,
    mortgageYears: 30,
    annualMaintenanceAndTaxEur: 2200,
    annualAppreciationPercent: 2.5,
    initialMonthlyRent: 1150,
    annualRentGrowthPercent: 2.5,
    investmentReturnPercent: 6.0,
    inflationPercent: 2.2,
  });
  const [carIn, setCarIn] = useState({
    carPrice: 24000,
    downPaymentForFinance: 4000,
    financeRatePercent: 7.5,
    financeYears: 5,
    openingFeePercent: 2.0,
    investmentReturnPercent: 5.5,
    inflationPercent: 2.2,
  });
  const [amortIn, setAmortIn] = useState({
    lumpSumAvailable: 15000,
    monthlyExtraAmount: 250,
    remainingMortgageBalance: 165000,
    mortgageRatePercent: 3.0,
    remainingMortgageYears: 22,
    investmentReturnPercent: 6.5,
    capitalGainsTaxPercent: 19,
    inflationPercent: 2.2,
  });
  const [saveInvIn, setSaveInvIn] = useState({
    initialCapital: 15000,
    monthlyContribution: 400,
    cashDepositYieldPercent: 2.2,
    investmentReturnPercent: 6.5,
    capitalGainsTaxPercent: 19,
    inflationPercent: 2.2,
  });
  const [upgradeIn, setUpgradeIn] = useState({
    currentHomeValue: 230000,
    currentRemainingMortgage: 105000,
    currentMortgageRatePercent: 2.4,
    currentRemainingYears: 18,
    sellingCostsPercent: 4.5,
    newHomePrice: 360000,
    buyingCostsPercent: 10,
    newMortgageRatePercent: 3.1,
    newMortgageYears: 25,
    extraCashAdded: 25000,
    propertyAppreciationPercent: 2.5,
    investmentReturnPercent: 6.0,
    inflationPercent: 2.2,
  });
  const [spendingIn, setSpendingIn] = useState({
    currentMonthlySavings: 700,
    monthlySpendingDeltaEur: 250,
    investmentReturnPercent: 6.0,
    inflationPercent: 2.2,
  });

  // Assistant state
  const [usage, setUsage] = useState<AssistantUsageDto | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [conversationId] = useState(() => `web_pf_${Date.now()}`);
  const [messages, setMessages] = useState<
    Array<{ role: 'user' | 'assistant'; content: string; disclaimer?: string }>
  >([]);

  const summary = useMemo(
    () =>
      calculateDashboardSummary(
        workspace.profile,
        workspace.transactions,
        selectedMonth
      ),
    [workspace.profile, workspace.transactions, selectedMonth]
  );

  const expenseAnalysis = useMemo(
    () =>
      analyzeExpenseLedger(
        workspace.transactions,
        workspace.profile.monthlyBudgets,
        selectedMonth
      ),
    [workspace.transactions, workspace.profile.monthlyBudgets, selectedMonth]
  );

  const fireResult = useMemo(
    () =>
      calculateFireAndRetirement({
        currentAge: workspace.profile.currentAge,
        targetRetirementAge: workspace.profile.targetRetirementAge,
        currentInvestedCapital: workspace.profile.investments,
        currentLiquidCash: workspace.profile.liquidCash,
        monthlyExpenses: summary.totalMonthlyExpenses,
        monthlyInvestmentContribution: Math.max(0, summary.monthlySavingsCapacity),
        expectedAnnualReturnPercent: workspace.profile.expectedInvestmentReturnPercent,
        inflationRatePercent: workspace.profile.inflationRatePercent,
        safeWithdrawalRatePercent: workspace.profile.safeWithdrawalRatePercent,
      }),
    [workspace.profile, summary]
  );

  const decisionResult = useMemo(() => {
    switch (decisionType) {
      case 'buy_vs_rent':
        return simulateBuyVsRent(buyRentIn);
      case 'car_cash_vs_finance':
        return simulateCarCashVsFinance(carIn);
      case 'amortize_vs_invest':
        return simulateAmortizeVsInvest(amortIn);
      case 'save_vs_invest':
        return simulateSaveVsInvest(saveInvIn);
      case 'upgrade_home':
        return simulateUpgradeHome(upgradeIn);
      case 'spending_level':
        return simulateSpendingLevel(spendingIn);
    }
  }, [decisionType, buyRentIn, carIn, amortIn, saveInvIn, upgradeIn, spendingIn]);

  // Load AI assistant usage when entering Assistant tab
  useEffect(() => {
    if (!hasPremiumAccess || !user || !emailVerified || activeTab !== 'assistant') {
      return;
    }
    let cancelled = false;
    setUsageLoading(true);
    setAssistantError(null);
    void fetchAssistantUsage(user)
      .then((dto) => {
        if (!cancelled) setUsage(dto);
      })
      .catch((err) => {
        if (!cancelled) {
          setAssistantError(
            err instanceof AssistantApiError
              ? err.message
              : 'No se pudo consultar el estado del asistente financiero.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setUsageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasPremiumAccess, user, emailVerified, activeTab]);

  if (!hasPremiumAccess) {
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        <div className="border-b border-slate-200 pb-6 space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            FinanTool Premium · 7,99 €/mes · Suite completa de finanzas personales
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32]">
            Controla tu patrimonio, simula decisiones a 20 años y planifica tus metas
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Panel financiero personal con tus datos reales, presupuestos e importación CSV de gastos, planificador de objetivos con análisis de sensibilidad, simulador de 6 decisiones clave a 1–20 años, planificación FIRE/jubilación y asistente financiero IA conectado a tus cálculos reales.
          </p>
        </div>

        <FeaturePaywall
          feature="finanzas"
          onNavigate={onNavigate}
          onOpenAuth={(mode, ctx) =>
            onOpenAuth ? onOpenAuth(mode, ctx) : onRequireAuth?.('premium')
          }
        />
      </div>
    );
  }

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setCsvFeedback('El archivo CSV supera el límite de 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const { transactions, skippedRows } = parseBankTransactionsCsv(text);
      if (transactions.length === 0) {
        setCsvFeedback(
          'No se encontraron filas válidas (formato esperado: Fecha;Concepto;Importe).'
        );
      } else {
        importTransactions(transactions);
        setCsvFeedback(
          `Importados ${transactions.length} movimientos correctamente${
            skippedRows > 0 ? ` (${skippedRows} filas omitidas)` : ''
          }.`
        );
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleAddDebt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtName.trim()) return;
    addDebt({
      name: debtName.trim().slice(0, 80),
      balance: Math.max(0, num(debtBalance)),
      monthlyPayment: Math.max(0, num(debtPayment)),
      annualInterestRate: Math.max(0, num(debtRate)),
    });
    setDebtName('');
    setDebtBalance('');
    setDebtPayment('');
    setDebtRate('');
  };

  const handleAddTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, num(txAmount));
    if (!txDesc.trim() || amt <= 0) return;
    addTransaction({
      date: txDate,
      type: txType,
      category: txType === 'income' ? 'ingresos' : txCategory,
      description: txDesc.trim().slice(0, 120),
      amount: amt,
      recurring: txRecurring,
    });
    setTxDesc('');
    setTxAmount('');
    setTxRecurring(false);
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Math.max(0, num(goalTarget));
    if (!goalTitle.trim() || target <= 0) return;
    addGoal({
      type: goalType,
      title: goalTitle.trim().slice(0, 80),
      targetAmount: target,
      currentAllocated: Math.max(0, num(goalCurrent)),
      targetMonths: Math.max(1, Math.round(num(goalMonths) || 24)),
      monthlyContribution: Math.max(0, num(goalContrib)),
      expectedAnnualReturnPercent: Math.max(0, num(goalReturn)),
    });
    setGoalTitle('');
    setGoalTarget('');
    setGoalCurrent('');
    setGoalContrib('');
  };

  const handleToggleConsent = async (accepted: boolean) => {
    if (!user || consentBusy) return;
    setConsentBusy(true);
    setAssistantError(null);
    try {
      const updated = await updateAssistantConsent(user, accepted);
      setUsage((prev) =>
        prev
          ? {
              ...prev,
              consentAccepted: updated.consentAccepted,
              consentVersion: updated.consentVersion,
            }
          : prev
      );
    } catch (err) {
      setAssistantError(
        err instanceof AssistantApiError
          ? err.message
          : 'No se pudo actualizar tu consentimiento.'
      );
    } finally {
      setConsentBusy(false);
    }
  };

  const buildAssistantContext = (): Record<string, number | string | boolean> => {
    const firstGoal = workspace.goals[0];
    const firstGoalPlan = firstGoal
      ? calculateGoalPlan(
          firstGoal,
          summary.monthlySavingsCapacity,
          summary.monthlyIncome,
          summary.totalMonthlyExpenses
        )
      : null;

    const ctx: Record<string, number | string | boolean> = {
      screen: 'premium_finance_web',
      locale: 'es-ES',
      monthlyNetIncome: summary.monthlyIncome,
      monthlyFixedExpenses: summary.monthlyFixedExpenses,
      monthlyVariableExpenses: summary.monthlyVariableExpenses,
      monthlyDebtPayments: summary.monthlyDebtPayments,
      monthlySavingsCapacity: summary.monthlySavingsCapacity,
      savingsRatePercent: summary.savingsRatePercent,
      netWorth: summary.netWorth,
      liquidCash: summary.liquidCash,
      investments: summary.investments,
      realEstateAssets: summary.realEstateAssets,
      totalDebt: summary.totalDebt,
      emergencyFundMonths: summary.emergencyFundMonths,
      debtToIncomePercent: summary.debtToIncomePercent,
      fireTargetNumber: fireResult.fireTargetNumber,
    };
    if (fireResult.yearsToFire !== null) {
      ctx.yearsToFire = fireResult.yearsToFire;
    }
    if (firstGoal && firstGoalPlan) {
      ctx.activeGoalTitle = firstGoal.title.slice(0, 60);
      ctx.activeGoalTargetEur = firstGoal.targetAmount;
      ctx.activeGoalRequiredMonthlyEur = firstGoalPlan.requiredMonthlySavings;
    }
    return ctx;
  };

  const handleSendAssistant = async (overrideMessage?: string) => {
    const text = (overrideMessage ?? chatInput).trim();
    if (!text || !user || chatSending) return;
    setAssistantError(null);
    setChatSending(true);
    if (!overrideMessage) setChatInput('');

    const historySnapshot = messages
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: 'user', content: text }]);

    try {
      const response = await sendAssistantMessage(user, {
        message: text,
        history: historySnapshot,
        context: buildAssistantContext(),
        conversationId,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: response.reply,
          disclaimer: response.disclaimer,
        },
      ]);
      setUsage((prev) =>
        prev
          ? {
              ...prev,
              usedToday: response.usedToday,
              remainingToday: response.remainingToday,
              dailyLimit: response.dailyLimit,
              resetAt: response.resetAt,
            }
          : prev
      );
    } catch (err) {
      setAssistantError(
        err instanceof AssistantApiError
          ? err.message
          : 'No se pudo obtener respuesta del asistente.'
      );
    } finally {
      setChatSending(false);
    }
  };

  const monthTransactions = workspace.transactions
    .filter((t) => t.date.startsWith(selectedMonth))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3 text-xs font-medium text-[#0E7C5B]">
            <span>FinanTool Premium · Suite de Finanzas Personales</span>
            {canCloudSync && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Cloud className="h-3.5 w-3.5 text-[#0E7C5B]" />
                {syncState === 'syncing'
                  ? 'Sincronizando...'
                  : syncState === 'error'
                    ? 'Guardado local'
                    : 'Sincronizado en la nube'}
              </span>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32]">
            Control patrimonial, decisiones y planificación real
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Todos los cálculos parten exclusivamente de los datos que introduces. Sin cifras ficticias ni conexiones bancarias simuladas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('comparador')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50"
          >
            Comparador de viviendas
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              downloadPersonalFinancePdfReport(workspace, expenseAnalysis)
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162D4C]"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar informe PDF
          </button>
        </div>
      </div>

      {/* Horizontal Tab Bar */}
      <nav
        aria-label="Módulos de FinanTool Premium"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-t-lg px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? 'border-[#0E7C5B] text-[#0B1B32] bg-white'
                  : 'border-transparent text-slate-500 hover:text-[#0B1B32] hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: PERSONAL FINANCIAL DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {!summary.hasUserData && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#0B1B32]">
                  Tu panel empieza limpio — introduce tus datos reales
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                  No mostramos saldos inventados. Completa debajo tus ingresos netos, gastos habituales, liquidez, inversiones o deudas para activar todos tus indicadores, proyecciones y recomendaciones reales.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('expenses')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 shrink-0"
              >
                <Upload className="h-3.5 w-3.5 text-[#0E7C5B]" />
                O importar CSV de gastos
              </button>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-xs text-slate-500">Patrimonio neto</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#0B1B32]">
                {formatCurrency(summary.netWorth)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Activos {formatCurrency(summary.totalAssets)} · Deuda{' '}
                {formatCurrency(summary.totalDebt)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-xs text-slate-500">Capacidad de ahorro mensual</p>
              <p
                className={`font-mono text-2xl font-bold tabular-nums ${
                  summary.monthlySavingsCapacity >= 0
                    ? 'text-[#0E7C5B]'
                    : 'text-red-700'
                }`}
              >
                {formatCurrency(summary.monthlySavingsCapacity)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Anual: {formatCurrency(summary.annualSavingsCapacity)} · Tasa:{' '}
                {summary.savingsRatePercent.toFixed(1)} %
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-xs text-slate-500">Liquidez disponible</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#0B1B32]">
                {formatCurrency(summary.liquidCash)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Colchón: {summary.emergencyFundMonths.toFixed(1)} meses de gastos
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-xs text-slate-500">Ingresos vs Gastos mensuales</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#0B1B32]">
                {formatCurrency(summary.monthlyIncome)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Gastos totales: {formatCurrency(summary.totalMonthlyExpenses)}/mes
              </p>
            </div>
          </div>

          {/* Data Editor + Health Indicators */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B1B32]">
                    Situación financiera real declarada
                  </h2>
                  <p className="text-xs text-slate-500">
                    Actualiza tus cifras en cualquier momento; los cambios recalculan todos los módulos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => recordMonthlySnapshot(selectedMonth)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-100"
                >
                  <TrendingUp className="h-3.5 w-3.5 text-[#0E7C5B]" />
                  Guardar foto del mes
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Ingresos netos mensuales (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={workspace.profile.monthlyNetIncome || ''}
                    onChange={(e) =>
                      updateProfile({ monthlyNetIncome: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Ej. 2800"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Otros ingresos anuales netos (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={workspace.profile.otherAnnualIncome || ''}
                    onChange={(e) =>
                      updateProfile({ otherAnnualIncome: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Pagas extra, bonus, alquileres"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Gastos fijos mensuales (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={25}
                    value={workspace.profile.monthlyFixedExpenses || ''}
                    onChange={(e) =>
                      updateProfile({ monthlyFixedExpenses: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Alquiler, suministros, seguros..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Gastos variables mensuales (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={25}
                    value={workspace.profile.monthlyVariableExpenses || ''}
                    onChange={(e) =>
                      updateProfile({
                        monthlyVariableExpenses: Math.max(0, num(e.target.value)),
                      })
                    }
                    placeholder="Supermercado, ocio, transporte..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Efectivo y liquidez (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={workspace.profile.liquidCash || ''}
                    onChange={(e) =>
                      updateProfile({ liquidCash: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Cuentas corrientes y depósitos"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Inversiones declaradas (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={workspace.profile.investments || ''}
                    onChange={(e) =>
                      updateProfile({ investments: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Fondos, ETFs, acciones, planes"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Activos inmobiliarios (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={workspace.profile.realEstateAssets || ''}
                    onChange={(e) =>
                      updateProfile({ realEstateAssets: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Valor estimado vivienda en propiedad"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Otros activos (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={workspace.profile.otherAssets || ''}
                    onChange={(e) =>
                      updateProfile({ otherAssets: Math.max(0, num(e.target.value)) })
                    }
                    placeholder="Vehículos, participaciones..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-[#0B1B32]"
                  />
                </label>
              </div>

              {/* Debts section */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <h3 className="text-xs font-bold text-[#0B1B32]">
                  Deudas y obligaciones financieras ({workspace.profile.debts.length})
                </h3>
                <form
                  onSubmit={handleAddDebt}
                  className="grid grid-cols-2 sm:grid-cols-5 gap-2"
                >
                  <input
                    type="text"
                    value={debtName}
                    onChange={(e) => setDebtName(e.target.value)}
                    placeholder="Nombre (ej. Hipoteca)"
                    className="col-span-2 sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0B1B32]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={debtBalance}
                    onChange={(e) => setDebtBalance(e.target.value)}
                    placeholder="Saldo €"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={debtPayment}
                    onChange={(e) => setDebtPayment(e.target.value)}
                    placeholder="Cuota €/mes"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={debtRate}
                      onChange={(e) => setDebtRate(e.target.value)}
                      placeholder="TIN %"
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono tabular-nums"
                    />
                    <button
                      type="submit"
                      aria-label="Añadir deuda"
                      className="rounded-lg bg-[#0B1B32] px-3 py-2 text-xs font-semibold text-white hover:bg-[#162D4C]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>

                {workspace.profile.debts.length > 0 && (
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {workspace.profile.debts.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#0B1B32]">{d.name}</span>
                          <span className="ml-2 text-slate-500 font-mono tabular-nums">
                            {formatCurrency(d.balance)} · {formatCurrency(d.monthlyPayment)}/mes ·{' '}
                            {d.annualInterestRate}% TIN
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeDebt(d.id)}
                          className="text-slate-400 hover:text-red-600 p-1"
                          aria-label={`Eliminar ${d.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Grounded Financial Health Indicators */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B1B32]">
                    Indicadores de salud financiera
                  </h2>
                  <p className="text-xs text-slate-500">
                    Métricas explicables con umbrales transparentes (sin puntuaciones arbitrarias).
                  </p>
                </div>

                <div className="space-y-3">
                  {summary.indicators.map((ind) => (
                    <div
                      key={ind.id}
                      className="rounded-lg border border-slate-200 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0B1B32]">
                          {ind.label}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold tabular-nums ${
                            ind.status === 'healthy'
                              ? 'text-[#0E7C5B]'
                              : ind.status === 'attention'
                                ? 'text-amber-700'
                                : ind.status === 'risk'
                                  ? 'text-red-700'
                                  : 'text-slate-400'
                          }`}
                        >
                          {ind.valueLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {ind.explanation}
                      </p>
                      <p className="text-[11px] text-slate-400">{ind.thresholdNote}</p>
                    </div>
                  ))}
                </div>
              </div>

              {summary.dataRecommendations.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
                  <h3 className="text-xs font-bold text-[#0B1B32]">
                    Acciones prioritarias según tus números
                  </h3>
                  <ul className="space-y-2 text-xs text-slate-700">
                    {summary.dataRecommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0 mt-0.5" />
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXPENSE TRACKING, BUDGETS & CSV IMPORT */}
      {activeTab === 'expenses' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-[#0B1B32]">
                Mes analizado:
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="ml-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-mono"
                />
              </label>
              <span className="text-xs text-slate-500 tabular-nums">
                Ingresos: <strong>{formatCurrency(expenseAnalysis.monthIncome)}</strong> ·
                Gastos: <strong>{formatCurrency(expenseAnalysis.monthExpenses)}</strong> ·
                Proyección cierre mes:{' '}
                <strong>{formatCurrency(expenseAnalysis.projectedMonthEndSavings)}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5 text-[#0E7C5B]" />
                Importar CSV bancario
              </button>
              <button
                type="button"
                onClick={() => downloadPersonalFinanceTransactionsCsv(workspace)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Exportar CSV
              </button>
            </div>
          </div>

          {csvFeedback && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 flex items-center justify-between">
              <span>{csvFeedback}</span>
              <button
                type="button"
                onClick={() => setCsvFeedback(null)}
                className="underline font-medium"
              >
                Cerrar
              </button>
            </div>
          )}

          {expenseAnalysis.overspendingAlerts.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1.5 text-xs text-amber-950">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 text-amber-700" />
                Alertas de desviación presupuestaria ({expenseAnalysis.month})
              </div>
              <ul className="list-disc pl-5 space-y-1">
                {expenseAnalysis.overspendingAlerts.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Add transaction + list */}
            <div className="lg:col-span-7 space-y-4">
              <form
                onSubmit={handleAddTransaction}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <h2 className="text-sm font-bold text-[#0B1B32]">
                  Registrar movimiento manual
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="rounded-lg border border-slate-200 px-3 py-2"
                  />
                  <select
                    value={txType}
                    onChange={(e) => setTxType(e.target.value as 'expense' | 'income')}
                    className="rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <option value="expense">Gasto</option>
                    <option value="income">Ingreso</option>
                  </select>
                  {txType === 'expense' ? (
                    <select
                      value={txCategory}
                      onChange={(e) => setTxCategory(e.target.value as ExpenseCategory)}
                      className="rounded-lg border border-slate-200 px-3 py-2"
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600">
                      Ingresos
                    </div>
                  )}
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="Importe €"
                    className="rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={txDesc}
                    onChange={(e) => setTxDesc(e.target.value)}
                    placeholder="Concepto (ej. Mercadona, Alquiler, Nómina...)"
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={txRecurring}
                      onChange={(e) => setTxRecurring(e.target.checked)}
                    />
                    Recurrente
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#0E7C5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B664B]"
                  >
                    Añadir
                  </button>
                </div>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-[#0B1B32]">
                    Movimientos de {selectedMonth} ({monthTransactions.length})
                  </span>
                  {expenseAnalysis.monthOverMonthDeltaPercent !== null && (
                    <span className="text-slate-500 tabular-nums">
                      vs {expenseAnalysis.previousMonth}:{' '}
                      {expenseAnalysis.monthOverMonthDeltaEur >= 0 ? '+' : ''}
                      {formatCurrency(expenseAnalysis.monthOverMonthDeltaEur)} (
                      {expenseAnalysis.monthOverMonthDeltaPercent > 0 ? '+' : ''}
                      {expenseAnalysis.monthOverMonthDeltaPercent.toFixed(1)} %)
                    </span>
                  )}
                </div>
                {monthTransactions.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 text-center">
                    No hay movimientos registrados en {selectedMonth}. Añade un gasto/ingreso arriba o importa un CSV bancario.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {monthTransactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0B1B32] truncate">
                            {tx.description}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {tx.date} · {tx.category}
                            {tx.recurring ? ' · Recurrente' : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              tx.type === 'income' ? 'text-[#0E7C5B]' : 'text-[#0B1B32]'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {formatCurrency(tx.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeTransaction(tx.id)}
                            className="text-slate-400 hover:text-red-600"
                            aria-label="Eliminar movimiento"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Budgets & Recurring */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#0B1B32]">
                  Presupuestos mensuales por categoría
                </h2>
                <div className="space-y-3">
                  {expenseAnalysis.categoryBreakdown.map((cat) => (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#0B1B32]">{cat.label}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-slate-600">
                            {formatCurrency(cat.spent)} /
                          </span>
                          <input
                            type="number"
                            min={0}
                            step={25}
                            value={cat.budget || ''}
                            onChange={(e) =>
                              setCategoryBudget(cat.category, Math.max(0, num(e.target.value)))
                            }
                            placeholder="Límite €"
                            className="w-20 rounded border border-slate-200 px-2 py-0.5 text-right text-xs font-mono tabular-nums"
                          />
                        </div>
                      </div>
                      {cat.budget > 0 && (
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              cat.overspent
                                ? 'bg-red-600'
                                : cat.percentUsed >= 85
                                  ? 'bg-amber-500'
                                  : 'bg-[#0E7C5B]'
                            }`}
                            style={{ width: `${Math.min(100, cat.percentUsed)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#0B1B32]">
                  Gastos recurrentes detectados
                </h3>
                {expenseAnalysis.recurringExpenses.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Marca gastos como recurrentes o registra movimientos de al menos 2 meses para detectar suscripciones y costes fijos repetidos.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {expenseAnalysis.recurringExpenses.map((r) => (
                      <div
                        key={r.description}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-medium text-[#0B1B32]">{r.description}</div>
                          <div className="text-[11px] text-slate-500">
                            {r.occurrences} cargos · {formatCurrency(r.averageAmount)}/mes
                          </div>
                        </div>
                        <span className="font-mono font-semibold tabular-nums text-[#0B1B32]">
                          {formatCurrency(r.annualizedCost)}/año
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SMART FINANCIAL GOAL PLANNER */}
      {activeTab === 'goals' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddGoal}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-[#0B1B32]">
                Crear objetivo financiero
              </h2>
              <p className="text-xs text-slate-500">
                Calcula el ahorro mensual exacto, fecha estimada y el impacto de ajustar gastos o ingresos.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <select
                value={goalType}
                onChange={(e) => setGoalType(e.target.value as FinancialGoalType)}
                className="rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="home">Comprar vivienda</option>
                <option value="car">Comprar coche</option>
                <option value="savings_milestone">Meta ahorro (10k/30k/50k)</option>
                <option value="emergency_fund">Fondo de emergencia</option>
                <option value="debt_payoff">Reducir deuda</option>
                <option value="net_worth">Patrimonio objetivo</option>
              </select>
              <input
                type="text"
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="Título (ej. Entrada piso)"
                className="rounded-lg border border-slate-200 px-3 py-2"
              />
              <input
                type="number"
                min={0}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                placeholder="Objetivo € (ej. 50000)"
                className="rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
              />
              <input
                type="number"
                min={0}
                value={goalCurrent}
                onChange={(e) => setGoalCurrent(e.target.value)}
                placeholder="Ya asignado €"
                className="rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
              />
              <input
                type="number"
                min={1}
                value={goalMonths}
                onChange={(e) => setGoalMonths(e.target.value)}
                placeholder="Plazo (meses)"
                className="rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
              />
              <input
                type="number"
                min={0}
                value={goalContrib}
                onChange={(e) => setGoalContrib(e.target.value)}
                placeholder="Aportación €/mes"
                className="rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-xs text-slate-600 flex items-center gap-2">
                Rentabilidad anual estimada (%):
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={goalReturn}
                  onChange={(e) => setGoalReturn(e.target.value)}
                  className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 font-mono tabular-nums"
                />
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7C5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B664B]"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir objetivo
              </button>
            </div>
          </form>

          {workspace.goals.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Aún no has creado objetivos financieros. Crea tu primera meta arriba (entrada de vivienda, fondo de emergencia, coche o hito de 30.000 €) para ver tu plan mes a mes.
            </div>
          ) : (
            <div className="space-y-5">
              {workspace.goals.map((goal) => {
                const plan = calculateGoalPlan(
                  goal,
                  summary.monthlySavingsCapacity,
                  summary.monthlyIncome,
                  summary.totalMonthlyExpenses
                );
                return (
                  <div
                    key={goal.id}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#0B1B32]">
                          {goal.title}
                        </h3>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          Acumulado {formatCurrency(goal.currentAllocated)} de{' '}
                          {formatCurrency(goal.targetAmount)} ({plan.progressPercent.toFixed(1)} %) ·
                          Plazo objetivo: {goal.targetMonths} meses
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeGoal(goal.id)}
                        className="text-xs text-slate-400 hover:text-red-600 inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar
                      </button>
                    </div>

                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0E7C5B]"
                        style={{ width: `${Math.min(100, plan.progressPercent)}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div className="rounded-lg border border-slate-200 p-3.5">
                        <div className="text-slate-500">Ahorro mensual necesario</div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0B1B32]">
                          {formatCurrency(plan.requiredMonthlySavings)}/mes
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {plan.feasibleWithCurrentCapacity
                            ? 'Cubierto por tu capacidad de ahorro actual'
                            : `Déficit de ${formatCurrency(plan.monthlyGapVsCapacity)}/mes respecto a tu capacidad actual`}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 p-3.5">
                        <div className="text-slate-500">Fecha estimada a tu ritmo</div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0E7C5B]">
                          {plan.estimatedCompletionDate ?? 'Sin aportación'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {plan.monthsAtCurrentContribution !== null
                            ? `${plan.monthsAtCurrentContribution} meses estimados`
                            : 'Define una aportación o ingresos positivos'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 p-3.5">
                        <div className="text-slate-500">Palanca: recortar 10 % de gastos</div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0B1B32]">
                          +{formatCurrency(plan.expenseCutLevers[1].monthlyFreedEur)}/mes
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {plan.expenseCutLevers[1].monthsSaved !== null
                            ? `Adelanta la meta ${plan.expenseCutLevers[1].monthsSaved} meses`
                            : 'Acelera tu ritmo mensual'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="rounded-lg bg-slate-50 p-3.5 space-y-1.5">
                        <div className="font-semibold text-[#0B1B32]">
                          Escenarios temporales
                        </div>
                        {plan.scenarios.map((s) => (
                          <div
                            key={s.label}
                            className="flex items-center justify-between gap-2 text-slate-700"
                          >
                            <span>{s.label}</span>
                            <span className="font-mono tabular-nums font-semibold">
                              {s.monthsToGoal !== null
                                ? `${s.monthsToGoal} meses (${s.projectedDate})`
                                : 'No alcanzable'}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3.5 space-y-1.5">
                        <div className="font-semibold text-[#0B1B32]">
                          Sensibilidad a cambios de ingresos
                        </div>
                        {plan.incomeSensitivity.map((inc) => (
                          <div
                            key={inc.deltaPercent}
                            className="flex items-center justify-between gap-2 text-slate-700"
                          >
                            <span>
                              Ingresos {inc.deltaPercent > 0 ? `+${inc.deltaPercent}%` : `${inc.deltaPercent}%`}
                            </span>
                            <span className="font-mono tabular-nums font-semibold">
                              Capacidad {formatCurrency(inc.newMonthlyCapacity)}/mes ·{' '}
                              {inc.newMonthsToGoal !== null ? `${inc.newMonthsToGoal} m` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FINANCIAL DECISION SIMULATOR (1, 3, 5, 10, 20 YEARS) */}
      {activeTab === 'decisions' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {DECISION_TABS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDecisionType(d.id)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  decisionType === d.id
                    ? 'border-[#0B1B32] bg-[#0B1B32] text-white'
                    : 'border-slate-200 bg-white text-[#0B1B32] hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold leading-snug">{d.label}</div>
                <div
                  className={`mt-1 text-[11px] ${
                    decisionType === d.id ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {d.shortDesc}
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Inputs for selected decision */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#0E7C5B]" />
                <h2 className="text-sm font-bold text-[#0B1B32]">
                  Parámetros de la decisión
                </h2>
              </div>

              {decisionType === 'buy_vs_rent' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['propertyPrice', 'Precio vivienda (€)'],
                      ['downPayment', 'Entrada aportada (€)'],
                      ['buyingCostsPercent', 'Gastos compra (%)'],
                      ['mortgageRatePercent', 'Interés hipoteca (%)'],
                      ['mortgageYears', 'Plazo hipoteca (años)'],
                      ['annualMaintenanceAndTaxEur', 'IBI + comunidad/año (€)'],
                      ['initialMonthlyRent', 'Alquiler mensual (€)'],
                      ['annualRentGrowthPercent', 'Subida alquiler (%/año)'],
                      ['annualAppreciationPercent', 'Revalorización (%/año)'],
                      ['investmentReturnPercent', 'Rentabilidad inversión (%)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={buyRentIn[key]}
                        onChange={(e) =>
                          setBuyRentIn((p) => ({ ...p, [key]: num(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}

              {decisionType === 'car_cash_vs_finance' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['carPrice', 'Precio vehículo (€)'],
                      ['downPaymentForFinance', 'Entrada financiación (€)'],
                      ['financeRatePercent', 'TIN financiación (%)'],
                      ['financeYears', 'Plazo préstamo (años)'],
                      ['openingFeePercent', 'Comisión apertura (%)'],
                      ['investmentReturnPercent', 'Rentabilidad inversión (%)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={carIn[key]}
                        onChange={(e) =>
                          setCarIn((p) => ({ ...p, [key]: num(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}

              {decisionType === 'amortize_vs_invest' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['lumpSumAvailable', 'Capital puntual (€)'],
                      ['monthlyExtraAmount', 'Aporte extra mensual (€)'],
                      ['remainingMortgageBalance', 'Hipoteca pendiente (€)'],
                      ['mortgageRatePercent', 'TIN hipoteca (%)'],
                      ['remainingMortgageYears', 'Años restantes'],
                      ['investmentReturnPercent', 'Retorno inversión (%)'],
                      ['capitalGainsTaxPercent', 'Impuesto plusvalías (%)'],
                      ['inflationPercent', 'Inflación anual (%)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={amortIn[key]}
                        onChange={(e) =>
                          setAmortIn((p) => ({ ...p, [key]: num(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}

              {decisionType === 'save_vs_invest' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['initialCapital', 'Capital inicial (€)'],
                      ['monthlyContribution', 'Aportación mensual (€)'],
                      ['cashDepositYieldPercent', 'Interés cuenta/depósito (%)'],
                      ['investmentReturnPercent', 'Retorno inversión (%)'],
                      ['capitalGainsTaxPercent', 'Fiscalidad rendimientos (%)'],
                      ['inflationPercent', 'Inflación anual (%)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={saveInvIn[key]}
                        onChange={(e) =>
                          setSaveInvIn((p) => ({ ...p, [key]: num(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}

              {decisionType === 'upgrade_home' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['currentHomeValue', 'Valor vivienda actual (€)'],
                      ['currentRemainingMortgage', 'Hipoteca actual (€)'],
                      ['currentMortgageRatePercent', 'TIN actual (%)'],
                      ['currentRemainingYears', 'Años restantes actual'],
                      ['sellingCostsPercent', 'Costes venta (%)'],
                      ['newHomePrice', 'Precio nueva vivienda (€)'],
                      ['buyingCostsPercent', 'Gastos nueva compra (%)'],
                      ['newMortgageRatePercent', 'Nuevo TIN (%)'],
                      ['newMortgageYears', 'Nuevo plazo (años)'],
                      ['extraCashAdded', 'Ahorro adicional (€)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={upgradeIn[key]}
                        onChange={(e) =>
                          setUpgradeIn((p) => ({ ...p, [key]: num(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}

              {decisionType === 'spending_level' && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['currentMonthlySavings', 'Ahorro mensual base (€)'],
                      ['monthlySpendingDeltaEur', 'Cambio gasto mensual (± €)'],
                      ['investmentReturnPercent', 'Retorno anual (%)'],
                      ['inflationPercent', 'Inflación anual (%)'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        step="any"
                        value={spendingIn[key]}
                        onChange={(e) =>
                          setSpendingIn((p) => ({ ...p, [key]: num(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Deterministic Multi-Horizon Result */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                <p className="text-xs font-medium text-[#0E7C5B]">
                  Resultado determinista (horizontes 1, 3, 5, 10 y 20 años)
                </p>
                <h3 className="font-display text-lg font-bold text-[#0B1B32]">
                  {decisionResult.headlineWinner}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {decisionResult.summaryText}
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="text-slate-500">{decisionResult.optionALabel}</div>
                    <div className="mt-0.5 font-mono font-bold tabular-nums text-[#0B1B32]">
                      Flujo mensual: {formatCurrency(decisionResult.monthlyCashflowA)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="text-slate-500">{decisionResult.optionBLabel}</div>
                    <div className="mt-0.5 font-mono font-bold tabular-nums text-[#0B1B32]">
                      Flujo mensual: {formatCurrency(decisionResult.monthlyCashflowB)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="py-3 px-4">Horizonte</th>
                        <th className="py-3 px-4">Opción A (Nominal)</th>
                        <th className="py-3 px-4">Opción B (Nominal)</th>
                        <th className="py-3 px-4">Diferencia (A − B)</th>
                        <th className="py-3 px-4">Opción A (Real hoy)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {decisionResult.horizons.map((h) => (
                        <tr key={h.year} className="hover:bg-slate-50/50">
                          <td className="py-3 px-4 font-sans font-semibold text-[#0B1B32]">
                            {h.year} {h.year === 1 ? 'año' : 'años'}
                          </td>
                          <td className="py-3 px-4 text-[#0B1B32]">
                            {formatCurrency(h.optionANetWorth)}
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {formatCurrency(h.optionBNetWorth)}
                          </td>
                          <td
                            className={`py-3 px-4 font-semibold ${
                              h.differenceAminusB >= 0 ? 'text-[#0E7C5B]' : 'text-amber-700'
                            }`}
                          >
                            {h.differenceAminusB >= 0 ? '+' : ''}
                            {formatCurrency(h.differenceAminusB)}
                          </td>
                          <td className="py-3 px-4 text-slate-500">
                            {formatCurrency(h.realOptionANetWorth)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-1 text-[11px] text-slate-600">
                  <div className="font-semibold text-[#0B1B32]">Supuestos explícitos:</div>
                  {decisionResult.assumptions.map((a, i) => (
                    <div key={i}>• {a}</div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: EMERGENCY FUND, INVESTMENT & FIRE/RETIREMENT */}
      {activeTab === 'fire' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[#0B1B32]">
                Parámetros de largo plazo y jubilación
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600">Edad actual</span>
                  <input
                    type="number"
                    min={18}
                    max={85}
                    value={workspace.profile.currentAge}
                    onChange={(e) =>
                      updateProfile({ currentAge: Math.max(18, Math.round(num(e.target.value))) })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Edad jubilación objetivo</span>
                  <input
                    type="number"
                    min={30}
                    max={90}
                    value={workspace.profile.targetRetirementAge}
                    onChange={(e) =>
                      updateProfile({
                        targetRetirementAge: Math.max(30, Math.round(num(e.target.value))),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Retorno anual esperado (%)</span>
                  <input
                    type="number"
                    step={0.2}
                    value={workspace.profile.expectedInvestmentReturnPercent}
                    onChange={(e) =>
                      updateProfile({
                        expectedInvestmentReturnPercent: num(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">Inflación anual (%)</span>
                  <input
                    type="number"
                    step={0.1}
                    value={workspace.profile.inflationRatePercent}
                    onChange={(e) =>
                      updateProfile({ inflationRatePercent: num(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="text-slate-600">
                    Tasa de retirada sostenible (SWR %, referencia 3,5%–4%)
                  </span>
                  <input
                    type="number"
                    step={0.1}
                    min={1}
                    max={7}
                    value={workspace.profile.safeWithdrawalRatePercent}
                    onChange={(e) =>
                      updateProfile({
                        safeWithdrawalRatePercent: num(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono tabular-nums"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Usa tu inversión declarada ({formatCurrency(workspace.profile.investments)}) y tu capacidad de ahorro mensual ({formatCurrency(Math.max(0, summary.monthlySavingsCapacity))}/mes). Rentabilidad real neta de inflación (fórmula de Fisher):{' '}
                <strong>{fireResult.realAnnualReturnPercent.toFixed(2)} %</strong>.
              </p>
            </div>

            <div className="lg:col-span-7 space-y-4">
              {/* Emergency fund tiers */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                <h3 className="text-sm font-bold text-[#0B1B32]">
                  Planificador de fondo de emergencia
                </h3>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="text-slate-500">Mínimo (3 meses)</div>
                    <div className="mt-1 font-mono font-bold tabular-nums text-[#0B1B32]">
                      {formatCurrency(fireResult.emergencyFund3m)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="text-slate-500">Recomendado (6 meses)</div>
                    <div className="mt-1 font-mono font-bold tabular-nums text-[#0E7C5B]">
                      {formatCurrency(fireResult.emergencyFund6m)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="text-slate-500">Conservador (12 meses)</div>
                    <div className="mt-1 font-mono font-bold tabular-nums text-[#0B1B32]">
                      {formatCurrency(fireResult.emergencyFund12m)}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  {fireResult.emergencyFundGap6m === 0 && summary.totalMonthlyExpenses > 0
                    ? 'Tu efectivo actual ya cubre 6 meses de gastos.'
                    : summary.totalMonthlyExpenses > 0
                      ? `Te faltan ${formatCurrency(fireResult.emergencyFundGap6m)} en efectivo líquido para alcanzar 6 meses de cobertura.`
                      : 'Introduce tus gastos mensuales en el Panel financiero para calcular tu objetivo de fondo de emergencia.'}
                </p>
              </div>

              {/* FIRE & Retirement */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="text-sm font-bold text-[#0B1B32]">
                  Independencia financiera (FIRE) y jubilación
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-lg border border-slate-200 p-4 space-y-1">
                    <div className="text-slate-500">Número FIRE objetivo (en € de hoy)</div>
                    <div className="font-mono text-xl font-bold tabular-nums text-[#0B1B32]">
                      {formatCurrency(fireResult.fireTargetNumber)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Progreso actual: {fireResult.fireProgressPercent.toFixed(1)} % ·{' '}
                      {fireResult.yearsToFire !== null
                        ? `${fireResult.yearsToFire.toFixed(1)} años (edad ~${fireResult.estimatedFireAge?.toFixed(0)})`
                        : 'Requiere ahorro positivo'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 p-4 space-y-1">
                    <div className="text-slate-500">
                      Cartera proyectada a los {workspace.profile.targetRetirementAge} años (real)
                    </div>
                    <div className="font-mono text-xl font-bold tabular-nums text-[#0E7C5B]">
                      {formatCurrency(fireResult.projectedRetirementReal)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Nominal: {formatCurrency(fireResult.projectedRetirementNominal)} · Renta sostenible:{' '}
                      <strong>
                        {formatCurrency(fireResult.estimatedMonthlyRetirementIncomeReal)}/mes
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PREMIUM AI FINANCIAL ASSISTANT */}
      {activeTab === 'assistant' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0B1B32]">
                  Contexto real conectado
                </span>
                <ShieldCheck className="h-4 w-4 text-[#0E7C5B]" />
              </div>
              <p className="text-slate-600 leading-relaxed">
                El asistente recibe únicamente tus totales numéricos calculados (sin nombre, DNI ni IBAN) para responder con tus cifras reales.
              </p>
              <div className="rounded-lg bg-slate-50 p-3 space-y-1 font-mono text-[11px] tabular-nums text-slate-700">
                <div>Ingresos: {formatCurrency(summary.monthlyIncome)}/mes</div>
                <div>Capacidad ahorro: {formatCurrency(summary.monthlySavingsCapacity)}/mes</div>
                <div>Patrimonio neto: {formatCurrency(summary.netWorth)}</div>
                <div>Liquidez: {formatCurrency(summary.liquidCash)}</div>
                <div>Deuda total: {formatCurrency(summary.totalDebt)}</div>
              </div>

              {usageLoading ? (
                <div className="flex items-center gap-2 text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Consultando cuota diaria...
                </div>
              ) : usage ? (
                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Consultas hoy ({usage.planTier})</span>
                    <span className="font-mono font-bold tabular-nums text-[#0B1B32]">
                      {usage.usedToday} / {usage.dailyLimit}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Quedan {usage.remainingToday} consultas hasta el reinicio UTC.
                  </div>
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5 text-xs">
              <div className="font-bold text-[#0B1B32]">Consultas rápidas con tus datos</div>
              {[
                '¿Puedo permitirme comprar una vivienda de 350.000 € con mis datos actuales?',
                '¿Cuánto patrimonio puedo acumular en 5 y 10 años manteniendo mi ahorro actual?',
                'Con mi liquidez y deudas actuales, ¿me conviene amortizar deuda o invertir?',
                '¿Qué ajustes concretos me recomiendas para mejorar mi tasa de ahorro?',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!usage?.consentAccepted || chatSending}
                  onClick={() => void handleSendAssistant(prompt)}
                  className="w-full text-left rounded-lg border border-slate-200 p-2.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white flex flex-col min-h-[480px]">
            <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0B1B32]">
                  Asistente financiero FinanTool Premium
                </h2>
                <p className="text-[11px] text-slate-500">
                  Explicaciones basadas en tus cálculos reales · Orientación informativa no regulada
                </p>
              </div>
              {usage?.consentAccepted && (
                <button
                  type="button"
                  disabled={consentBusy}
                  onClick={() => void handleToggleConsent(false)}
                  className="text-[11px] text-slate-500 hover:text-[#0B1B32] underline"
                >
                  Revocar consentimiento IA
                </button>
              )}
            </div>

            {assistantError && (
              <div className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-center justify-between gap-2">
                <span>{assistantError}</span>
                <button
                  type="button"
                  onClick={() => setAssistantError(null)}
                  className="underline font-medium"
                >
                  Cerrar
                </button>
              </div>
            )}

            {usage && !usage.consentAccepted ? (
              <div className="p-6 flex-1 flex flex-col justify-center items-start space-y-4 max-w-lg">
                <h3 className="text-sm font-bold text-[#0B1B32]">
                  Consentimiento explícito para el asistente IA
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Para utilizar el asistente financiero, tu pregunta y los totales numéricos anónimos de tu panel (ingresos, ahorro, patrimonio, deudas) se procesan en nuestros servidores mediante Gemini para generar orientaciones personalizadas. No enviamos datos identificativos (nombre, correo, DNI ni cuentas bancarias) y puedes revocar este permiso en cualquier momento.
                </p>
                <button
                  type="button"
                  disabled={consentBusy}
                  onClick={() => void handleToggleConsent(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] disabled:opacity-50"
                >
                  {consentBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Aceptar y activar Asistente IA
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
                  {messages.length === 0 ? (
                    <div className="text-xs text-slate-500 py-8 text-center">
                      Escribe una pregunta financiera abajo o elige una consulta rápida a la izquierda. El asistente razonará sobre tus cifras reales.
                    </div>
                  ) : (
                    messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-[#0B1B32] text-white ml-8'
                            : 'bg-slate-50 border border-slate-200 text-slate-800 mr-8'
                        }`}
                      >
                        {m.content}
                        {m.disclaimer && (
                          <p className="mt-2 pt-2 border-t border-slate-200 text-[10px] text-slate-500">
                            {m.disclaimer}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendAssistant();
                  }}
                  className="border-t border-slate-200 p-4 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Pregunta sobre tu ahorro, hipoteca, patrimonio o decisiones..."
                    disabled={chatSending || !usage?.consentAccepted}
                    className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={chatSending || !chatInput.trim() || !usage?.consentAccepted}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] disabled:opacity-50"
                  >
                    {chatSending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Enviar
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: REPORTS & HISTORICAL EVOLUTION */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[#0B1B32]">
                Exportación profesional e histórico patrimonial
              </h2>
              <p className="text-xs text-slate-600">
                Registra fotos mensuales de tu patrimonio neto para comparar periodos reales y descarga informes en PDF o CSV.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => recordMonthlySnapshot(selectedMonth)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#0E7C5B]" />
                Registrar foto ({selectedMonth})
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadPersonalFinancePdfReport(workspace, expenseAnalysis)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162D4C]"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar PDF completo
              </button>
              <button
                type="button"
                onClick={() => downloadPersonalFinanceTransactionsCsv(workspace)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Exportar movimientos CSV
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 text-sm font-bold text-[#0B1B32]">
              Evolución histórica registrada ({workspace.snapshots.length} periodos)
            </div>
            {workspace.snapshots.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                Aún no has guardado fotos mensuales. Pulsa «Registrar foto» para comenzar tu histórico real de evolución patrimonial.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-3 px-6">Mes</th>
                      <th className="py-3 px-6">Patrimonio neto</th>
                      <th className="py-3 px-6">Liquidez</th>
                      <th className="py-3 px-6">Inversiones</th>
                      <th className="py-3 px-6">Deuda total</th>
                      <th className="py-3 px-6">Tasa de ahorro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {workspace.snapshots.map((s) => (
                      <tr key={s.month}>
                        <td className="py-3 px-6 font-sans font-semibold text-[#0B1B32]">
                          {s.month}
                        </td>
                        <td className="py-3 px-6 font-bold text-[#0B1B32]">
                          {formatCurrency(s.netWorth)}
                        </td>
                        <td className="py-3 px-6">{formatCurrency(s.liquidCash)}</td>
                        <td className="py-3 px-6">{formatCurrency(s.investments)}</td>
                        <td className="py-3 px-6 text-slate-600">
                          {formatCurrency(s.totalDebt)}
                        </td>
                        <td className="py-3 px-6 text-[#0E7C5B]">
                          {s.savingsRatePercent.toFixed(1)} %
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
