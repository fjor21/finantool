import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  FileDown,
  History,
  Lock,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  AppRoute,
  NUMERIC_LIMITS,
  calculateMortgageAffordability,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import { type FinanToolPersistedState } from '../hooks/useFinanToolState';
import {
  INCOME_STABILITY_LABELS,
  type IncomeStabilityOption,
  type ReadinessHistorySnapshot,
  calculateReadinessScore,
  compareReadinessSnapshots,
  createReadinessSnapshot,
  loadReadinessHistory,
  saveReadinessHistory,
} from '../utils/readinessScoreEngine';
import { runFinancialStressTest } from '../utils/stressTestEngine';
import { downloadReadinessAndStressPdf } from '../utils/readinessReportPdf';
import { NumericInputField } from '../components/FormControls';
import { PageHeader } from '../components/ui/FinanToolUI';
import { useAuth } from '../contexts/AuthContext';

interface AnalysisPageProps {
  state: FinanToolPersistedState;
  onNavigate: (route: AppRoute) => void;
}

type AnalysisTab = 'readiness' | 'stress';

export const AnalysisPage: React.FC<AnalysisPageProps> = ({
  state,
  onNavigate,
}) => {
  const { entitlements } = useAuth();
  const isPro =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';

  const [activeTab, setActiveTab] = useState<AnalysisTab>('readiness');

  const [monthlyLivingExpenses, setMonthlyLivingExpenses] = useState<number>(() =>
    Math.max(500, Math.round(state.mortgage.monthlyNetIncome * 0.45))
  );
  const [incomeStability, setIncomeStability] =
    useState<IncomeStabilityOption>('indefinido_estable');
  const [hasConfirmedStability, setHasConfirmedStability] = useState(false);
  const [unexpectedCostEur, setUnexpectedCostEur] = useState<number>(8000);
  const [unemploymentIncomeEur, setUnemploymentIncomeEur] = useState<number>(0);

  const [history, setHistory] = useState<ReadinessHistorySnapshot[]>(() =>
    loadReadinessHistory()
  );
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const readiness = useMemo(
    () =>
      calculateReadinessScore({
        monthlyNetIncome: state.mortgage.monthlyNetIncome,
        existingMonthlyDebt: state.mortgage.existingMonthlyDebt,
        monthlyFixedExpenses: monthlyLivingExpenses,
        availableSavings: state.mortgage.availableSavings,
        monthlySavings: state.savings.monthlySavings,
        propertyPrice: state.mortgage.propertyPrice,
        financingPercentage: state.mortgage.financingPercentage,
        annualInterestRate: state.mortgage.annualInterestRate,
        durationYears: state.mortgage.durationYears,
        estimatedExpenseRate: state.mortgage.estimatedExpenseRate,
        incomeStability,
        hasUserConfirmedStability: hasConfirmedStability,
      }),
    [
      state.mortgage,
      state.savings.monthlySavings,
      monthlyLivingExpenses,
      incomeStability,
      hasConfirmedStability,
    ]
  );

  const baseAffordability = useMemo(
    () => calculateMortgageAffordability(state.mortgage),
    [state.mortgage]
  );

  const stress = useMemo(
    () =>
      runFinancialStressTest({
        monthlyNetIncome: state.mortgage.monthlyNetIncome,
        existingMonthlyDebt: state.mortgage.existingMonthlyDebt,
        monthlyLivingExpenses,
        availableSavings: state.mortgage.availableSavings,
        propertyPrice: state.mortgage.propertyPrice,
        financingPercentage: state.mortgage.financingPercentage,
        annualInterestRate: state.mortgage.annualInterestRate,
        durationYears: state.mortgage.durationYears,
        estimatedExpenseRate: state.mortgage.estimatedExpenseRate,
        unexpectedCostEur,
        temporaryUnemploymentIncomeEur: unemploymentIncomeEur,
      }),
    [
      state.mortgage,
      monthlyLivingExpenses,
      unexpectedCostEur,
      unemploymentIncomeEur,
    ]
  );

  // Escenarios alternativos comparados (calculados con la misma fórmula oficial)
  const alternativeScenarios = useMemo(() => {
    const m = state.mortgage;
    const base = calculateMortgageAffordability(m);

    const plus10Financing = Math.max(50, m.financingPercentage - 10);
    const higherDown = calculateMortgageAffordability({
      ...m,
      financingPercentage: plus10Financing,
    });

    const shorterYears = m.durationYears > 22 ? 20 : 30;
    const termAlt = calculateMortgageAffordability({
      ...m,
      durationYears: shorterYears,
    });

    const projectedSavings12m =
      m.availableSavings + Math.max(0, state.savings.monthlySavings) * 12;
    const wait12m = calculateMortgageAffordability({
      ...m,
      availableSavings: projectedSavings12m,
    });

    return [
      {
        id: 'base',
        label: 'Escenario actual',
        detail: `${m.financingPercentage} % financ. · ${m.durationYears} años`,
        cashNeeded: base.totalCashNeeded,
        monthlyPayment: base.monthlyPayment,
        totalInterest: base.totalInterestPaid,
        dti: base.actualDtiRatio,
        highlight: false,
      },
      {
        id: 'more-down',
        label: `Aportar más entrada (${plus10Financing} % financ.)`,
        detail: `Reduce préstamo en ${formatEUR(base.loanAmount - higherDown.loanAmount)}`,
        cashNeeded: higherDown.totalCashNeeded,
        monthlyPayment: higherDown.monthlyPayment,
        totalInterest: higherDown.totalInterestPaid,
        dti: higherDown.actualDtiRatio,
        highlight: false,
      },
      {
        id: 'alt-term',
        label:
          shorterYears === 20
            ? 'Acortar plazo a 20 años'
            : 'Ampliar plazo a 30 años',
        detail:
          shorterYears === 20
            ? `Ahorras ${formatEUR(Math.max(0, base.totalInterestPaid - termAlt.totalInterestPaid))} en intereses`
            : 'Reduce cuota mensual a cambio de mayor interés total',
        cashNeeded: termAlt.totalCashNeeded,
        monthlyPayment: termAlt.monthlyPayment,
        totalInterest: termAlt.totalInterestPaid,
        dti: termAlt.actualDtiRatio,
        highlight: false,
      },
      {
        id: 'wait-12m',
        label: 'Esperar 12 meses ahorrando',
        detail: `Ahorro est. ${formatEUR(projectedSavings12m)} (+${formatEUR(Math.max(0, state.savings.monthlySavings) * 12)})`,
        cashNeeded: wait12m.totalCashNeeded,
        monthlyPayment: wait12m.monthlyPayment,
        totalInterest: wait12m.totalInterestPaid,
        dti: wait12m.actualDtiRatio,
        highlight: wait12m.isWithinSavingsLimit && !base.isWithinSavingsLimit,
      },
    ];
  }, [state.mortgage, state.savings.monthlySavings]);

  const latestSnapshot = history[0] ?? null;
  const deltaVsLatest = useMemo(
    () =>
      latestSnapshot && readiness.isComputable
        ? compareReadinessSnapshots(readiness, latestSnapshot)
        : null,
    [latestSnapshot, readiness]
  );

  const handleSaveSnapshot = () => {
    if (!readiness.isComputable) return;
    const snap = createReadinessSnapshot(
      readiness,
      {
        propertyPrice: state.mortgage.propertyPrice,
        availableSavings: state.mortgage.availableSavings,
      },
      snapshotLabel.trim() || undefined
    );
    const next = [snap, ...history].slice(0, 12);
    setHistory(next);
    saveReadinessHistory(next);
    setSnapshotLabel('');
    setSavedNotice(`Evaluación guardada: ${snap.score}/100 (${snap.label}).`);
    window.setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveReadinessHistory([]);
  };

  const handleDownloadPdf = () => {
    downloadReadinessAndStressPdf({
      readiness,
      stress,
      propertyPrice: state.mortgage.propertyPrice,
      monthlyIncome: state.mortgage.monthlyNetIncome,
      availableSavings: state.mortgage.availableSavings,
    });
  };

  const gaugeRadius = 46;
  const gaugeCirc = 2 * Math.PI * gaugeRadius;
  const gaugeOffset =
    gaugeCirc *
    (1 - Math.max(0, Math.min(100, readiness.isComputable ? readiness.score : 0)) / 100);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-7 sm:py-10 space-y-8">
      <PageHeader
        kicker="Informe financiero ejecutivo · Índice y estrés"
        title="Diagnóstico completo de compra de vivienda"
        description="Evaluación estructurada de tu capacidad real de compra, liquidez necesaria, esfuerzo hipotecario, escenarios alternativos y resistencia ante imprevistos."
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('asistente')}
              className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[40px]"
            >
              <Bot className="h-3.5 w-3.5 text-[#0A7B59]" />
              Consultar IA
            </button>
            <button
              type="button"
              disabled={!readiness.isComputable}
              onClick={handleDownloadPdf}
              className="ft-btn-accent px-4 py-2 text-xs min-h-[40px] disabled:opacity-50"
            >
              <FileDown className="h-3.5 w-3.5" />
              Descargar informe PDF
            </button>
          </div>
        }
      />

      {/* Conmutador limpio */}
      <div
        role="tablist"
        aria-label="Tipo de análisis"
        className="ft-tab-bar"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'readiness'}
          onClick={() => setActiveTab('readiness')}
          className={`ft-tab inline-flex items-center gap-2 ${
            activeTab === 'readiness' ? 'ft-tab-active' : ''
          }`}
        >
          <TrendingUp className="h-3.5 w-3.5 text-[#0A7B59] shrink-0" />
          <span>Informe ejecutivo (0–100)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stress'}
          onClick={() => setActiveTab('stress')}
          className={`ft-tab inline-flex items-center gap-2 ${
            activeTab === 'stress' ? 'ft-tab-active' : ''
          }`}
        >
          <Activity className="h-3.5 w-3.5 text-[#0A7B59] shrink-0" />
          <span>Test de estrés ({stress.scenarios.length} escenarios)</span>
        </button>
      </div>

      {/* Supuestos editables */}
      <section className="ft-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0A1628]">
              Parámetros y supuestos editables
            </h2>
            <p className="text-xs text-[#667085]">
              Conectado con tus ingresos ({formatEUR(state.mortgage.monthlyNetIncome)}/mes), ahorro ({formatEUR(state.mortgage.availableSavings)}) y vivienda ({formatEUR(state.mortgage.propertyPrice)}).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="self-start sm:self-auto text-xs font-semibold text-[#0A7B59] hover:underline whitespace-nowrap"
          >
            Editar cifras base
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <NumericInputField
            label="Gastos fijos del hogar"
            unit="EUR"
            value={monthlyLivingExpenses}
            onChange={setMonthlyLivingExpenses}
            min={0}
            max={NUMERIC_LIMITS.incomeMax}
            step={50}
            helper="Alimentación, suministros y gastos sin hipoteca."
            isAssumption
          />

          <div className="space-y-1.5">
            <label
              htmlFor="income-stability-select"
              className="block text-[13px] font-medium text-[#0A1628]"
            >
              Estabilidad laboral
            </label>
            <select
              id="income-stability-select"
              value={incomeStability}
              onChange={(e) => {
                setIncomeStability(e.target.value as IncomeStabilityOption);
                setHasConfirmedStability(true);
              }}
              className="w-full min-h-[42px] rounded-lg border border-[#D4D8DF] bg-white px-3 py-2 text-xs sm:text-sm text-[#0A1628] focus:border-[#0A1628] focus:outline-none"
            >
              {(Object.keys(INCOME_STABILITY_LABELS) as IncomeStabilityOption[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {INCOME_STABILITY_LABELS[key]}
                  </option>
                )
              )}
            </select>
            <p className="text-[11px] text-[#667085]">
              {hasConfirmedStability ? 'Confirmado por ti.' : 'Supuesto editable.'}
            </p>
          </div>

          <NumericInputField
            label="Gasto imprevisto (estrés)"
            unit="EUR"
            value={unexpectedCostEur}
            onChange={setUnexpectedCostEur}
            min={0}
            max={NUMERIC_LIMITS.unexpectedCostMax}
            step={500}
            helper="Derrama, reforma urgente o avería."
            isAssumption
          />

          <NumericInputField
            label="Subsidio / ingreso temporal"
            unit="EUR"
            value={unemploymentIncomeEur}
            onChange={setUnemploymentIncomeEur}
            min={0}
            max={NUMERIC_LIMITS.incomeMax}
            step={100}
            helper="Ingreso alternativo ante pérdida temporal de empleo."
            isAssumption
          />
        </div>
      </section>

      {/* PESTAÑA 1: INFORME EJECUTIVO DE PREPARACIÓN */}
      {activeTab === 'readiness' && (
        <div className="space-y-8">
          {/* 1, 2 y 3: Resumen ejecutivo + Capacidad & Adquisición */}
          <section className="ft-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Bloque izquierdo: Luminous executive score */}
            <div className="lg:col-span-5 bg-gradient-to-br from-[#ECFDF5] via-[#F6FCFA] to-[#EFF6FA] border-b lg:border-b-0 lg:border-r border-[#D4E9E1] p-6 sm:p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0D9468]">
                  1. Resumen ejecutivo · Escala 0–100
                </p>

                <div className="flex items-center gap-5">
                  <div className="relative h-28 w-28 shrink-0">
                    <svg
                      viewBox="0 0 112 112"
                      className="h-28 w-28 -rotate-90"
                      aria-hidden="true"
                    >
                      <circle
                        cx="56"
                        cy="56"
                        r={gaugeRadius}
                        fill="none"
                        stroke="rgba(13,148,104,0.16)"
                        strokeWidth="8"
                      />
                      <circle
                        cx="56"
                        cy="56"
                        r={gaugeRadius}
                        fill="none"
                        stroke="#0D9468"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={gaugeCirc}
                        strokeDashoffset={gaugeOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display text-2xl font-bold text-[#0F172A] tabular-nums leading-none">
                        {readiness.score}
                      </span>
                      <span className="text-[10px] font-medium text-[#64748B] mt-0.5">
                        / 100
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="font-display text-lg font-bold text-[#0F172A]">
                      {readiness.bandLabel}
                    </div>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      {readiness.diagnosis}
                    </p>
                  </div>
                </div>
              </div>

              {deltaVsLatest && latestSnapshot && (
                <div className="border-t border-[#D4E9E1] pt-4 text-xs text-[#475569] space-y-1">
                  <div className="font-semibold text-[#0F172A]">
                    Comparado con "{latestSnapshot.label}"
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-display tabular-nums">
                    <span
                      className={
                        deltaVsLatest.scoreDelta > 0
                          ? 'text-[#0D9468] font-bold'
                          : deltaVsLatest.scoreDelta < 0
                            ? 'text-[#B45309] font-bold'
                            : 'text-[#64748B]'
                      }
                    >
                      {deltaVsLatest.scoreDelta >= 0 ? '+' : ''}
                      {deltaVsLatest.scoreDelta} pts
                    </span>
                    <span>
                      DTI: {deltaVsLatest.dtiDelta >= 0 ? '+' : ''}
                      {deltaVsLatest.dtiDelta.toFixed(1)}%
                    </span>
                    <span>
                      Brecha: {deltaVsLatest.cashGapDelta >= 0 ? '+' : ''}
                      {formatEUR(deltaVsLatest.cashGapDelta)}
                    </span>
                  </div>
                </div>
              )}

              <div className="border-t border-[#D4E9E1] pt-4 space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Etiqueta (ej. Tras ahorrar 5.000 €)"
                    maxLength={60}
                    className="flex-1 rounded-lg border border-[#D4E9E1] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0D9468] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!readiness.isComputable}
                    onClick={handleSaveSnapshot}
                    className="ft-btn-accent px-3.5 py-2 text-xs whitespace-nowrap disabled:opacity-50"
                  >
                    Guardar foto
                  </button>
                </div>
                {savedNotice && (
                  <p className="text-xs font-medium text-[#065F46]">
                    {savedNotice}
                  </p>
                )}
              </div>
            </div>

            {/* Bloque derecho: Cifras ejecutivas clave */}
            <div className="lg:col-span-7 p-6 sm:p-7 space-y-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#0A7B59]">
                  2. Capacidad, coste total de adquisición y esfuerzo
                </p>
                <h2 className="font-display text-lg font-bold text-[#0A1628] mt-1">
                  Radiografía financiera de tu operación
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 border-y border-[#EAECEF] py-5">
                <div>
                  <div className="text-xs text-[#667085]">
                    Precio máximo recomendable
                  </div>
                  <div className="font-mono text-2xl font-bold text-[#0A1628] tabular-nums mt-0.5">
                    {formatEUR(baseAffordability.maxAffordablePropertyOverall)}
                  </div>
                  <div className="text-[11px] text-[#596579]">
                    Objetivo actual: {formatEUR(state.mortgage.propertyPrice)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-[#667085]">
                    Coste total de compra (precio + impuestos/gastos)
                  </div>
                  <div className="font-mono text-2xl font-bold text-[#0A1628] tabular-nums mt-0.5">
                    {formatEUR(
                      state.mortgage.propertyPrice +
                        baseAffordability.estimatedPurchaseExpenses
                    )}
                  </div>
                  <div className="text-[11px] text-[#596579]">
                    Gastos e impuestos est.: {formatEUR(baseAffordability.estimatedPurchaseExpenses)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-[#667085]">
                    Liquidez necesaria vs disponible
                  </div>
                  <div className="font-mono text-lg font-bold text-[#0A1628] tabular-nums mt-0.5">
                    {formatEUR(readiness.totalCashNeeded)}{' '}
                    <span className="text-xs font-normal text-[#667085]">
                      / {formatEUR(state.mortgage.availableSavings)} disp.
                    </span>
                  </div>
                  <div
                    className={`text-[11px] font-medium ${
                      readiness.cashGap > 0 ? 'text-[#B54708]' : 'text-[#0A7B59]'
                    }`}
                  >
                    {readiness.cashGap > 0
                      ? `Faltan ${formatEUR(readiness.cashGap)} para cubrir entrada y gastos`
                      : `Reserva libre tras firmar: ${formatEUR(readiness.remainingSavingsAfterPurchase)} (${readiness.postPurchaseEmergencyMonths.toFixed(1)} meses)`}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-[#667085]">
                    Cuota hipotecaria y esfuerzo DTI
                  </div>
                  <div className="font-mono text-lg font-bold text-[#0A1628] tabular-nums mt-0.5">
                    {formatEUR(readiness.monthlyMortgagePayment, 0)}/mes{' '}
                    <span
                      className={`text-xs font-semibold ${
                        readiness.dtiRatioPercent <= 35
                          ? 'text-[#0A7B59]'
                          : 'text-[#B42318]'
                      }`}
                    >
                      ({readiness.dtiRatioPercent.toFixed(1).replace('.', ',')} % DTI)
                    </span>
                  </div>
                  <div className="text-[11px] text-[#596579]">
                    Préstamo estimado: {formatEUR(baseAffordability.loanAmount)} ·{' '}
                    <span className="whitespace-nowrap">
                      Margen tipos: +{formatPercentES(stress.maxSurvivableRateIncreasePercent, 2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 5 Pilares auditables */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#596579]">
                    3. Desglose de puntuación (5 pilares auditables)
                  </h3>
                </div>
                <div className="space-y-3">
                  {readiness.pillars.map((pillar) => {
                    const pct =
                      pillar.maxScore > 0
                        ? Math.round((pillar.score / pillar.maxScore) * 100)
                        : 0;
                    const barTone =
                      pillar.status === 'strong'
                        ? 'bg-[#0A7B59]'
                        : pillar.status === 'moderate'
                          ? 'bg-[#0A1628]'
                          : 'bg-[#B42318]';
                    return (
                      <div key={pillar.id} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-[#0A1628]">
                            {pillar.label}
                          </span>
                          <div className="flex items-baseline gap-3 font-mono tabular-nums shrink-0">
                            <span className="text-[#667085]">{pillar.metricValue}</span>
                            <span className="font-semibold text-[#0A1628]">
                              {pillar.score}/{pillar.maxScore}
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-[2px] bg-[#EAECEF] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${barTone}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-[#667085]">
                          <span>{pillar.explanation}</span>
                          <span className="shrink-0">{pillar.targetLabel}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 4. Fortalezas, aspectos a reforzar y riesgos identificados */}
          <section className="ft-panel grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF]">
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0A7B59]">
                <CheckCircle2 className="h-4 w-4" />
                Puntos fuertes
              </div>
              {readiness.strengths.length === 0 ? (
                <p className="text-xs text-[#667085]">
                  Todavía no hay pilares en zona fuerte con estos parámetros.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs text-[#344054] leading-relaxed">
                  {readiness.strengths.map((item) => (
                    <li
                      key={item}
                      className="border-b border-[#F1F3F6] pb-2 last:border-0 last:pb-0"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#B54708]">
                <AlertTriangle className="h-4 w-4" />
                Aspectos a reforzar
              </div>
              {readiness.weaknesses.length === 0 ? (
                <p className="text-xs text-[#667085]">
                  No se detectan debilidades críticas en tu escenario actual.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs text-[#344054] leading-relaxed">
                  {readiness.weaknesses.map((item) => (
                    <li
                      key={item}
                      className="border-b border-[#F1F3F6] pb-2 last:border-0 last:pb-0"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#B42318]">
                <ShieldAlert className="h-4 w-4" />
                Riesgos identificados
              </div>
              {readiness.risks.length === 0 ? (
                <p className="text-xs text-[#667085]">
                  Sin alertas de riesgo elevado con los supuestos introducidos.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs text-[#344054] leading-relaxed">
                  {readiness.risks.map((item) => (
                    <li
                      key={item}
                      className="border-b border-[#F1F3F6] pb-2 last:border-0 last:pb-0"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* 5. Escenarios alternativos comparados */}
          <section className="ft-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#0A1628]">
                  4. Escenarios alternativos comparados
                </h2>
                <p className="text-xs text-[#667085]">
                  Simulaciones orientativas derivadas de tus cifras actuales para evaluar qué palanca mejora más tu operación
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('stress')}
                className="text-xs font-semibold text-[#0A7B59] hover:underline self-start sm:self-auto whitespace-nowrap"
              >
                Abrir test de estrés completo →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="ft-ledger-table">
                <thead>
                  <tr>
                    <th>Escenario</th>
                    <th className="text-right">Liquidez requerida</th>
                    <th className="text-right">Cuota mensual</th>
                    <th className="text-right">DTI</th>
                    <th className="text-right">Intereses totales</th>
                  </tr>
                </thead>
                <tbody>
                  {alternativeScenarios.map((sc) => (
                    <tr
                      key={sc.id}
                      className={sc.highlight ? 'bg-[#F3FAF7]/60' : undefined}
                    >
                      <td>
                        <div className="font-semibold text-[#0A1628]">{sc.label}</div>
                        <div className="text-[11px] text-[#667085]">{sc.detail}</div>
                      </td>
                      <td className="text-right font-mono tabular-nums">
                        {formatEUR(sc.cashNeeded)}
                      </td>
                      <td className="text-right font-mono tabular-nums font-semibold text-[#0A1628]">
                        {formatEUR(sc.monthlyPayment, 0)}/mes
                      </td>
                      <td className="text-right font-mono tabular-nums">
                        {sc.dti !== null ? `${sc.dti.toFixed(1)} %` : '—'}
                      </td>
                      <td className="text-right font-mono tabular-nums">
                        {formatEUR(sc.totalInterest)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 6. Recomendaciones priorizadas y plan de acción */}
          <section className="ft-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECEF]">
              <h2 className="font-display text-base font-bold text-[#0A1628]">
                5. Recomendaciones priorizadas y plan de acción
              </h2>
            </div>
            <div className="divide-y divide-[#F1F3F6]">
              {readiness.recommendedActions.map((action) => (
                <div
                  key={action.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFBFC] transition-colors"
                >
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <span
                        className={`font-semibold ${
                          action.priority === 'alta'
                            ? 'text-[#B42318]'
                            : action.priority === 'media'
                              ? 'text-[#B54708]'
                              : 'text-[#0A7B59]'
                        }`}
                      >
                        Prioridad {action.priority}
                      </span>
                      {action.potentialPointsGain > 0 && (
                        <span className="font-mono font-medium text-[#0A7B59]">
                          +{action.potentialPointsGain} pts potenciales
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[#0A1628]">
                      {action.title}
                    </h3>
                    <p className="text-xs text-[#596579] leading-relaxed">
                      {action.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(action.targetRoute)}
                    className="ft-btn-secondary self-start sm:self-center px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
                  >
                    {action.ctaLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 7. Historial de evaluaciones */}
          <section className="ft-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECEF] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#0A7B59]" />
                <h2 className="font-display text-base font-bold text-[#0A1628]">
                  Historial de evaluaciones guardadas ({history.length})
                </h2>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="text-xs font-medium text-[#667085] hover:text-[#B42318]"
                >
                  Limpiar historial
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="px-6 py-5 text-xs text-[#667085]">
                Guarda una foto de tu diagnóstico actual para comparar cómo mejora tu preparación conforme ahorras o ajustas el presupuesto.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="ft-ledger-table">
                  <thead>
                    <tr>
                      <th>Evaluación</th>
                      <th>Índice</th>
                      <th>Vivienda</th>
                      <th>Ahorro</th>
                      <th>DTI</th>
                      <th>Colchón</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {history.map((snap) => (
                      <tr key={snap.id}>
                        <td className="font-sans font-medium text-[#0A1628]">
                          {snap.label}
                        </td>
                        <td className="font-bold text-[#0A7B59]">
                          {snap.score}/100
                        </td>
                        <td>{formatEUR(snap.propertyPrice)}</td>
                        <td>{formatEUR(snap.availableSavings)}</td>
                        <td>{snap.dtiRatioPercent.toFixed(1)} %</td>
                        <td>{snap.postPurchaseEmergencyMonths.toFixed(1)} meses</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Diferencia clara Gratis vs FinanTool Premium */}
          {!isPro && (
            <section className="ft-panel p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 bg-[#FAFBFC]">
              <div className="space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A1628]">
                  <Lock className="h-3.5 w-3.5 text-[#0A7B59]" />
                  Qué incluye Gratis vs FinanTool Premium
                </div>
                <p className="text-xs text-[#596579] leading-relaxed">
                  Tienes acceso gratuito completo a tu índice 0–100, capacidad máxima, escenarios comparados y exportación PDF básica. Con{' '}
                  <strong className="text-[#0A1628]">FinanTool Premium (7,99 €/mes)</strong> desbloqueas el comparador paralelo de hasta 5 viviendas, seguimiento mensual en la nube, proyección patrimonial a 20 años y el Asistente IA conectado a tus datos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('precios')}
                className="ft-btn-primary px-4 py-2.5 text-xs whitespace-nowrap shrink-0"
              >
                Comparar planes y activar Premium
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </section>
          )}

          <p className="text-[11px] text-[#667085] leading-relaxed">
            {readiness.disclaimer}
          </p>
        </div>
      )}

      {/* PESTAÑA 2: TEST DE ESTRÉS FINANCIERO */}
      {activeTab === 'stress' && (
        <div className="space-y-6">
          <section className="ft-panel grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF]">
            <div className="p-5 sm:p-6 space-y-1">
              <div className="text-xs text-[#667085]">Nivel de resiliencia</div>
              <div
                className={`font-display text-2xl font-bold capitalize ${
                  stress.resilienceLevel === 'alta'
                    ? 'text-[#0A7B59]'
                    : stress.resilienceLevel === 'media'
                      ? 'text-[#B54708]'
                      : 'text-[#B42318]'
                }`}
              >
                {stress.resilienceLevel}
              </div>
              <p className="text-[11px] text-[#596579] leading-relaxed">
                {stress.resilienceSummary}
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-1">
              <div className="text-xs text-[#667085]">
                Margen máximo de subida de tipos
              </div>
              <div className="font-mono text-2xl font-bold text-[#0A1628] tabular-nums">
                +{formatPercentES(stress.maxSurvivableRateIncreasePercent, 2)}
              </div>
              <p className="text-[11px] text-[#596579]">
                Antes de entrar en déficit mensual con tus ingresos y gastos base.
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-1">
              <div className="text-xs text-[#667085]">
                Reserva libre tras comprar
              </div>
              <div className="font-mono text-2xl font-bold text-[#0A1628] tabular-nums">
                {formatEUR(stress.remainingSavingsAfterPurchase)}
              </div>
              <p className="text-[11px] text-[#596579]">
                Ahorro disponible menos entrada y gastos ({formatEUR(stress.totalCashNeeded)}).
              </p>
            </div>
          </section>

          {stress.warnings.length > 0 && (
            <section className="rounded-[10px] border border-[#F5D6A7] bg-[#FFFAEB] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#B54708]">
                <AlertTriangle className="h-4 w-4" />
                Alertas detectadas en escenarios adversos
              </div>
              <ul className="space-y-1 text-xs text-[#7A2E0E] leading-relaxed list-disc pl-4">
                {stress.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="ft-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="ft-ledger-table">
                <thead>
                  <tr>
                    <th className="min-w-[230px]">Escenario simulado</th>
                    <th className="text-right">Tipo</th>
                    <th className="text-right">Cuota</th>
                    <th className="text-right">Balance mes</th>
                    <th className="text-right">DTI</th>
                    <th className="text-right">Autonomía</th>
                  </tr>
                </thead>
                <tbody>
                  {stress.scenarios.map((s) => (
                    <tr
                      key={s.id}
                      className={
                        s.id === 'combined_adverse' ? 'bg-[#FAFBFC]' : undefined
                      }
                    >
                      <td>
                        <div className="font-semibold text-[#0A1628] text-xs sm:text-sm">
                          {s.label}
                        </div>
                        <div className="text-[11px] text-[#667085] mt-0.5">
                          {s.description}
                        </div>
                      </td>
                      <td className="text-right font-mono tabular-nums text-xs">
                        {formatPercentES(s.effectiveAnnualRate, 2)}
                      </td>
                      <td className="text-right font-mono tabular-nums text-[#0A1628] text-xs font-medium">
                        {formatEUR(s.monthlyMortgagePayment, 0)}
                      </td>
                      <td
                        className={`text-right font-mono tabular-nums text-xs font-semibold ${
                          s.severity === 'deficit'
                            ? 'text-[#B42318]'
                            : s.severity === 'tight'
                              ? 'text-[#B54708]'
                              : 'text-[#0A7B59]'
                        }`}
                      >
                        {s.monthlyBalance >= 0 ? '+' : ''}
                        {formatEUR(s.monthlyBalance, 0)}
                      </td>
                      <td className="text-right font-mono tabular-nums text-xs">
                        {s.dtiRatioPercent !== null
                          ? `${s.dtiRatioPercent.toFixed(1)} %`
                          : '—'}
                      </td>
                      <td className="text-right font-mono tabular-nums text-xs">
                        {s.runwayMonths === null ? (
                          <span className="font-sans font-medium text-[#0A7B59]">
                            Sostenible
                          </span>
                        ) : (
                          <span
                            className={
                              s.runwayMonths < 3
                                ? 'font-semibold text-[#B42318]'
                                : s.runwayMonths < 6
                                  ? 'font-semibold text-[#B54708]'
                                  : 'font-semibold text-[#0A1628]'
                            }
                          >
                            {s.runwayMonths.toFixed(1)} meses
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-[11px] text-[#667085] leading-relaxed">
            Escenarios hipotéticos calculados a partir de tus datos actuales. No representan previsiones económicas ni ofertas bancarias vinculantes.
          </p>
        </div>
      )}
    </div>
  );
};
