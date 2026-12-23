import React, { useMemo } from 'react';
import {
  ArrowRight,
  Check,
  Compass,
  Home,
  PiggyBank,
  RefreshCw,
  Target,
  Wallet,
} from 'lucide-react';
import { AppRoute, formatEUR } from '../utils/finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { useAuth } from '../contexts/AuthContext';
import { usePurchasePlansStore } from '../hooks/usePurchasePlansStore';
import { usePersonalFinanceStore } from '../hooks/usePersonalFinanceStore';
import { useHomebuyerWorkspace } from '../hooks/useHomebuyerWorkspace';
import { buildFinancialControlCenter } from '../utils/controlCenterEngine';
import { ControlCenterSavingsChart } from '../components/charts/ControlCenterCharts';
import { StatusBanner } from '../components/ui/FinanToolUI';
import {
  EditorialPhotoFrame,
  RadialProgressRing,
} from '../components/ui/VisualGraphics';

interface SummaryDashboardPageProps {
  state: FinanToolPersistedState;
  scenariosCount?: number;
  onNavigate: (route: AppRoute) => void;
  onSyncAllFromCostsAndMortgage: () => void;
  onDownloadPdf: () => void;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const SummaryDashboardPage: React.FC<SummaryDashboardPageProps> = ({
  state,
  scenariosCount = 0,
  onNavigate,
  onSyncAllFromCostsAndMortgage,
}) => {
  const [syncedNotice, setSyncedNotice] = React.useState(false);

  const { user, authReady, emailVerified, entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const { activePlan, activeSnapshots } = usePurchasePlansStore(
    user,
    authReady,
    isPremium
  );
  const { workspace: personalFinance } = usePersonalFinanceStore();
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

  const {
    sources,
    calculatorSync,
    accumulatedSavings,
    homeSavingsGoal,
    mortgageCapacity,
    estimatedMonthlyPayment,
    savingsEvolution,
  } = controlCenter;

  const handleSync = () => {
    onSyncAllFromCostsAndMortgage();
    setSyncedNotice(true);
    setTimeout(() => setSyncedNotice(false), 3000);
  };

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

  const missingForGoal = useMemo(() => {
    if (
      !homeSavingsGoal.available ||
      homeSavingsGoal.targetAmountEur === null ||
      !accumulatedSavings.available ||
      accumulatedSavings.totalSavingsEur === null
    ) {
      return null;
    }
    return Math.max(0, homeSavingsGoal.targetAmountEur - accumulatedSavings.totalSavingsEur);
  }, [homeSavingsGoal, accumulatedSavings]);

  const savingsCoveragePct = useMemo(() => {
    if (
      !homeSavingsGoal.available ||
      !homeSavingsGoal.targetAmountEur ||
      homeSavingsGoal.targetAmountEur <= 0 ||
      !accumulatedSavings.available ||
      accumulatedSavings.totalSavingsEur === null
    ) {
      return null;
    }
    return Math.min(
      100,
      Math.max(0, Math.round((accumulatedSavings.totalSavingsEur / homeSavingsGoal.targetAmountEur) * 100))
    );
  }, [homeSavingsGoal, accumulatedSavings]);

  const nextStep = useMemo((): {
    title: string;
    detail: string;
    buttonLabel: string;
    route: AppRoute;
  } => {
    if (!mortgageCapacity.available || !accumulatedSavings.available) {
      return {
        title: 'Completa tus ingresos y ahorros',
        detail: 'Con cinco datos básicos calcularemos tu precio máximo y tu plan.',
        buttonLabel: 'Ir a la calculadora',
        route: 'hipoteca',
      };
    }

    if (missingForGoal !== null && missingForGoal > 0) {
      return {
        title: `Te faltan ${formatEUR(missingForGoal)} para alcanzar tu objetivo`,
        detail: 'Ajusta cuánto ahorras cada mes para ver tu fecha estimada de compra.',
        buttonLabel: 'Ajustar mi ahorro',
        route: 'ahorro',
      };
    }

    if (
      estimatedMonthlyPayment.dtiPercent !== null &&
      estimatedMonthlyPayment.dtiPercent > 35
    ) {
      return {
        title: 'Tu cuota pesa demasiado sobre tus ingresos',
        detail: 'Puedes reducirla ampliando el plazo o ajustando el precio de búsqueda.',
        buttonLabel: 'Ajustar hipoteca',
        route: 'hipoteca',
      };
    }

    return {
      title: 'Ya estás listo para comparar viviendas',
      detail: 'Contrasta opciones reales lado a lado para elegir con tranquilidad.',
      buttonLabel: 'Comparar viviendas',
      route: 'comparador',
    };
  }, [mortgageCapacity, accumulatedSavings, missingForGoal, estimatedMonthlyPayment]);

  // Estado vacío editorial con fotografía real (sin saldos inventados)
  if (!sources.hasAnyUserData) {
    return (
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center rounded-3xl bg-white border border-[#E6ECE9] p-6 sm:p-10 shadow-[0_20px_50px_-30px_rgba(11,27,43,0.16)]">
          <div className="lg:col-span-6 space-y-5">
            <span className="h-11 w-11 rounded-xl ft-icon-tile-mint flex items-center justify-center">
              <Home className="h-5 w-5" />
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#0F172A] text-balance leading-[1.08]">
              {greetingName ? `Hola, ${greetingName}` : 'Empieza tu plan de compra'}
            </h1>
            <p className="text-base text-[#52606D] leading-relaxed max-w-md">
              Aún no tienes datos guardados. Introduce tus ingresos, ahorro y precio objetivo para ver qué vivienda puedes permitirte.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('hipoteca')}
                className="ft-btn-accent px-6 py-3.5 text-sm font-semibold rounded-xl"
              >
                Calcular mi capacidad
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('plan')}
                className="text-sm font-medium text-[#52606D] hover:text-[#0F172A] transition-colors"
              >
                Configurar Mi plan
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <EditorialPhotoFrame
              src="/images/hero-architecture.jpg"
              alt="Salón luminoso de vivienda contemporánea en España"
              aspectClass="aspect-[4/3]"
            />
          </div>
        </div>
      </div>
    );
  }

  const dtiPercent = estimatedMonthlyPayment.dtiPercent ?? 0;

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      {/* Cabecera breve */}
      <header className="space-y-1">
        <p className="text-xs font-medium text-[#64748B]">
          {greetingName ? `Hola, ${greetingName}` : 'Tu resumen'}
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-[#0F172A]">
          Así está tu compra hoy
        </h1>
      </header>

      {calculatorSync.hasCalculatorMismatch && (
        <StatusBanner
          tone="warning"
          title="Hay valores distintos entre tus calculadoras"
          action={
            <button
              type="button"
              onClick={handleSync}
              className="ft-btn-primary px-3.5 py-2 text-xs min-h-[36px]"
            >
              {syncedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Sincronizado
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sincronizar
                </>
              )}
            </button>
          }
        >
          {calculatorSync.mismatchSummary}
        </StatusBanner>
      )}

      {/* Métrica protagonista: tarjeta ejecutiva azul marino + anillo de ahorro */}
      <section
        aria-label="Capacidad de compra"
        className="ft-navy-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6"
      >
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#34D399]">
            Vivienda estimada que puedes permitirte
          </p>
          <div className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.035em] text-white tabular-nums leading-none">
            {mortgageCapacity.available &&
            mortgageCapacity.recommendedMaxPropertyPriceEur !== null
              ? formatEUR(mortgageCapacity.recommendedMaxPropertyPriceEur)
              : 'Pendiente'}
          </div>
          <p className="text-sm text-white/75 pt-1 max-w-xl leading-relaxed">
            {mortgageCapacity.available
              ? mortgageCapacity.limitingFactor === 'savings'
                ? 'Hoy tu límite lo marca el ahorro disponible para la entrada y gastos.'
                : mortgageCapacity.limitingFactor === 'income'
                  ? 'Hoy tu límite lo marca la cuota mensual recomendada según tus ingresos.'
                  : 'Tus ingresos y ahorro están equilibrados para este presupuesto.'
              : 'Completa tus ingresos y ahorros en la calculadora para estimar tu límite.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="pt-1 text-xs font-semibold text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap inline-flex items-center gap-1 transition-colors"
          >
            Revisar cálculo
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {savingsCoveragePct !== null && (
          <div className="flex sm:flex-col items-center gap-3 shrink-0">
            <RadialProgressRing
              percent={savingsCoveragePct}
              size={112}
              strokeWidth={9}
              label="Cobertura de ahorro objetivo"
              valueText={`${savingsCoveragePct}%`}
              sublabel="ahorro"
              variant="navy"
              accentColor={savingsCoveragePct >= 100 ? '#34D399' : '#38BDF8'}
            />
          </div>
        )}
      </section>

      {/* Solo 3 métricas secundarias visuales con iconos tintados y barras finas */}
      <section
        aria-label="Indicadores clave"
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      >
        <div className="ft-card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#64748B]">Ahorro disponible</p>
            <span className="h-8 w-8 rounded-lg ft-icon-tile-mint flex items-center justify-center shrink-0">
              <PiggyBank className="h-4 w-4" />
            </span>
          </div>
          <div className="font-display text-2xl font-bold text-[#0F172A] tabular-nums">
            {accumulatedSavings.available && accumulatedSavings.totalSavingsEur !== null
              ? formatEUR(accumulatedSavings.totalSavingsEur)
              : '—'}
          </div>
          {savingsCoveragePct !== null && (
            <div className="h-1.5 w-full rounded-full bg-[#EEF3F1] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0D9468] transition-all duration-300"
                style={{ width: `${savingsCoveragePct}%` }}
              />
            </div>
          )}
        </div>

        <div className="ft-card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#64748B]">Cuota mensual estimada</p>
            <span className="h-8 w-8 rounded-lg ft-icon-tile-sky flex items-center justify-center shrink-0">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className="font-display text-2xl font-bold text-[#0F172A] tabular-nums">
            {estimatedMonthlyPayment.available &&
            estimatedMonthlyPayment.monthlyPaymentEur !== null
              ? `${formatEUR(estimatedMonthlyPayment.monthlyPaymentEur, 0)}/mes`
              : '—'}
          </div>
          {estimatedMonthlyPayment.dtiPercent !== null && (
            <div className="h-1.5 w-full rounded-full bg-[#EEF3F1] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  dtiPercent <= 35 ? 'bg-[#0EA5E9]' : 'bg-[#F59E0B]'
                }`}
                style={{ width: `${Math.min(100, (dtiPercent / 50) * 100)}%` }}
              />
            </div>
          )}
        </div>

        <div className="ft-card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#64748B]">Falta para tu objetivo</p>
            <span className="h-8 w-8 rounded-lg ft-icon-tile-amber flex items-center justify-center shrink-0">
              <Target className="h-4 w-4" />
            </span>
          </div>
          <div
            className={`font-display text-2xl font-bold tabular-nums ${
              missingForGoal === 0 ? 'text-[#0D9468]' : 'text-[#0F172A]'
            }`}
          >
            {missingForGoal === null
              ? '—'
              : missingForGoal === 0
                ? 'Objetivo cubierto'
                : formatEUR(missingForGoal)}
          </div>
          {savingsCoveragePct !== null && (
            <p className="text-[11px] font-medium text-[#64748B] tabular-nums">
              {savingsCoveragePct} % del objetivo completado
            </p>
          )}
        </div>
      </section>

      {/* 1 gráfico sencillo: evolución del ahorro vs objetivo */}
      <section className="rounded-2xl bg-white border border-[#E6ECE9] p-6 space-y-4 shadow-[0_14px_34px_-24px_rgba(11,27,43,0.12)]">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Progreso hacia tu objetivo
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Evolución de tu ahorro frente al dinero necesario para comprar.
          </p>
        </div>

        <ControlCenterSavingsChart
          evolution={savingsEvolution}
          onActionClick={() => onNavigate('ahorro')}
          actionLabel="Configurar ahorro"
        />
      </section>

      {/* EXACTAMENTE 1 siguiente paso recomendado */}
      <section
        aria-label="Siguiente paso recomendado"
        className="rounded-2xl bg-gradient-to-r from-[#ECFBF5] via-[#F4FBF8] to-white border border-[#CBECE0] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3.5">
          <span className="h-10 w-10 rounded-xl ft-icon-tile-mint flex items-center justify-center shrink-0 mt-0.5">
            <Compass className="h-5 w-5" />
          </span>
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#0B7C57]">Siguiente paso</p>
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              {nextStep.title}
            </h2>
            <p className="text-sm text-[#52606D]">{nextStep.detail}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(nextStep.route)}
          className="ft-btn-accent px-5 py-3 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          {nextStep.buttonLabel}
          <ArrowRight className="h-4 w-4" />
        </button>
      </section>
    </div>
  );
};

