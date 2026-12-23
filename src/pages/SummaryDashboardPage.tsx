import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  FileDown,
  Info,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  AppRoute,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { useAuth } from '../contexts/AuthContext';
import { usePurchasePlansStore } from '../hooks/usePurchasePlansStore';
import { usePersonalFinanceStore } from '../hooks/usePersonalFinanceStore';
import { useHomebuyerWorkspace } from '../hooks/useHomebuyerWorkspace';
import {
  type EpistemicKind,
  buildFinancialControlCenter,
} from '../utils/controlCenterEngine';
import { calculateReadinessScore } from '../utils/readinessScoreEngine';
import {
  ControlCenterSavingsChart,
  ControlCenterStructureBars,
} from '../components/charts/ControlCenterCharts';
import { BreakdownRow } from '../components/FormControls';
import { PremiumUpgradeCallout } from '../components/PremiumUpgradeCallout';
import { StatusBanner } from '../components/ui/FinanToolUI';

interface SummaryDashboardPageProps {
  state: FinanToolPersistedState;
  scenariosCount?: number;
  onNavigate: (route: AppRoute) => void;
  onSyncAllFromCostsAndMortgage: () => void;
  onDownloadPdf: () => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

const EPISTEMIC_META: Record<
  EpistemicKind,
  { label: string; colorClass: string }
> = {
  user_input: {
    label: 'Introducido',
    colorClass: 'text-[#0A1628]',
  },
  estimate: {
    label: 'Estimación',
    colorClass: 'text-[#B54708]',
  },
  calculated: {
    label: 'Calculado',
    colorClass: 'text-[#0A7B59]',
  },
};

const EpistemicTag: React.FC<{
  kind: EpistemicKind;
  inverted?: boolean;
}> = ({ kind, inverted = false }) => {
  const meta = EPISTEMIC_META[kind];
  if (inverted) {
    const invertedColor =
      kind === 'calculated'
        ? 'text-[#6FE3B9]'
        : kind === 'estimate'
          ? 'text-amber-300'
          : 'text-slate-300';
    return (
      <span className={`text-[11px] font-medium ${invertedColor}`}>
        {meta.label}
      </span>
    );
  }
  return (
    <span className={`text-[11px] font-medium ${meta.colorClass}`}>
      {meta.label}
    </span>
  );
};

export const SummaryDashboardPage: React.FC<SummaryDashboardPageProps> = ({
  state,
  scenariosCount = 0,
  onNavigate,
  onSyncAllFromCostsAndMortgage,
  onDownloadPdf,
  onOpenAuth,
}) => {
  const [syncedNotice, setSyncedNotice] = useState(false);
  const [actionTab, setActionTab] = useState<'recommendations' | 'milestones'>(
    'recommendations'
  );

  const { user, authReady, emailVerified, entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const {
    activePlan,
    activeSnapshots,
    syncStatus: planSyncStatus,
  } = usePurchasePlansStore(user, authReady, isPremium);
  const { workspace: personalFinance, syncState: pfSyncState } =
    usePersonalFinanceStore();
  const { workspace: homebuyerWorkspace } = useHomebuyerWorkspace();

  const controlCenter = useMemo(
    () =>
      buildFinancialControlCenter({
        finanToolState: state,
        purchasePlan: activePlan,
        purchasePlanSnapshots: activeSnapshots,
        personalFinance: isPremium ? personalFinance : null,
        hasPremiumAccess: isPremium && emailVerified,
        homebuyerWorkspace: hasKit ? homebuyerWorkspace : null,
        hasKitAccess: hasKit && emailVerified,
        scenariosCount,
        userUid: user?.uid ?? null,
        isAuthenticated: Boolean(user),
        emailVerified,
      }),
    [
      state,
      activePlan,
      activeSnapshots,
      isPremium,
      personalFinance,
      emailVerified,
      hasKit,
      homebuyerWorkspace,
      scenariosCount,
      user,
    ]
  );

  const readinessPreview = useMemo(
    () =>
      calculateReadinessScore({
        monthlyNetIncome: state.mortgage.monthlyNetIncome,
        existingMonthlyDebt: state.mortgage.existingMonthlyDebt,
        monthlyFixedExpenses: Math.max(
          500,
          Math.round(state.mortgage.monthlyNetIncome * 0.45)
        ),
        availableSavings: state.mortgage.availableSavings,
        monthlySavings: state.savings.monthlySavings,
        propertyPrice: state.mortgage.propertyPrice,
        financingPercentage: state.mortgage.financingPercentage,
        annualInterestRate: state.mortgage.annualInterestRate,
        durationYears: state.mortgage.durationYears,
        estimatedExpenseRate: state.mortgage.estimatedExpenseRate,
        incomeStability: 'indefinido_estable',
      }),
    [state.mortgage, state.savings.monthlySavings]
  );

  const handleSync = () => {
    onSyncAllFromCostsAndMortgage();
    setSyncedNotice(true);
    setTimeout(() => setSyncedNotice(false), 3000);
  };

  const {
    sources,
    calculatorSync,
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
  } = controlCenter;

  const isCloudSynced =
    Boolean(user) &&
    emailVerified &&
    (planSyncStatus === 'synced' || pfSyncState === 'synced');

  const greetingName = useMemo(() => {
    if (!user) return null;
    if (user.displayName && user.displayName.trim()) {
      return user.displayName.trim().split(/\s+/)[0];
    }
    if (user.email) {
      return user.email.split('@')[0];
    }
    return null;
  }, [user]);

  const hasUserReadiness =
    sources.hasAnyUserData && readinessPreview.isComputable;
  const primaryNextAction = hasUserReadiness
    ? (readinessPreview.recommendedActions[0] ?? null)
    : null;

  // Radial gauge geometry
  const gaugeRadius = 46;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeScore = hasUserReadiness ? readinessPreview.score : 0;
  const gaugeOffset =
    gaugeCircumference * (1 - Math.max(0, Math.min(100, gaugeScore)) / 100);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-7 sm:py-10 space-y-8">
      {/* 1. CABECERA EJECUTIVA + CTA DOMINANTE */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#EAECEF]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#667085]">
            <span className="ft-kicker">Centro de control financiero</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#0A7B59]" />
              {user ? (
                emailVerified ? (
                  <span>
                    Cuenta verificada{isCloudSynced ? ' · Sincronizado' : ''}
                  </span>
                ) : (
                  <span>Pendiente de verificar correo</span>
                )
              ) : (
                <span>
                  Sesión local
                  {onOpenAuth ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={() => onOpenAuth('login')}
                        className="font-semibold text-[#0A7B59] hover:underline"
                      >
                        Guardar en la nube
                      </button>
                    </>
                  ) : null}
                </span>
              )}
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-[32px] font-bold tracking-[-0.03em] text-[#0A1628] leading-[1.14]">
            {greetingName
              ? `Hola, ${greetingName}: tu situación para comprar vivienda`
              : 'Tu situación financiera y capacidad de compra'}
          </h1>

          <p className="text-sm text-[#596579] max-w-2xl leading-relaxed">
            {sources.hasAnyUserData
              ? `Resumen consolidado en tiempo real desde ${sources.activeSources.join(', ')}. Cada cifra distingue dato introducido, estimación o cálculo.`
              : 'Completa tus ingresos, ahorro y precio objetivo para obtener tu capacidad de compra, brecha de liquidez y hoja de ruta en segundos.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onDownloadPdf}
            className="ft-btn-secondary px-3.5 py-2.5 text-xs min-h-[40px]"
          >
            <FileDown className="h-3.5 w-3.5 text-[#0A1628]" />
            Informe PDF
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigate(
                sources.hasAnyUserData ? 'plan' : 'hipoteca'
              )
            }
            className="ft-btn-accent px-4 py-2.5 text-xs min-h-[40px]"
          >
            <Compass className="h-3.5 w-3.5" />
            {sources.hasAnyUserData
              ? 'Continuar Mi plan de compra'
              : 'Empezar con mis datos'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Avisos operativos críticos */}
      {user && !emailVerified && (
        <StatusBanner
          tone="warning"
          title="Verifica tu correo para sincronizar tus datos en Firestore"
        >
          Por privacidad y seguridad, los datos de tu perfil en la nube solo se muestran y sincronizan tras confirmar tu dirección de correo electrónico.
        </StatusBanner>
      )}

      {calculatorSync.hasCalculatorMismatch && (
        <StatusBanner
          tone="warning"
          title="Hay valores sin sincronizar entre las calculadoras"
          action={
            <button
              type="button"
              onClick={handleSync}
              className="ft-btn-primary px-3.5 py-2 text-xs min-h-[38px]"
            >
              {syncedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Sincronizado
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sincronizar ahora
                </>
              )}
            </button>
          }
        >
          {calculatorSync.mismatchSummary}
        </StatusBanner>
      )}

      {/* Estado vacío elegante si no hay datos introducidos */}
      {!sources.hasAnyUserData && (
        <section className="ft-panel-dark p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6FE3B9]">
              Perfil pendiente de completar
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
              Tu panel se activará automáticamente con tus cifras reales
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              FinanTool nunca inventa saldos, ingresos ni patrimonios. Introduce tus datos en Mi plan o en Hipoteca para desbloquear tu capacidad de compra, el índice de preparación y el seguimiento de ahorro.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="ft-btn-accent px-4 py-2.5 text-xs min-h-[42px]"
            >
              Configurar Mi plan
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('hipoteca')}
              className="rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15 transition-colors min-h-[42px]"
            >
              Simular hipoteca
            </button>
            {isPremium && (
              <button
                type="button"
                onClick={() => onNavigate('finanzas')}
                className="rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15 transition-colors min-h-[42px]"
              >
                Finanzas Personales
              </button>
            )}
          </div>
        </section>
      )}

      {/* 2. COMPOSICIÓN PRINCIPAL ASIMÉTRICA (ENTENDIBLE EN < 5 SEGUNDOS) */}
      <section
        aria-label="Diagnóstico financiero principal"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
      >
        {/* IZQUIERDA (7 cols): Capacidad, progreso ahorro vs objetivo y tira horizontal 4 métricas */}
        <div className="lg:col-span-7 ft-panel flex flex-col justify-between overflow-hidden">
          <div className="p-6 sm:p-7 space-y-6">
            {/* Capacidad de compra & objetivo de vivienda */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-medium text-[#596579]">
                    Capacidad máxima estimada de compra
                  </span>
                  <EpistemicTag kind={mortgageCapacity.kind} />
                </div>
                <div className="font-mono text-3xl sm:text-[38px] font-bold tracking-tight tabular-nums text-[#0A1628] leading-none pt-1">
                  {mortgageCapacity.available &&
                  mortgageCapacity.recommendedMaxPropertyPriceEur !== null
                    ? formatEUR(mortgageCapacity.recommendedMaxPropertyPriceEur)
                    : 'Pendiente de datos'}
                </div>
                <p className="text-xs text-[#596579] pt-1">
                  {mortgageCapacity.available &&
                  mortgageCapacity.recommendedMaxPropertyPriceEur !== null
                    ? mortgageCapacity.limitingFactor === 'savings'
                      ? 'Factor limitante actual: liquidez disponible para entrada y gastos.'
                      : mortgageCapacity.limitingFactor === 'income'
                        ? `Factor limitante actual: ratio de esfuerzo (${mortgageCapacity.assumedDtiPercent} % DTI).`
                        : 'Posición equilibrada entre ingresos netos y liquidez disponible.'
                    : mortgageCapacity.missingReason}
                </p>
              </div>

              {homeSavingsGoal.targetPropertyPriceEur ? (
                <div className="sm:text-right shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-[#F1F3F6]">
                  <div className="text-[11px] text-[#667085]">
                    Objetivo de vivienda
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-[#0A1628]">
                    {formatEUR(homeSavingsGoal.targetPropertyPriceEur)}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('hipoteca')}
                    className="text-[11px] font-semibold text-[#0A7B59] hover:underline inline-flex items-center gap-1 mt-0.5"
                  >
                    Ajustar objetivo
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ) : null}
            </div>

            {/* Progreso hacia la liquidez necesaria (Ahorro actual vs necesario) */}
            <div className="border-t border-[#F1F3F6] pt-5 space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#0A1628]">
                    Progreso hacia entrada y gastos
                  </span>
                  <EpistemicTag kind={goalProgress.kind} />
                </div>
                {goalProgress.available &&
                goalProgress.percentAchieved !== null ? (
                  <span className="font-mono text-xs font-bold tabular-nums text-[#0A7B59]">
                    {formatPercentES(goalProgress.percentAchieved, 1)} completado
                  </span>
                ) : (
                  <span className="text-xs text-[#667085]">
                    Falta ahorro u objetivo
                  </span>
                )}
              </div>

              <div className="h-2.5 w-full rounded-[3px] bg-[#EAECEF] overflow-hidden">
                <div
                  className="h-full rounded-[3px] bg-[#0A7B59] transition-[width] duration-300"
                  style={{
                    width: `${
                      goalProgress.available
                        ? Math.max(2, goalProgress.clampedPercent)
                        : 0
                    }%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475467] tabular-nums">
                <span>
                  Ahorro disponible:{' '}
                  <strong className="font-mono text-[#0A1628]">
                    {accumulatedSavings.available &&
                    accumulatedSavings.totalSavingsEur !== null
                      ? formatEUR(accumulatedSavings.totalSavingsEur)
                      : '—'}
                  </strong>
                </span>
                <span>
                  Capital necesario:{' '}
                  <strong className="font-mono text-[#0A1628]">
                    {homeSavingsGoal.available &&
                    homeSavingsGoal.targetAmountEur !== null
                      ? formatEUR(homeSavingsGoal.targetAmountEur)
                      : '—'}
                  </strong>
                  {goalProgress.available &&
                    goalProgress.remainingEur !== null &&
                    goalProgress.remainingEur > 0 && (
                      <span className="text-[#B54708]">
                        {' '}
                        (faltan {formatEUR(goalProgress.remainingEur)}
                        {goalProgress.monthsToGoal !== null
                          ? ` · ~${formatMonthsDuration(goalProgress.monthsToGoal)}`
                          : ''}
                        )
                      </span>
                    )}
                </span>
              </div>
            </div>
          </div>

          {/* Tira horizontal de 4 cifras clave dividida por hairlines (sin cards apiladas) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[#EAECEF] bg-[#FAFBFC] divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF]">
            {/* 1. Patrimonio neto */}
            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-[#667085]">
                  Patrimonio neto
                </span>
                <EpistemicTag kind={netWorth.kind} />
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[#0A1628]">
                {netWorth.available && netWorth.valueEur !== null
                  ? formatEUR(netWorth.valueEur)
                  : 'Sin definir'}
              </div>
              <button
                type="button"
                onClick={() => onNavigate(netWorth.actionRoute)}
                className="text-[11px] font-medium text-[#0A7B59] hover:underline inline-flex items-center gap-1"
              >
                {netWorth.actionLabel}
                <ArrowRight className="h-2.5 w-2.5" />
              </button>
            </div>

            {/* 2. Cuota estimada */}
            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-[#667085]">
                  Cuota mensual
                </span>
                <EpistemicTag kind={estimatedMonthlyPayment.kind} />
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[#0A1628]">
                {estimatedMonthlyPayment.available &&
                estimatedMonthlyPayment.monthlyPaymentEur !== null
                  ? `${formatEUR(estimatedMonthlyPayment.monthlyPaymentEur, 0)}/mes`
                  : '—'}
              </div>
              <div className="text-[11px] text-[#596579] tabular-nums">
                {estimatedMonthlyPayment.dtiPercent !== null
                  ? `Esfuerzo DTI ${formatPercentES(estimatedMonthlyPayment.dtiPercent, 1)}`
                  : 'Sin simulación'}
              </div>
            </div>

            {/* 3. Gastos e impuestos */}
            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-[#667085]">
                  Impuestos y gastos
                </span>
                <EpistemicTag kind={plannedPurchaseCosts.kind} />
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[#0A1628]">
                {plannedPurchaseCosts.available &&
                plannedPurchaseCosts.totalCostsEur !== null
                  ? formatEUR(plannedPurchaseCosts.totalCostsEur)
                  : '—'}
              </div>
              <div className="text-[11px] text-[#596579] truncate">
                {plannedPurchaseCosts.community ?? 'Configura CC.AA.'}
              </div>
            </div>

            {/* 4. Colchón post-compra */}
            <div className="p-4 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-[#667085]">
                  Colchón post-compra
                </span>
                <EpistemicTag kind="calculated" />
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-[#0A1628]">
                {hasUserReadiness
                  ? `${readinessPreview.postPurchaseEmergencyMonths
                      .toFixed(1)
                      .replace('.', ',')} meses`
                  : '—'}
              </div>
              <div className="text-[11px] text-[#596579] tabular-nums">
                {hasUserReadiness
                  ? readinessPreview.remainingSavingsAfterPurchase > 0
                    ? `${formatEUR(readinessPreview.remainingSavingsAfterPurchase)} libres`
                    : 'Sin reserva libre'
                  : 'Referencia: 3–6 m'}
              </div>
            </div>
          </div>
        </div>

        {/* DERECHA (5 cols): Superficie Navy Midnight con Gauge radial 0-100 y siguiente paso */}
        <aside className="lg:col-span-5 ft-panel-dark p-6 sm:p-7 flex flex-col justify-between space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6FE3B9]">
                Índice de preparación
              </p>
              <h2 className="font-display text-lg font-bold text-white">
                {hasUserReadiness
                  ? readinessPreview.bandLabel
                  : 'Pendiente de datos'}
              </h2>
            </div>
            <EpistemicTag kind="calculated" inverted />
          </div>

          <div className="flex items-center gap-5">
            {/* SVG Radial Score Gauge */}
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
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="8"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={gaugeRadius}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={gaugeCircumference}
                  strokeDashoffset={gaugeOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-2xl font-bold text-white tabular-nums leading-none">
                  {hasUserReadiness ? readinessPreview.score : '—'}
                </span>
                <span className="font-mono text-[10px] text-slate-400 mt-0.5">
                  / 100
                </span>
              </div>
            </div>

            <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
              {hasUserReadiness
                ? readinessPreview.diagnosis
                : 'Introduce tus ingresos, ahorro y precio objetivo para obtener tu índice real de preparación financiera.'}
            </p>
          </div>

          {primaryNextAction ? (
            <div className="border-t border-white/10 pt-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-slate-400">
                  Prioridad nº 1 detectada
                </span>
                {primaryNextAction.potentialPointsGain > 0 && (
                  <span className="font-mono font-semibold text-[#6FE3B9]">
                    +{primaryNextAction.potentialPointsGain} pts potenciales
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-white">
                {primaryNextAction.title}
              </p>
            </div>
          ) : (
            <div className="border-t border-white/10 pt-4 space-y-1.5">
              <p className="text-[11px] font-medium text-slate-400">
                Siguiente paso recomendado
              </p>
              <p className="text-xs font-semibold text-white">
                Completa ingresos, ahorro y objetivo de vivienda en 2 minutos
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate(hasUserReadiness ? 'analisis' : 'plan')}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0A7B59] hover:bg-[#086348] px-4 py-2.5 text-xs font-semibold text-white transition-colors min-h-[40px]"
            >
              {hasUserReadiness
                ? 'Ver informe completo y test de estrés'
                : 'Activar diagnóstico con mis datos'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>
      </section>

      {/* 3. DESGLOSE TÉCNICO ABIERTO: CAPACIDAD HIPOTECARIA & COSTES DE COMPRA */}
      <section
        aria-label="Desglose de capacidad hipotecaria y costes"
        className="ft-panel grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#EAECEF]"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0A1628]">
                Desglose de capacidad hipotecaria
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Límites calculados por ingresos, deuda previa y liquidez
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hipoteca')}
              className="text-xs font-semibold text-[#0A7B59] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Editar supuestos
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {mortgageCapacity.available ? (
            <div className="divide-y divide-[#F1F3F6]">
              <BreakdownRow
                label="Hipoteca máxima según ingresos (35 % DTI)"
                value={formatEUR(mortgageCapacity.maxMortgagePrincipalEur ?? 0)}
              />
              <BreakdownRow
                label="Cuota máxima asumible"
                value={`${formatEUR(mortgageCapacity.maxAffordableMonthlyPaymentEur ?? 0)}/mes`}
              />
              {mortgageCapacity.maxPropertyBySavingsEur !== null && (
                <BreakdownRow
                  label="Tope de vivienda según ahorro actual"
                  value={formatEUR(mortgageCapacity.maxPropertyBySavingsEur)}
                />
              )}
              {estimatedMonthlyPayment.stressMonthlyPaymentEur !== null && (
                <BreakdownRow
                  label="Cuota estresada (+1,5 % en tipos)"
                  value={`${formatEUR(estimatedMonthlyPayment.stressMonthlyPaymentEur, 2)}/mes`}
                  emphasis="warning"
                />
              )}
            </div>
          ) : (
            <p className="text-xs text-[#667085] py-3">
              {mortgageCapacity.missingReason}
            </p>
          )}
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0A1628]">
                Impuestos y gastos de compraventa previstos
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                {plannedPurchaseCosts.community ?? 'Configura comunidad autónoma y tipo de inmueble'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('gastos')}
              className="text-xs font-semibold text-[#0A7B59] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Personalizar
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {plannedPurchaseCosts.available &&
          plannedPurchaseCosts.totalCostsEur !== null ? (
            <div className="divide-y divide-[#F1F3F6]">
              {plannedPurchaseCosts.taxLabel && (
                <BreakdownRow
                  label={plannedPurchaseCosts.taxLabel}
                  value={formatEUR(plannedPurchaseCosts.taxAmountEur ?? 0)}
                />
              )}
              {plannedPurchaseCosts.secondaryTaxLabel &&
                (plannedPurchaseCosts.secondaryTaxAmountEur ?? 0) > 0 && (
                  <BreakdownRow
                    label={plannedPurchaseCosts.secondaryTaxLabel}
                    value={formatEUR(
                      plannedPurchaseCosts.secondaryTaxAmountEur ?? 0
                    )}
                  />
                )}
              <BreakdownRow
                label="Notaría, registro, tasación y gestoría"
                value={formatEUR(plannedPurchaseCosts.adminFeesEur ?? 0)}
              />
              <BreakdownRow
                label="Total gastos e impuestos previstos"
                value={`${formatEUR(plannedPurchaseCosts.totalCostsEur)}${
                  plannedPurchaseCosts.effectiveCostPercent !== null
                    ? ` (${formatPercentES(plannedPurchaseCosts.effectiveCostPercent, 2)})`
                    : ''
                }`}
                emphasis="strong"
              />
            </div>
          ) : (
            <p className="text-xs text-[#667085] py-3">
              {plannedPurchaseCosts.missingReason}
            </p>
          )}
        </div>
      </section>

      {/* 4. EVOLUCIÓN DEL AHORRO Y ESTRUCTURA DE CAPITAL */}
      <section aria-label="Evolución del ahorro y estructura" className="space-y-5">
        <div className="ft-panel p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#0A1628]">
                Evolución del ahorro hacia tu objetivo
              </h2>
              <p className="text-xs text-[#667085]">
                {savingsEvolution.mode === 'both'
                  ? 'Histórico real registrado combinado con la trayectoria estimada a 36 meses.'
                  : savingsEvolution.mode === 'history_only'
                    ? 'Tus fotos mensuales reales registradas hasta la fecha.'
                    : savingsEvolution.mode === 'projection_only'
                      ? 'Trayectoria estimada a 36 meses según ahorro inicial, aportación mensual y rentabilidad.'
                      : 'Completa tu plan de ahorro para activar el gráfico interactivo.'}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {savingsEvolution.historyPoints.length > 0 && (
                <EpistemicTag kind="user_input" />
              )}
              {savingsEvolution.projectionPoints.length > 0 && (
                <EpistemicTag kind="estimate" />
              )}
            </div>
          </div>

          <ControlCenterSavingsChart
            evolution={savingsEvolution}
            onActionClick={() => onNavigate('plan')}
            actionLabel="Completar ahorro y objetivo"
          />
        </div>

        <ControlCenterStructureBars
          netWorth={netWorth}
          homeSavingsGoal={homeSavingsGoal}
          allocatedSavingsEur={goalProgress.allocatedSavingsEur}
        />
      </section>

      {/* 5. LEDGER PRIORIZADO DE ACCIONES E HITOS (ESTILO LINEAR) */}
      <section aria-label="Plan de acción e hitos" className="ft-panel overflow-hidden">
        <div className="px-6 pt-4 border-b border-[#EAECEF] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="pb-4 sm:pb-3">
            <h2 className="font-display text-base font-bold text-[#0A1628]">
              Siguiente paso y hoja de ruta
            </h2>
            <p className="text-xs text-[#667085]">
              Acciones e hitos ordenados por impacto directo en tu compra
            </p>
          </div>
          <div className="ft-tab-bar border-b-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActionTab('recommendations')}
              className={`ft-tab ${actionTab === 'recommendations' ? 'ft-tab-active' : ''}`}
            >
              Recomendaciones ({recommendations.length})
            </button>
            <button
              type="button"
              onClick={() => setActionTab('milestones')}
              className={`ft-tab ${actionTab === 'milestones' ? 'ft-tab-active' : ''}`}
            >
              Hitos de compra ({milestones.length})
            </button>
          </div>
        </div>

        {actionTab === 'recommendations' ? (
          <div className="divide-y divide-[#F1F3F6]">
            {recommendations.map((rec) => {
              const priorityLabel =
                rec.priority === 'alta'
                  ? 'Prioridad alta'
                  : rec.priority === 'positiva'
                    ? 'Favorable'
                    : 'Recomendado';
              const priorityColor =
                rec.priority === 'alta'
                  ? 'text-[#B54708]'
                  : rec.priority === 'positiva'
                    ? 'text-[#0A7B59]'
                    : 'text-[#475467]';

              return (
                <div
                  key={rec.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFBFC] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {rec.priority === 'alta' ? (
                      <AlertTriangle className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
                    ) : rec.priority === 'positiva' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#0A7B59] shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-4 w-4 text-[#0A1628] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className={`text-[11px] font-semibold ${priorityColor}`}>
                          {priorityLabel}
                        </span>
                        <h3 className="text-[13px] font-semibold text-[#0A1628]">
                          {rec.title}
                        </h3>
                      </div>
                      <p className="text-xs text-[#596579] leading-relaxed">
                        {rec.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 pl-7 sm:pl-0">
                    {rec.metricTag && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${priorityColor}`}
                      >
                        {rec.metricTag}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate(rec.route)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A7B59] hover:underline whitespace-nowrap"
                    >
                      {rec.actionLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-[#F1F3F6]">
            {milestones.map((m) => (
              <div
                key={m.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFBFC] transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {m.status === 'completed' ? (
                    <CheckCircle2 className="h-4 w-4 text-[#0A7B59] shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-[#667085] shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[13px] font-semibold text-[#0A1628]">
                        {m.title}
                      </h3>
                      {m.estimatedDateLabel && (
                        <span
                          className={`text-[11px] font-medium ${
                            m.status === 'completed'
                              ? 'text-[#0A7B59]'
                              : 'text-[#667085]'
                          }`}
                        >
                          {m.estimatedDateLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#596579] leading-relaxed">
                      {m.detail}
                    </p>
                    {m.progressPercent !== null && (
                      <div className="flex items-center gap-3 pt-0.5">
                        <div className="h-1.5 flex-1 max-w-xs rounded-[2px] bg-[#EAECEF] overflow-hidden">
                          <div
                            className={`h-full rounded-[2px] ${
                              m.status === 'completed'
                                ? 'bg-[#0A7B59]'
                                : 'bg-[#0A1628]'
                            }`}
                            style={{
                              width: `${Math.min(100, m.progressPercent)}%`,
                            }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-[#667085]">
                          {m.progressPercent.toFixed(0)} %
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(m.route)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A7B59] hover:underline whitespace-nowrap shrink-0 pl-7 sm:pl-0"
                >
                  {m.actionLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Áreas pendientes de completar en perfil (tira limpia sin tarjetas apiladas) */}
      {sources.missingProfileAreas.length > 0 && (
        <section className="ft-panel overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAECEF]">
            <h2 className="font-display text-sm font-bold text-[#0A1628]">
              Módulos opcionales para afinar el diagnóstico
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF]">
            {sources.missingProfileAreas.map((area) => (
              <div
                key={area.id}
                className="p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[#0A1628]">
                    {area.title}
                  </h3>
                  <p className="text-xs text-[#667085] leading-relaxed">
                    {area.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(area.route)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A7B59] hover:underline self-start"
                >
                  <span>{area.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Transparencia metodológica compacta */}
      <footer className="border-t border-[#EAECEF] pt-6 grid grid-cols-1 md:grid-cols-2 gap-5 text-xs text-[#596579] leading-relaxed">
        <p>
          <strong className="text-[#0A1628]">
            Transparencia de datos y cálculos:
          </strong>{' '}
          los importes de patrimonio, ingresos, deudas y ahorros proceden exclusivamente de los datos introducidos en tu sesión o cuenta. Impuestos (ITP/IVA/AJD), aranceles, tipos y plazos son estimaciones orientativas editables sin carácter contractual.
        </p>
        <p>
          <strong className="text-[#0A1628]">
            Aislamiento y seguridad:
          </strong>{' '}
          al iniciar sesión con correo verificado, cada módulo consulta únicamente los documentos de tu usuario en Firestore y respeta el nivel de tu plan contratado.
        </p>
      </footer>

      <PremiumUpgradeCallout onNavigate={onNavigate} />
    </div>
  );
};
