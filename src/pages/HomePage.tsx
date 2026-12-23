import React, { useState } from 'react';
import { type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Calculator,
  CheckCircle2,
  Compass,
  FileBarChart2,
  FileDown,
  FolderCheck,
  Home,
  PiggyBank,
  ReceiptText,
  Scale,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import {
  AppRoute,
  MortgageInputs,
  PurchaseCostsInputs,
  SavingsInputs,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import {
  PropertyScenarioInput,
  SavedScenarioRecord,
  calculatePropertyScenario,
} from '../utils/scenarios';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { useAuth } from '../contexts/AuthContext';
import { OnboardingGuide } from '../components/OnboardingGuide';

const DEFAULT_SEED_IDS = new Set([
  'default-piso-a',
  'default-piso-b',
  'default-piso-c',
]);

interface HomePageProps {
  state: FinanToolPersistedState;
  scenarios: SavedScenarioRecord[];
  onNavigate: (route: AppRoute) => void;
  onUpdateMortgage: (patch: Partial<MortgageInputs>) => void;
  onUpdatePurchaseCosts: (patch: Partial<PurchaseCostsInputs>) => void;
  onUpdateSavings: (patch: Partial<SavingsInputs>) => void;
  onSetOnboarding: (patch: {
    onboardingDismissed?: boolean;
    onboardingCompleted?: boolean;
  }) => void;
  onLoadScenario: (input: PropertyScenarioInput) => void;
  onDownloadPdf: () => void;
  user?: User | null;
  onOpenAuth?: (mode?: 'login' | 'register', contextMessage?: string) => void;
}

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export const HomePage: React.FC<HomePageProps> = ({
  state,
  scenarios,
  onNavigate,
  onUpdateMortgage,
  onUpdatePurchaseCosts,
  onUpdateSavings,
  onSetOnboarding,
  onLoadScenario,
  onDownloadPdf,
  user = null,
  onOpenAuth,
}) => {
  const { cloudProfile, entitlements } = useAuth();
  const [showOnboarding, setShowOnboarding] = useState(false);

  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const firstName = (
    cloudProfile?.displayName ||
    user?.displayName ||
    ''
  )
    .trim()
    .split(/\s+/)[0];

  const activePlanName =
    isPremium && hasKit
      ? 'Premium + Kit de Compra'
      : isPremium
        ? 'FinanTool Premium'
        : hasKit
          ? 'Kit de Compra'
          : 'Plan Gratis';

  const hasPersonalData = state.hasUserEditedData === true;
  const mortgage = hasPersonalData
    ? calculateMortgageAffordability(state.mortgage)
    : null;
  const costs = hasPersonalData
    ? calculatePurchaseCosts(state.purchaseCosts)
    : null;
  const savings = hasPersonalData
    ? calculateSavingsSimulation(state.savings)
    : null;

  // Exclude untouched default seed scenarios so only genuine user-saved calculations appear
  const userSavedScenarios = scenarios
    .filter(
      (s) => !(DEFAULT_SEED_IDS.has(s.id) && s.createdAt === s.updatedAt)
    )
    .slice(0, 5);

  const lastUpdatedLabel = formatShortDate(state.lastUpdatedAt ?? null);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {showOnboarding && (
        <OnboardingGuide
          state={state}
          onUpdateMortgage={onUpdateMortgage}
          onUpdatePurchaseCosts={onUpdatePurchaseCosts}
          onUpdateSavings={onUpdateSavings}
          onDismiss={() => {
            setShowOnboarding(false);
            onSetOnboarding({ onboardingDismissed: true });
          }}
          onComplete={() => {
            setShowOnboarding(false);
            onSetOnboarding({
              onboardingCompleted: true,
              onboardingDismissed: true,
            });
          }}
          onNavigate={onNavigate}
        />
      )}

      {/* Encabezado de bienvenida + indicador de plan activo */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-slate-200 pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Planificación financiera para compra de vivienda en España
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32]">
            {firstName ? `Hola, ${firstName}` : 'Panel financiero'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Calcula tu capacidad hipotecaria, estima los gastos reales de compraventa y
            planifica el ahorro necesario con supuestos transparentes en euros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 flex items-center gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Plan actual</div>
              <div className="text-xs font-semibold text-[#0B1B32] flex items-center gap-1.5">
                {isPremium && (
                  <BadgeCheck className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
                )}
                <span>{activePlanName}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              {isPremium ? 'Gestionar plan' : 'Ver Premium'}
            </button>
          </div>
        </div>
      </section>

      {/* Resumen de situación financiera (estrictamente solo datos introducidos por el usuario) */}
      <section aria-labelledby="financial-summary-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="financial-summary-heading"
              className="font-display text-base font-semibold text-[#0B1B32]"
            >
              Resumen de tu situación financiera
            </h2>
            {hasPersonalData && lastUpdatedLabel && (
              <p className="text-xs text-slate-500">
                Basado en tu simulación activa · Actualizado el {lastUpdatedLabel}
              </p>
            )}
          </div>
          {hasPersonalData && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5 text-[#0E7C5B]" />
                Exportar PDF
              </button>
              <button
                type="button"
                onClick={() => onNavigate('resumen')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap px-1"
              >
                Informe completo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {hasPersonalData && mortgage && costs && savings ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Cuota hipotecaria estimada
              </div>
              <div className="font-mono text-2xl font-semibold text-[#0B1B32] tabular-nums">
                {formatEUR(mortgage.monthlyPayment, 0)}
                <span className="text-xs font-sans font-normal text-slate-500">
                  {' '}
                  / mes
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                {mortgage.isWithinIncomeLimit ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
                    <span className="text-[#0E7C5B] font-medium">
                      DTI{' '}
                      {mortgage.actualDtiRatio !== null
                        ? formatPercentES(mortgage.actualDtiRatio, 1)
                        : '—'}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                    <span className="text-amber-700 font-medium">
                      Supera límite ({formatPercentES(state.mortgage.maxDtiRatio, 0)})
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Liquidez necesaria
              </div>
              <div className="font-mono text-2xl font-semibold text-[#0B1B32] tabular-nums">
                {formatEUR(mortgage.totalCashNeeded)}
              </div>
              <div className="text-xs text-slate-500">
                Entrada + {formatPercentES(state.mortgage.estimatedExpenseRate, 1)} gastos
                ({formatEUR(costs.totalPurchaseCosts)} est.)
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="text-xs font-medium text-slate-500">
                {mortgage.remainingSavings >= 0
                  ? 'Colchón tras la compra'
                  : 'Ahorro adicional necesario'}
              </div>
              <div
                className={`font-mono text-2xl font-semibold tabular-nums ${
                  mortgage.remainingSavings >= 0
                    ? 'text-[#0E7C5B]'
                    : 'text-amber-700'
                }`}
              >
                {mortgage.remainingSavings >= 0
                  ? formatEUR(mortgage.remainingSavings)
                  : `−${formatEUR(Math.abs(mortgage.remainingSavings))}`}
              </div>
              <div className="text-xs text-slate-500">
                Ahorro indicado: {formatEUR(state.mortgage.availableSavings)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Horizonte de ahorro
              </div>
              <div className="font-display text-2xl font-bold text-[#0B1B32] tracking-tight">
                {savings.targetAlreadyReached
                  ? 'Cubierto'
                  : savings.monthsToTarget !== null
                    ? formatMonthsDuration(savings.monthsToTarget)
                    : 'Revisar ritmo'}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {savings.estimatedCompletionLabel}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0B1B32]">
                <SlidersHorizontal className="h-4 w-4 text-[#0E7C5B]" />
                Aún no has configurado tus datos personales
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Cuando introduzcas tus ingresos, ahorros o precio de vivienda en cualquiera de
                las calculadoras, aquí verás tu cuota mensual, la liquidez necesaria y tu plazo
                real de ahorro en tiempo real.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('hipoteca')}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap"
              >
                Calcular hipoteca
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Asistente de 3 pasos
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Accesos rápidos a las calculadoras y herramientas principales */}
      <section aria-labelledby="quick-access-heading" className="space-y-4">
        <h2
          id="quick-access-heading"
          className="font-display text-base font-semibold text-[#0B1B32]"
        >
          Calculadoras y planificación
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="group text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#0B1B32]/40 transition-colors flex flex-col justify-between space-y-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40"
          >
            <div className="space-y-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[#0B1B32] group-hover:bg-[#0B1B32] group-hover:text-white transition-colors">
                <Home className="h-4 w-4" />
              </span>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
                  Hipoteca
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Cuota mensual, capacidad máxima por endeudamiento (DTI) y cuadro anual.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B]">
              Abrir calculadora
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('gastos')}
            className="group text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#0B1B32]/40 transition-colors flex flex-col justify-between space-y-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40"
          >
            <div className="space-y-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[#0B1B32] group-hover:bg-[#0B1B32] group-hover:text-white transition-colors">
                <ReceiptText className="h-4 w-4" />
              </span>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
                  Gastos de compra
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Impuestos (ITP o IVA + AJD), notaría, registro, tasación y gestoría editables.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B]">
              Estimar gastos
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('ahorro')}
            className="group text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#0B1B32]/40 transition-colors flex flex-col justify-between space-y-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40"
          >
            <div className="space-y-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[#0B1B32] group-hover:bg-[#0B1B32] group-hover:text-white transition-colors">
                <PiggyBank className="h-4 w-4" />
              </span>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
                  Simulador de ahorro
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Proyección mensual con interés compuesto y ahorro necesario por fecha objetivo.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B]">
              Simular ahorro
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('resumen')}
            className="group text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#0B1B32]/40 transition-colors flex flex-col justify-between space-y-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40"
          >
            <div className="space-y-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[#0B1B32] group-hover:bg-[#0B1B32] group-hover:text-white transition-colors">
                <FileBarChart2 className="h-4 w-4" />
              </span>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
                  Informes y resumen
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Visión consolidada de tu operación, sincronización y exportación a PDF.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B]">
              Ver informe
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Cálculos guardados y accesos avanzados */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-labelledby="saved-calculations-heading"
          className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2
                id="saved-calculations-heading"
                className="font-display text-sm font-semibold text-[#0B1B32]"
              >
                Últimos cálculos guardados
              </h2>
              <p className="text-xs text-slate-500">
                Escenarios guardados por ti en el comparador de viviendas
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('comparador')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap shrink-0"
            >
              Ir al comparador
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {userSavedScenarios.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-5">Vivienda</th>
                    <th className="py-2.5 px-4 text-right">Precio</th>
                    <th className="py-2.5 px-4 text-right">Cuota est.</th>
                    <th className="py-2.5 px-4 text-right">Efectivo</th>
                    <th className="py-2.5 px-5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {userSavedScenarios.map((item) => {
                    const metrics = calculatePropertyScenario(item.input);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-5 font-medium text-[#0B1B32]">
                          {item.input.name}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatEUR(item.input.propertyPrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#0B1B32] whitespace-nowrap">
                          {formatEUR(metrics.monthlyPayment, 0)}/m
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatEUR(metrics.totalInitialCashNeeded)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadScenario(item.input);
                              onNavigate('hipoteca');
                            }}
                            className="text-xs font-semibold text-[#0E7C5B] hover:underline"
                          >
                            Cargar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Calculator className="h-5 w-5 text-slate-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-medium text-[#0B1B32]">
                    No tienes escenarios guardados todavía
                  </div>
                  <p className="text-xs text-slate-500 max-w-md leading-relaxed">
                    Guarda distintas viviendas para comparar cuota mensual, intereses totales
                    y liquidez inicial lado a lado.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(isPremium ? 'comparador' : 'plan')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                {isPremium ? 'Añadir escenario' : 'Crear mi plan'}
              </button>
            </div>
          )}
        </section>

        {/* Columna lateral: Herramientas adicionales y acceso Premium */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#0B1B32]">
              Más herramientas
            </h2>
            <div className="divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('finanzas')}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:text-[#0E7C5B] transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#0B1B32]">
                  <Wallet className="h-4 w-4 text-[#0E7C5B] shrink-0" />
                  Suite Finanzas Premium (IA, gastos y 20 años)
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('plan')}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:text-[#0E7C5B] transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#0B1B32]">
                  <Compass className="h-4 w-4 text-slate-500 shrink-0" />
                  Mi plan de compra guiado
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('comparador')}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:text-[#0E7C5B] transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#0B1B32]">
                  <Scale className="h-4 w-4 text-slate-500 shrink-0" />
                  Comparador (hasta 5 viviendas)
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:text-[#0E7C5B] transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#0B1B32]">
                  <FolderCheck className="h-4 w-4 text-slate-500 shrink-0" />
                  Homebuyer Kit (9 etapas, estrés e IA documental)
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
            </div>
          </div>

          {/* Tarjeta sobria de suscripción / cuenta */}
          <div className="rounded-xl bg-[#0B1B32] text-white p-5 space-y-4">
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                {isPremium ? 'Suscripción activa' : 'FinanTool Premium'}
              </p>
              <h3 className="font-display text-base font-bold">
                {isPremium
                  ? 'Acceso completo a tu Suite Finanzas Premium'
                  : 'Finanzas personales, simulador a 20 años e IA'}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isPremium
                  ? 'Gestiona gastos, objetivos, simulaciones a 20 años, FIRE, Asistente IA y comparador de viviendas.'
                  : 'Desde 7,99 €/mes con Stripe. O adquiere el Homebuyer Kit completo en pago único de 29 €.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate(isPremium ? 'finanzas' : 'precios')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7C5B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap"
              >
                {isPremium ? 'Abrir Finanzas Premium' : 'Ver planes y precios'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              {!user && onOpenAuth && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  Crear cuenta
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
