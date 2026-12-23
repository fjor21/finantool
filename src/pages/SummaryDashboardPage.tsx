import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  FileDown,
  Flag,
  Info,
  Landmark,
  Lightbulb,
  PiggyBank,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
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
import {
  ControlCenterSavingsChart,
  ControlCenterStructureBars,
} from '../components/charts/ControlCenterCharts';
import { BreakdownRow } from '../components/FormControls';
import { PremiumUpgradeCallout } from '../components/PremiumUpgradeCallout';
import { PageHeader, StatusBanner } from '../components/ui/FinanToolUI';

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
  { label: string; dotClass: string; textClass: string }
> = {
  user_input: {
    label: 'Dato introducido',
    dotClass: 'bg-[#0C192C]',
    textClass: 'text-[#0C192C]',
  },
  estimate: {
    label: 'Estimación',
    dotClass: 'bg-[#B54708]',
    textClass: 'text-[#B54708]',
  },
  calculated: {
    label: 'Calculado',
    dotClass: 'bg-[#0C7A59]',
    textClass: 'text-[#0C7A59]',
  },
};

const EpistemicLabel: React.FC<{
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
          : 'text-slate-200';
    return (
      <span className={`text-[11px] font-medium ${invertedColor}`}>
        {meta.label}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${meta.textClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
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

  const { user, authReady, emailVerified, entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  // Tiendas aisladas por uid y protegidas por entitlements/emailVerified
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

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-6 sm:space-y-8">
      <PageHeader
        kicker="Centro de control financiero personal"
        title="Tu situación financiera y capacidad de compra"
        description={
          sources.hasAnyUserData
            ? `Consolidación en tiempo real a partir de ${sources.activeSources.join(', ')}. Sin cifras inventadas: cada dato distingue si es introducido, estimado o calculado.`
            : 'Visualiza tu patrimonio, ahorro acumulado, capacidad hipotecaria e hitos de compra en un solo panel cuando completes tus datos reales.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[40px]"
            >
              <Compass className="h-3.5 w-3.5 text-[#0C7A59]" />
              Mi plan de compra
            </button>
            <button
              type="button"
              onClick={() => onNavigate('comparador')}
              className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[40px]"
            >
              Comparar viviendas
            </button>
            <button
              type="button"
              onClick={onDownloadPdf}
              className="ft-btn-accent px-4 py-2 text-xs min-h-[40px]"
            >
              <FileDown className="h-3.5 w-3.5" />
              Informe PDF
            </button>
          </div>
        }
      />

      {/* Leyenda epistémica y estado de privacidad/cuenta */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E4E7EC] bg-white px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <EpistemicLabel kind="user_input" />
          <EpistemicLabel kind="estimate" />
          <EpistemicLabel kind="calculated" />
        </div>
        <div className="flex items-center gap-2 text-[#475467]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
          {user ? (
            emailVerified ? (
              <span>
                Cuenta verificada{isCloudSynced ? ' · Sincronizado en tu perfil' : ''}
              </span>
            ) : (
              <span>Sesión pendiente de verificar correo</span>
            )
          ) : (
            <span>
              Modo local en este navegador
              {onOpenAuth ? (
                <>
                  {' · '}
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="font-semibold text-[#0C7A59] hover:underline"
                  >
                    Iniciar sesión para guardar en la nube
                  </button>
                </>
              ) : null}
            </span>
          )}
        </div>
      </div>

      {/* Aviso si el correo no está verificado */}
      {user && !emailVerified && (
        <StatusBanner
          tone="warning"
          title="Verifica tu correo para sincronizar tus datos de Firestore"
        >
          Por privacidad y seguridad, los datos guardados en la nube solo se muestran y sincronizan tras confirmar tu dirección de correo electrónico.
        </StatusBanner>
      )}

      {/* Aviso de sincronización entre calculadoras */}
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
                  Sincronizar todo ahora
                </>
              )}
            </button>
          }
        >
          {calculatorSync.mismatchSummary}
        </StatusBanner>
      )}

      {/* Estado vacío principal cuando todavía no hay datos introducidos */}
      {!sources.hasAnyUserData && (
        <section className="ft-card-dark p-6 sm:p-8 space-y-5">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6FE3B9]">
              Perfil pendiente de completar
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
              Aún no hemos recibido tus cifras reales
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              FinanTool nunca inventa saldos, ingresos ni patrimonios. Introduce tus datos en cualquiera de los módulos para activar automáticamente tu centro de control personal y tus gráficos de ahorro.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="ft-btn-accent px-4 py-2.5 text-xs min-h-[42px]"
            >
              Configurar Mi plan de compra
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
                Abrir Finanzas Personales
              </button>
            )}
          </div>
        </section>
      )}

      {/* BLOQUE 1–4: LOS 4 KPI PRINCIPALES DEL CENTRO DE CONTROL */}
      <section aria-label="Indicadores principales" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Patrimonio neto */}
        <article className="ft-card p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#667085] flex items-center gap-1.5">
                <Wallet className="h-3.5 w-3.5 text-[#0C192C]" />
                Patrimonio neto
              </span>
              <EpistemicLabel kind={netWorth.kind} />
            </div>

            {netWorth.available && netWorth.valueEur !== null ? (
              <>
                <div className="font-mono text-2xl sm:text-[26px] font-bold tabular-nums text-[#0C192C]">
                  {formatEUR(netWorth.valueEur)}
                </div>
                <p className="text-xs text-[#475467] tabular-nums">
                  Activos {formatEUR(netWorth.totalAssetsEur ?? 0)} · Deuda{' '}
                  {formatEUR(netWorth.totalDebtEur ?? 0)}
                </p>
              </>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="text-sm font-semibold text-[#0C192C]">
                  Sin balance patrimonial
                </div>
                <p className="text-xs text-[#667085] leading-relaxed">
                  {netWorth.missingReason}
                </p>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#EAECF0] flex items-center justify-between text-[11px]">
            <span className="text-[#667085]">
              {netWorth.sourceLabel ?? 'Finanzas Personales'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate(netWorth.actionRoute)}
              className="font-semibold text-[#0C7A59] hover:underline inline-flex items-center gap-1"
            >
              {netWorth.actionLabel}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </article>

        {/* 2. Ahorro acumulado */}
        <article className="ft-card p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#667085] flex items-center gap-1.5">
                <PiggyBank className="h-3.5 w-3.5 text-[#0C7A59]" />
                Ahorro acumulado
              </span>
              <EpistemicLabel kind={accumulatedSavings.kind} />
            </div>

            {accumulatedSavings.available &&
            accumulatedSavings.totalSavingsEur !== null ? (
              <>
                <div className="font-mono text-2xl sm:text-[26px] font-bold tabular-nums text-[#0C192C]">
                  {formatEUR(accumulatedSavings.totalSavingsEur)}
                </div>
                <p className="text-xs text-[#475467] tabular-nums">
                  {accumulatedSavings.investmentsEur &&
                  accumulatedSavings.investmentsEur > 0
                    ? `Liquidez ${formatEUR(accumulatedSavings.housingLiquidEur ?? 0)} · Inv. ${formatEUR(accumulatedSavings.investmentsEur)}`
                    : accumulatedSavings.plannedMonthlySavingsEur !== null
                      ? `Ritmo planificado: ${formatEUR(accumulatedSavings.plannedMonthlySavingsEur)}/mes`
                      : 'Capital disponible declarado'}
                </p>
              </>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="text-sm font-semibold text-[#0C192C]">
                  Ahorro no introducido
                </div>
                <p className="text-xs text-[#667085] leading-relaxed">
                  {accumulatedSavings.missingReason}
                </p>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#EAECF0] flex items-center justify-between text-[11px]">
            <span className="text-[#667085]">
              {accumulatedSavings.sourceLabel ?? 'Pendiente'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate(accumulatedSavings.actionRoute)}
              className="font-semibold text-[#0C7A59] hover:underline inline-flex items-center gap-1"
            >
              {accumulatedSavings.actionLabel}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </article>

        {/* 3. Objetivo de ahorro para comprar vivienda */}
        <article className="ft-card p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#667085] flex items-center gap-1.5">
                <Flag className="h-3.5 w-3.5 text-[#B54708]" />
                Objetivo compra vivienda
              </span>
              <EpistemicLabel kind={homeSavingsGoal.kind} />
            </div>

            {homeSavingsGoal.available &&
            homeSavingsGoal.targetAmountEur !== null ? (
              <>
                <div className="font-mono text-2xl sm:text-[26px] font-bold tabular-nums text-[#0C192C]">
                  {formatEUR(homeSavingsGoal.targetAmountEur)}
                </div>
                <p className="text-xs text-[#475467] tabular-nums">
                  {homeSavingsGoal.downPaymentEur !== null &&
                  homeSavingsGoal.closingCostsEur !== null
                    ? `Entrada ${formatEUR(homeSavingsGoal.downPaymentEur)} + Gastos ${formatEUR(homeSavingsGoal.closingCostsEur)}`
                    : 'Capital objetivo declarado para vivienda'}
                </p>
              </>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="text-sm font-semibold text-[#0C192C]">
                  Sin objetivo de vivienda
                </div>
                <p className="text-xs text-[#667085] leading-relaxed">
                  {homeSavingsGoal.missingReason}
                </p>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#EAECF0] flex items-center justify-between text-[11px]">
            <span className="text-[#667085] truncate">
              {homeSavingsGoal.targetPropertyPriceEur
                ? `Vivienda ${formatEUR(homeSavingsGoal.targetPropertyPriceEur)}`
                : homeSavingsGoal.sourceLabel ?? 'Sin definir'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate(homeSavingsGoal.actionRoute)}
              className="font-semibold text-[#0C7A59] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              {homeSavingsGoal.actionLabel}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </article>

        {/* 4. Porcentaje de objetivo conseguido */}
        <article className="ft-card-dark p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-[#6FE3B9]" />
                Objetivo conseguido
              </span>
              <EpistemicLabel kind={goalProgress.kind} inverted />
            </div>

            {goalProgress.available &&
            goalProgress.percentAchieved !== null ? (
              <>
                <div className="font-mono text-2xl sm:text-[26px] font-bold tabular-nums text-white">
                  {formatPercentES(goalProgress.percentAchieved, 1)}
                </div>
                <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#10B981] transition-[width] duration-300"
                    style={{ width: `${goalProgress.clampedPercent}%` }}
                  />
                </div>
                <p className="text-xs text-slate-300 tabular-nums">
                  {goalProgress.remainingEur === 0
                    ? `Superado en ${formatEUR(goalProgress.surplusEur ?? 0)}`
                    : `Faltan ${formatEUR(goalProgress.remainingEur ?? 0)}${
                        goalProgress.monthsToGoal !== null
                          ? ` · ~${formatMonthsDuration(goalProgress.monthsToGoal)}`
                          : ''
                      }`}
                </p>
              </>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="text-sm font-semibold text-white">
                  Progreso no calculable aún
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {goalProgress.missingReason}
                </p>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-white/10 text-[11px] text-[#6FE3B9] truncate">
            {goalProgress.estimatedCompletionLabel ??
              'Completa ahorro y objetivo de compra'}
          </div>
        </article>
      </section>

      {/* BLOQUE 5–7: CAPACIDAD HIPOTECARIA, CUOTA MENSUAL Y GASTOS PREVISTOS */}
      <section aria-label="Capacidad hipotecaria y costes de compra" className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 5. Capacidad hipotecaria estimada */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-[#EAECF0] pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0C192C] flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-[#0C7A59]" />
                  Capacidad hipotecaria estimada
                </h2>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Basada en tus ingresos y deudas reales
                </p>
              </div>
              <EpistemicLabel kind={mortgageCapacity.kind} />
            </div>

            {mortgageCapacity.available &&
            mortgageCapacity.recommendedMaxPropertyPriceEur !== null ? (
              <div className="space-y-2.5">
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E4E7EC] p-3.5">
                  <div className="text-[11px] text-[#667085]">
                    Precio máximo recomendado (ingresos + ahorros)
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums text-[#0C192C] mt-0.5">
                    {formatEUR(mortgageCapacity.recommendedMaxPropertyPriceEur)}
                  </div>
                  <div className="text-[11px] text-[#475467] mt-1">
                    {mortgageCapacity.limitingFactor === 'savings'
                      ? 'Limitado actualmente por la liquidez disponible para entrada y gastos.'
                      : mortgageCapacity.limitingFactor === 'income'
                        ? `Limitado por ratio DTI (${mortgageCapacity.assumedDtiPercent} %) sobre ingresos.`
                        : 'Equilibrado entre tu capacidad de cuota mensual y tus ahorros.'}
                  </div>
                </div>

                <BreakdownRow
                  label="Hipoteca máxima por ingresos"
                  value={formatEUR(mortgageCapacity.maxMortgagePrincipalEur ?? 0)}
                />
                <BreakdownRow
                  label={`Cuota máxima (${mortgageCapacity.assumedDtiPercent} % DTI)`}
                  value={`${formatEUR(mortgageCapacity.maxAffordableMonthlyPaymentEur ?? 0)}/mes`}
                />
                {mortgageCapacity.maxPropertyBySavingsEur !== null && (
                  <BreakdownRow
                    label="Tope vivienda según ahorro actual"
                    value={formatEUR(mortgageCapacity.maxPropertyBySavingsEur)}
                  />
                )}
                <p className="text-[11px] text-[#667085] pt-1">
                  Supuestos editables: {formatPercentES(mortgageCapacity.assumedInterestRatePercent, 2)} TIN ·{' '}
                  {mortgageCapacity.assumedDurationYears} años ·{' '}
                  {mortgageCapacity.assumedFinancingPercent} % financiación.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] p-4 space-y-2">
                <p className="text-xs font-semibold text-[#0C192C]">
                  Faltan tus ingresos netos mensuales
                </p>
                <p className="text-xs text-[#667085] leading-relaxed">
                  {mortgageCapacity.missingReason}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline pt-1"
          >
            Ajustar capacidad hipotecaria
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>

        {/* 6. Cuota mensual estimada */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-[#EAECF0] pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0C192C]">
                  Cuota mensual estimada
                </h2>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Sistema de amortización francés
                </p>
              </div>
              <EpistemicLabel kind={estimatedMonthlyPayment.kind} />
            </div>

            {estimatedMonthlyPayment.available &&
            estimatedMonthlyPayment.monthlyPaymentEur !== null ? (
              <div className="space-y-2.5">
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E4E7EC] p-3.5 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-[#667085]">Cuota orientativa</div>
                    <div className="font-mono text-2xl font-bold tabular-nums text-[#0C192C]">
                      {formatEUR(estimatedMonthlyPayment.monthlyPaymentEur, 2)}
                      <span className="text-xs font-normal text-[#667085]">/mes</span>
                    </div>
                  </div>
                  {estimatedMonthlyPayment.dtiPercent !== null && (
                    <div className="text-right">
                      <div className="text-[11px] text-[#667085]">Esfuerzo DTI</div>
                      <div
                        className={`font-mono text-sm font-bold tabular-nums ${
                          estimatedMonthlyPayment.effortStatus === 'healthy'
                            ? 'text-[#0C7A59]'
                            : estimatedMonthlyPayment.effortStatus === 'caution'
                              ? 'text-[#B54708]'
                              : 'text-[#B42318]'
                        }`}
                      >
                        {formatPercentES(estimatedMonthlyPayment.dtiPercent, 1)}
                      </div>
                    </div>
                  )}
                </div>

                <BreakdownRow
                  label="Préstamo estimado"
                  value={formatEUR(estimatedMonthlyPayment.loanAmountEur ?? 0)}
                />
                <BreakdownRow
                  label="Tipo y plazo asumidos"
                  value={`${formatPercentES(estimatedMonthlyPayment.interestRatePercent ?? 0, 2)} · ${estimatedMonthlyPayment.durationYears} años`}
                />
                {estimatedMonthlyPayment.stressMonthlyPaymentEur !== null && (
                  <BreakdownRow
                    label="Escenario estrés (+1,5 % tipo)"
                    value={`${formatEUR(estimatedMonthlyPayment.stressMonthlyPaymentEur, 2)}/mes`}
                    emphasis="warning"
                  />
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] p-4 space-y-2">
                <p className="text-xs font-semibold text-[#0C192C]">
                  Sin simulación de vivienda activa
                </p>
                <p className="text-xs text-[#667085] leading-relaxed">
                  {estimatedMonthlyPayment.missingReason}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline pt-1"
          >
            Simular tipos y plazos
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>

        {/* 7. Gastos de compra previstos */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-[#EAECF0] pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0C192C] flex items-center gap-2">
                  <ReceiptText className="h-4 w-4 text-[#B54708]" />
                  Gastos de compra previstos
                </h2>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  {plannedPurchaseCosts.community ?? 'Impuestos y aranceles autonómicos'}
                </p>
              </div>
              <EpistemicLabel kind={plannedPurchaseCosts.kind} />
            </div>

            {plannedPurchaseCosts.available &&
            plannedPurchaseCosts.totalCostsEur !== null ? (
              <div className="space-y-2.5">
                <div className="rounded-lg bg-[#F8FAFC] border border-[#E4E7EC] p-3.5 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-[#667085]">
                      Total impuestos y gastos
                    </div>
                    <div className="font-mono text-2xl font-bold tabular-nums text-[#0C192C]">
                      {formatEUR(plannedPurchaseCosts.totalCostsEur)}
                    </div>
                  </div>
                  {plannedPurchaseCosts.effectiveCostPercent !== null && (
                    <span className="font-mono text-xs font-semibold text-[#B54708] tabular-nums">
                      {formatPercentES(plannedPurchaseCosts.effectiveCostPercent, 2)} s/ precio
                    </span>
                  )}
                </div>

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
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] p-4 space-y-2">
                <p className="text-xs font-semibold text-[#0C192C]">
                  Falta definir inmueble y comunidad
                </p>
                <p className="text-xs text-[#667085] leading-relaxed">
                  {plannedPurchaseCosts.missingReason}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('gastos')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline pt-1"
          >
            Personalizar impuestos y aranceles
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>
      </section>

      {/* BLOQUE 8: GRÁFICOS PROFESIONALES DE EVOLUCIÓN Y ESTRUCTURA */}
      <section aria-label="Evolución del ahorro y composición" className="space-y-4">
        <div className="ft-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#0C192C]">
                Evolución del ahorro
              </h2>
              <p className="text-xs text-[#667085]">
                {savingsEvolution.mode === 'both'
                  ? 'Histórico real registrado por ti combinado con la trayectoria proyectada hacia tu objetivo.'
                  : savingsEvolution.mode === 'history_only'
                    ? 'Tus fotos mensuales reales registradas hasta la fecha.'
                    : savingsEvolution.mode === 'projection_only'
                      ? 'Trayectoria estimada a 36 meses según tu ahorro inicial, aportación mensual y rentabilidad asumida.'
                      : 'Completa tu plan de ahorro para desbloquear el gráfico interactivo de evolución.'}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {savingsEvolution.historyPoints.length > 0 && (
                <EpistemicLabel kind="user_input" />
              )}
              {savingsEvolution.projectionPoints.length > 0 && (
                <EpistemicLabel kind="estimate" />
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

      {/* BLOQUE 9 & 10: PRÓXIMOS HITOS Y RECOMENDACIONES PRÁCTICAS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 9. Próximos hitos financieros */}
        <div className="lg:col-span-6 ft-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EAECF0] pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0C192C] flex items-center gap-2">
                <Flag className="h-4 w-4 text-[#0C7A59]" />
                Próximos hitos financieros
              </h2>
              <p className="text-xs text-[#667085]">
                Metas concretas ordenadas por impacto en tu compra
              </p>
            </div>
            <span className="text-xs font-mono text-[#667085]">
              {milestones.length} {milestones.length === 1 ? 'hito' : 'hitos'}
            </span>
          </div>

          <div className="space-y-3">
            {milestones.map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {m.status === 'completed' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-4 w-4 text-[#0C192C] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-xs sm:text-[13px] font-semibold text-[#0C192C]">
                        {m.title}
                      </h3>
                      <p className="text-xs text-[#475467] leading-relaxed">
                        {m.detail}
                      </p>
                    </div>
                  </div>
                  {m.estimatedDateLabel && (
                    <span
                      className={`shrink-0 text-[11px] font-medium whitespace-nowrap ${
                        m.status === 'completed'
                          ? 'text-[#0C7A59]'
                          : 'text-[#667085]'
                      }`}
                    >
                      {m.estimatedDateLabel}
                    </span>
                  )}
                </div>

                {m.progressPercent !== null && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-[#E4E7EC] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.status === 'completed'
                            ? 'bg-[#0C7A59]'
                            : 'bg-[#0C192C]'
                        }`}
                        style={{ width: `${Math.min(100, m.progressPercent)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono tabular-nums text-[#667085]">
                    {m.progressPercent !== null
                      ? `${m.progressPercent.toFixed(0)} % completado`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(m.route)}
                    className="font-semibold text-[#0C7A59] hover:underline inline-flex items-center gap-1"
                  >
                    {m.actionLabel}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 10. Recomendaciones prácticas basadas en tus datos */}
        <div className="lg:col-span-6 ft-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EAECF0] pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0C192C] flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-[#B54708]" />
                Recomendaciones prácticas
              </h2>
              <p className="text-xs text-[#667085]">
                Acciones concretas generadas únicamente con tus cifras reales
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {recommendations.map((rec) => {
              const borderClass =
                rec.priority === 'alta'
                  ? 'border-[#F5D6A7] bg-[#FFFAEB]'
                  : rec.priority === 'positiva'
                    ? 'border-[#BCE3D6] bg-[#ECF7F3]'
                    : 'border-[#E4E7EC] bg-white';
              const badgeColor =
                rec.priority === 'alta'
                  ? 'text-[#B54708]'
                  : rec.priority === 'positiva'
                    ? 'text-[#0C7A59]'
                    : 'text-[#475467]';

              return (
                <div
                  key={rec.id}
                  className={`rounded-lg border p-4 space-y-2 ${borderClass}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      {rec.priority === 'alta' ? (
                        <AlertTriangle className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
                      ) : rec.priority === 'positiva' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                      ) : (
                        <Lightbulb className="h-4 w-4 text-[#0C192C] shrink-0 mt-0.5" />
                      )}
                      <h3 className="text-xs sm:text-[13px] font-semibold text-[#0C192C]">
                        {rec.title}
                      </h3>
                    </div>
                    {rec.metricTag && (
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${badgeColor}`}
                      >
                        {rec.metricTag}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#475467] leading-relaxed pl-6">
                    {rec.description}
                  </p>
                  <div className="pl-6">
                    <button
                      type="button"
                      onClick={() => onNavigate(rec.route)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C7A59] hover:underline"
                    >
                      {rec.actionLabel}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Áreas pendientes para completar tu perfil financiero */}
      {sources.missingProfileAreas.length > 0 && (
        <section className="ft-card p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#0C192C]">
              Completa tu perfil para mayor precisión
            </h2>
            <p className="text-xs text-[#667085]">
              Cada módulo que completes enriquece este centro de control manteniendo tus datos aislados en tu cuenta.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {sources.missingProfileAreas.map((area) => (
              <div
                key={area.id}
                className="rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[#0C192C]">
                    {area.title}
                  </h3>
                  <p className="text-xs text-[#667085] leading-relaxed">
                    {area.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(area.route)}
                  className="ft-btn-secondary px-3 py-2 text-xs w-full justify-between"
                >
                  <span>{area.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#0C7A59]" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Transparencia y limitaciones */}
      <section className="ft-card-subtle p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-sm sm:text-base font-semibold text-[#0C192C]">
          Transparencia metodológica y privacidad de datos
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#475467] leading-relaxed">
          <p>
            <strong className="text-[#0C192C]">
              Separación entre datos reales y estimaciones:
            </strong>{' '}
            los importes de patrimonio, ingresos, deudas y ahorros proceden exclusivamente de los formularios y fotos mensuales que hayas guardado. Los impuestos (ITP/IVA/AJD), aranceles, tipos de interés y fechas futuras son estimaciones editables sin carácter contractual ni asesoramiento financiero regulado.
          </p>
          <p>
            <strong className="text-[#0C192C]">
              Aislamiento por usuario:
            </strong>{' '}
            cuando inicias sesión con correo verificado, cada módulo lee únicamente los documentos de tu identificador de usuario en Firestore y respeta el nivel de tu plan contratado.
          </p>
        </div>
      </section>

      <PremiumUpgradeCallout onNavigate={onNavigate} />
    </div>
  );
};
