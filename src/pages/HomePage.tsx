import React, { useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowRight,
  Calculator,
  Check,
  ChevronDown,
  FileText,
  FolderCheck,
  Home,
  Lock,
  PiggyBank,
  ReceiptText,
  Scale,
  ShieldCheck,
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
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { SavedScenarioRecord, PropertyScenarioInput } from '../utils/scenarios';
import { HOME_FAQ_ITEMS, getPathForRoute } from '../utils/seo';
import { useAuth } from '../contexts/AuthContext';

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
  user: User | null;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  state,
  scenarios,
  onNavigate,
  onUpdateMortgage,
  onDownloadPdf,
}) => {
  const { entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const hasPersonalData = Boolean(
    state.hasUserEditedData || state.onboardingCompleted || scenarios.length > 0
  );

  const mortgageResult = useMemo(
    () => calculateMortgageAffordability(state.mortgage),
    [state.mortgage]
  );
  const purchaseCostsResult = useMemo(
    () => calculatePurchaseCosts(state.purchaseCosts),
    [state.purchaseCosts]
  );
  const savingsResult = useMemo(
    () => calculateSavingsSimulation(state.savings),
    [state.savings]
  );

  // Interactive quick-preview simulator wired to real validated mortgage math
  const [previewPrice, setPreviewPrice] = useState<number>(() =>
    hasPersonalData && state.mortgage.propertyPrice > 0
      ? Math.min(
          650000,
          Math.max(80000, Math.round(state.mortgage.propertyPrice / 5000) * 5000)
        )
      : 240000
  );
  const [previewSavings, setPreviewSavings] = useState<number>(() =>
    hasPersonalData && state.mortgage.availableSavings >= 0
      ? Math.min(
          200000,
          Math.max(0, Math.round(state.mortgage.availableSavings / 2500) * 2500)
        )
      : 70000
  );
  const [previewIncome, setPreviewIncome] = useState<number>(() =>
    hasPersonalData && state.mortgage.monthlyNetIncome > 0
      ? Math.min(
          8000,
          Math.max(1200, Math.round(state.mortgage.monthlyNetIncome / 100) * 100)
        )
      : 3200
  );

  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const previewResult = useMemo(
    () =>
      calculateMortgageAffordability({
        monthlyNetIncome: previewIncome,
        existingMonthlyDebt: 0,
        availableSavings: previewSavings,
        propertyPrice: previewPrice,
        annualInterestRate: 3.2,
        durationYears: 30,
        financingPercentage: 80,
        maxDtiRatio: 35,
        estimatedExpenseRate: 10,
      }),
    [previewIncome, previewSavings, previewPrice]
  );

  const isPreviewSustainable =
    previewResult.isWithinIncomeLimit && previewResult.isWithinSavingsLimit;

  const handleApplyPreviewToCalculator = () => {
    onUpdateMortgage({
      propertyPrice: previewPrice,
      availableSavings: previewSavings,
      monthlyNetIncome: previewIncome,
    });
    onNavigate('hipoteca');
  };

  const coreTools: Array<{
    number: string;
    route: AppRoute;
    title: string;
    description: string;
    detail: string;
    cta: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      number: '01',
      route: 'hipoteca',
      title: 'Calculadora de hipoteca y capacidad de compra',
      description:
        'Calcula tu cuota mensual con sistema francés, ratio de endeudamiento (DTI), sensibilidad a subidas de tipos (+1 % y +2 %) y cuadro de amortización anual.',
      detail: 'Incluye precio máximo prudente según tus ingresos y ahorro.',
      cta: 'Calcular mi hipoteca',
      icon: Home,
    },
    {
      number: '02',
      route: 'gastos',
      title: 'Gastos de compra de vivienda (ITP, IVA y AJD)',
      description:
        'Desglosa impuestos estatales y autonómicos en segunda mano u obra nueva, junto con notaría, registro, gestoría y tasación con tipos 100 % editables.',
      detail: 'Aclara qué gastos paga el comprador y cuáles el banco (Ley 5/2019).',
      cta: 'Calcular impuestos y gastos',
      icon: ReceiptText,
    },
    {
      number: '03',
      route: 'ahorro',
      title: 'Simulador de ahorro para la entrada',
      description:
        'Proyecta mes a mes cuándo reunirás el dinero necesario para la entrada y los gastos según tu ahorro inicial, aportación mensual y rentabilidad estimada.',
      detail: 'Incluye hitos intermedios y comparativa frente a tu fecha objetivo.',
      cta: 'Planificar mi ahorro',
      icon: PiggyBank,
    },
    {
      number: '04',
      route: 'resumen',
      title: 'Resumen financiero e informe PDF',
      description:
        'Unifica tu cuota estimada, la liquidez necesaria al contado, el colchón tras comprar y el horizonte temporal en un resumen claro listo para descargar.',
      detail: 'Ideal para revisar tu situación o preparar una visita al banco.',
      cta: 'Ver resumen financiero',
      icon: FileText,
    },
  ];

  const handleScrollToTools = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const el = document.getElementById('herramientas-finantool');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-11 space-y-12 sm:space-y-16">
      {/* 1. HERO + INTERACTIVE LIVE PREVIEW */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-7 py-1">
          <div className="space-y-4">
            <p className="ft-kicker">
              Planificación financiera e hipotecaria · Mercado español (EUR)
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-[-0.03em] text-[#0C192C] leading-[1.1] text-balance">
              Calcula con precisión cuánto dinero necesitas para comprar tu casa en España
            </h1>
            <p className="text-sm sm:text-base text-[#475467] leading-relaxed max-w-2xl">
              Simula tu cuota hipotecaria, desglosa impuestos y gastos de compraventa (ITP o IVA + AJD)
              y planifica tu ahorro mensual con cifras reales en euros. Sin registro obligatorio,
              sin vinculación bancaria y con todos los supuestos editables.
            </p>
          </div>

          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('hipoteca')}
                className="ft-btn-primary px-5 py-3 text-sm min-h-[44px]"
              >
                <Calculator className="h-4 w-4 text-[#6FE3B9] shrink-0" />
                Calcular mi hipoteca ahora
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
              <a
                href="#herramientas-finantool"
                onClick={handleScrollToTools}
                className="ft-btn-secondary px-5 py-3 text-sm min-h-[44px]"
              >
                Ver herramientas gratuitas
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-4 border-t border-[#E4E7EC]">
              <div className="flex items-center gap-2 text-xs text-[#475467]">
                <Check className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
                <span>Sistema francés real y ratio DTI del 35 %</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#475467]">
                <Check className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
                <span>ITP, IVA y AJD configurables por comunidad</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#475467]">
                <Check className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
                <span>Uso gratuito inmediato sin introducir tarjeta</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#475467]">
                <Check className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
                <span>Tus datos no se venden a bancos ni terceros</span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Interactive Product Preview Card */}
        <div className="lg:col-span-5 ft-card p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#EAECF0]">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#ECF7F3] text-[#0C7A59] shrink-0">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <span className="font-display text-sm font-semibold text-[#0C192C] tracking-[-0.01em]">
                Simulación rápida de viabilidad
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#667085] whitespace-nowrap">
              30 años · 3,2 % TIN
            </span>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <label htmlFor="hero-preview-price" className="font-medium text-[#475467]">
                  Precio de la vivienda
                </label>
                <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                  {formatEUR(previewPrice)}
                </span>
              </div>
              <input
                id="hero-preview-price"
                type="range"
                min={80000}
                max={650000}
                step={5000}
                value={previewPrice}
                onChange={(e) => setPreviewPrice(Number(e.target.value))}
                className="fintech-slider w-full"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <label htmlFor="hero-preview-savings" className="font-medium text-[#475467]">
                  Ahorro disponible
                </label>
                <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                  {formatEUR(previewSavings)}
                </span>
              </div>
              <input
                id="hero-preview-savings"
                type="range"
                min={0}
                max={200000}
                step={2500}
                value={previewSavings}
                onChange={(e) => setPreviewSavings(Number(e.target.value))}
                className="fintech-slider w-full"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <label htmlFor="hero-preview-income" className="font-medium text-[#475467]">
                  Ingresos netos del hogar / mes
                </label>
                <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                  {formatEUR(previewIncome)}
                </span>
              </div>
              <input
                id="hero-preview-income"
                type="range"
                min={1200}
                max={8000}
                step={100}
                value={previewIncome}
                onChange={(e) => setPreviewIncome(Number(e.target.value))}
                className="fintech-slider w-full"
              />
            </div>
          </div>

          <div className="ft-card-subtle p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] font-medium text-[#667085]">Cuota mensual (80 %)</p>
                <p className="font-mono text-lg sm:text-xl font-semibold text-[#0C192C] tabular-nums mt-0.5">
                  {formatEUR(previewResult.monthlyPayment)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#667085]">Esfuerzo (DTI)</p>
                <p
                  className={`font-mono text-lg sm:text-xl font-semibold tabular-nums mt-0.5 ${
                    previewResult.isWithinIncomeLimit
                      ? 'text-[#0C7A59]'
                      : 'text-[#B54708]'
                  }`}
                >
                  {previewResult.actualDtiRatio !== null
                    ? formatPercentES(previewResult.actualDtiRatio, 1)
                    : '—'}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#E4E7EC] flex items-baseline justify-between gap-2 text-xs">
              <span className="text-[#475467]">Liquidez necesaria (20 % + 10 % gastos)</span>
              <span className="font-mono font-semibold text-[#0C192C] tabular-nums whitespace-nowrap">
                {formatEUR(previewResult.totalCashNeeded)}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="text-[#475467]">
                {previewResult.remainingSavings < 0 ? 'Ahorro pendiente' : 'Colchón restante'}
              </span>
              <span
                className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                  previewResult.remainingSavings < 0 ? 'text-[#B54708]' : 'text-[#0C7A59]'
                }`}
              >
                {formatEUR(Math.abs(previewResult.remainingSavings))}
              </span>
            </div>

            <p
              className={`text-xs font-medium pt-1.5 border-t border-[#EAECF0] ${
                isPreviewSustainable ? 'text-[#0C7A59]' : 'text-[#B54708]'
              }`}
            >
              {isPreviewSustainable
                ? 'Operación dentro de los umbrales prudentes de cuota y liquidez.'
                : !previewResult.isWithinSavingsLimit
                  ? 'Conviene reforzar el ahorro inicial o ajustar el precio objetivo.'
                  : 'La cuota supera el umbral prudente del 35 % de ingresos netos.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleApplyPreviewToCalculator}
            className="ft-btn-accent w-full px-4 py-2.5 text-sm min-h-[44px]"
          >
            Llevar estos datos a la calculadora
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </section>

      {/* 2. RETURNING USER LIVE WORKSPACE STRIP */}
      {hasPersonalData && (
        <section
          aria-label="Resumen de tu simulación guardada"
          className="ft-card p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="ft-kicker">
                Tu simulación activa en este navegador
              </p>
              <h2 className="font-display text-lg font-bold tracking-[-0.015em] text-[#0C192C] mt-1">
                Resumen rápido de tus cifras guardadas
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('resumen')}
                className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[40px]"
              >
                Abrir resumen completo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onDownloadPdf}
                className="ft-btn-primary px-3.5 py-2 text-xs min-h-[40px]"
              >
                <FileText className="h-3.5 w-3.5" />
                Descargar PDF
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="ft-card-subtle p-4">
              <p className="text-[11px] font-medium text-[#667085]">Cuota hipotecaria</p>
              <p className="font-mono text-xl font-semibold text-[#0C192C] tabular-nums mt-1">
                {formatEUR(mortgageResult.monthlyPayment)}
              </p>
              <p className="text-xs text-[#667085] mt-1">
                Esfuerzo DTI:{' '}
                {mortgageResult.actualDtiRatio !== null
                  ? formatPercentES(mortgageResult.actualDtiRatio, 1)
                  : '—'}
              </p>
            </div>

            <div className="ft-card-subtle p-4">
              <p className="text-[11px] font-medium text-[#667085]">Liquidez necesaria</p>
              <p className="font-mono text-xl font-semibold text-[#0C192C] tabular-nums mt-1">
                {formatEUR(
                  mortgageResult.requiredDownPayment +
                    purchaseCostsResult.totalPurchaseCosts
                )}
              </p>
              <p className="text-xs text-[#667085] mt-1">
                Entrada + impuestos ({state.purchaseCosts.community})
              </p>
            </div>

            <div className="ft-card-subtle p-4">
              <p className="text-[11px] font-medium text-[#667085]">Ahorro actual</p>
              <p className="font-mono text-xl font-semibold text-[#0C192C] tabular-nums mt-1">
                {formatEUR(state.savings.currentSavings)}
              </p>
              <p className="text-xs text-[#667085] mt-1">
                Aportación mensual: {formatEUR(state.savings.monthlySavings)}
              </p>
            </div>

            <div className="ft-card-subtle p-4">
              <p className="text-[11px] font-medium text-[#667085]">Horizonte objetivo</p>
              <p className="font-mono text-xl font-semibold text-[#0C7A59] tabular-nums mt-1">
                {savingsResult.targetAlreadyReached
                  ? 'Alcanzado'
                  : savingsResult.monthsToTarget !== null
                    ? formatMonthsDuration(savingsResult.monthsToTarget)
                    : 'Revisar plan'}
              </p>
              <p className="text-xs text-[#667085] mt-1">
                Objetivo: {formatEUR(state.savings.targetAmount)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 3. CORE FREE TOOLS */}
      <section id="herramientas-finantool" className="space-y-6 scroll-mt-20">
        <div className="max-w-2xl space-y-2">
          <p className="ft-kicker">
            Herramientas gratuitas conectadas
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0C192C]">
            Todo el cálculo financiero de tu vivienda en un único entorno
          </h2>
          <p className="text-sm text-[#475467] leading-relaxed">
            Cada módulo comparte tus cifras principales para que no tengas que repetir datos ni
            cruzar hojas de cálculo dispersas.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {coreTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <article
                key={tool.route}
                className="ft-card p-6 flex flex-col justify-between gap-5 hover:border-[#D0D5DD] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0C7A59]">
                      {tool.number}
                    </span>
                    <span className="h-9 w-9 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] text-[#0C192C] flex items-center justify-center">
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-semibold tracking-[-0.015em] text-[#0C192C]">
                    {tool.title}
                  </h3>
                  <p className="text-sm text-[#475467] leading-relaxed">
                    {tool.description}
                  </p>
                  <p className="text-xs text-[#667085]">{tool.detail}</p>
                </div>

                <div className="pt-2 border-t border-[#EAECF0]">
                  <a
                    href={getPathForRoute(tool.route)}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(tool.route);
                    }}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#0C192C] hover:text-[#0C7A59] transition-colors py-1"
                  >
                    {tool.cta}
                    <ArrowRight className="h-4 w-4" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. HOW IT WORKS */}
      <section className="ft-card p-6 sm:p-8 space-y-6">
        <div className="max-w-2xl space-y-1.5">
          <p className="ft-kicker">Cómo funciona</p>
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#0C192C]">
            Tres pasos claros antes de visitar un banco o firmar unas arras
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 pt-2">
          <div className="space-y-2 border-t border-[#E4E7EC] pt-4">
            <span className="font-mono text-xs font-semibold text-[#0C7A59]">01.</span>
            <h3 className="font-display text-base font-semibold text-[#0C192C]">
              Mide tu capacidad real de compra
            </h3>
            <p className="text-sm text-[#475467] leading-relaxed">
              Introduce tus ingresos netos, deudas vigentes y ahorro disponible para conocer tu
              cuota sostenible (≤ 35 % DTI) y tu precio máximo prudente.
            </p>
          </div>

          <div className="space-y-2 border-t border-[#E4E7EC] pt-4">
            <span className="font-mono text-xs font-semibold text-[#0C7A59]">02.</span>
            <h3 className="font-display text-base font-semibold text-[#0C192C]">
              Ajusta impuestos y gastos reales
            </h3>
            <p className="text-sm text-[#475467] leading-relaxed">
              Selecciona segunda mano u obra nueva, aplica el tipo de ITP o IVA + AJD de tu
              comunidad y verifica la liquidez exacta que necesitas el día de escritura.
            </p>
          </div>

          <div className="space-y-2 border-t border-[#E4E7EC] pt-4">
            <span className="font-mono text-xs font-semibold text-[#0C7A59]">03.</span>
            <h3 className="font-display text-base font-semibold text-[#0C192C]">
              Planifica, compara y negocia con números
            </h3>
            <p className="text-sm text-[#475467] leading-relaxed">
              Calcula cuánto tiempo necesitas para reunir la entrada, descarga tu informe en PDF
              o desbloquea las suites avanzadas para comparar viviendas y ofertas bancarias.
            </p>
          </div>
        </div>
      </section>

      {/* 5. FREE VS PREMIUM & HOMEBUYER KIT */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="ft-kicker">
              Gratis para siempre · Herramientas avanzadas opcionales
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0C192C]">
              Escala cuando lo necesites con Premium o Homebuyer Kit
            </h2>
            <p className="text-sm text-[#475467] leading-relaxed">
              Dos productos independientes diseñados para distintos momentos: gestión financiera
              continua o proceso completo de compra de vivienda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('precios')}
            className="ft-btn-secondary px-4 py-2.5 text-sm self-start sm:self-auto min-h-[44px]"
          >
            Comparar planes en detalle
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {/* Free */}
          <article className="ft-card p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#667085]">Acceso inmediato</p>
                <h3 className="font-display text-xl font-bold text-[#0C192C] mt-1">Gratis</h3>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold text-[#0C192C] tabular-nums">0 €</span>
                  <span className="text-xs text-[#667085]">sin cuenta ni tarjeta</span>
                </div>
              </div>
              <p className="text-xs text-[#475467] leading-relaxed">
                Para simular tu hipoteca, impuestos, gastos de compraventa y plan de ahorro sin
                compromiso.
              </p>
              <ul className="space-y-2.5 text-xs text-[#344054] pt-3 border-t border-[#EAECF0]">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Calculadora hipotecaria, ratio DTI y cuadro de amortización</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Desglose de ITP / IVA + AJD y gastos de escritura</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Simulador de ahorro y resumen financiero en PDF</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('hipoteca')}
              className="ft-btn-secondary w-full px-4 py-2.5 text-sm min-h-[44px]"
            >
              Empezar gratis ahora
            </button>
          </article>

          {/* Premium */}
          <article className="rounded-xl border border-[#0C192C] bg-white p-6 flex flex-col justify-between gap-6 shadow-[var(--ft-shadow-card)]">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="ft-kicker">Suscripción flexible</p>
                  <h3 className="font-display text-xl font-bold text-[#0C192C] mt-1">
                    FinanTool Premium
                  </h3>
                </div>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59] shrink-0">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold text-[#0C192C] tabular-nums">7,99 €</span>
                <span className="text-xs text-[#667085]">/ mes · cancela cuando quieras</span>
              </div>
              <p className="text-xs text-[#475467] leading-relaxed">
                Control financiero continuo, proyecciones a largo plazo y comparación de varias
                viviendas en paralelo.
              </p>
              <ul className="space-y-2.5 text-xs text-[#344054] pt-3 border-t border-[#EAECF0]">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Suite de Finanzas Personales: presupuesto, patrimonio neto y fondo de emergencia</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Simulador patrimonial a 20 años, objetivo FIRE y Asistente Financiero con IA</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Comparador de hasta 5 viviendas con sincronización en la nube y CSV</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(isPremium ? 'finanzas' : 'precios')}
              className="ft-btn-primary w-full px-4 py-2.5 text-sm min-h-[44px]"
            >
              {isPremium ? 'Abrir Finanzas Premium' : 'Ver FinanTool Premium'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </article>

          {/* Homebuyer Kit */}
          <article className="ft-card p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="ft-kicker">Pago único · Sin cuotas</p>
                  <h3 className="font-display text-xl font-bold text-[#0C192C] mt-1">
                    Homebuyer Kit
                  </h3>
                </div>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59] shrink-0">
                  <FolderCheck className="h-4 w-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold text-[#0C192C] tabular-nums">29 €</span>
                <span className="text-xs text-[#667085]">pago único · acceso permanente</span>
              </div>
              <p className="text-xs text-[#475467] leading-relaxed">
                La suite operativa para decidir con seguridad antes de reservar, negociar tu
                hipoteca o firmar escritura.
              </p>
              <ul className="space-y-2.5 text-xs text-[#344054] pt-3 border-t border-[#EAECF0]">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Analizador integral de viabilidad inmobiliaria y comparador de bancos</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Simulador de estrés de tipos, amortización anticipada y checklist de 9 etapas</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>Analizador documental (arras, FEIN, nota simple) e Informe PDF de 10 secciones</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('kit')}
              className="ft-btn-accent w-full px-4 py-2.5 text-sm min-h-[44px]"
            >
              {hasKit ? 'Abrir mi Homebuyer Kit' : 'Descubrir Homebuyer Kit'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </article>
        </div>

        <p className="text-xs text-[#667085]">
          Los pagos se procesan mediante Stripe Checkout en entorno cifrado. Premium y Homebuyer Kit
          son independientes: puedes adquirir el Kit sin estar suscrito a Premium, o suscribirte a
          Premium sin comprar el Kit.
        </p>
      </section>

      {/* 6. TRANSPARENCY & TRUST */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="ft-card p-5 space-y-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59]">
            <Scale className="h-4 w-4" />
          </span>
          <h3 className="font-display text-sm font-semibold text-[#0C192C]">
            Independencia sin comisiones bancarias
          </h3>
          <p className="text-xs text-[#475467] leading-relaxed">
            FinanTool no es una entidad de crédito ni un bróker hipotecario. Nuestro ingreso viene
            de las suscripciones y herramientas de software, nunca de colocar préstamos ni vender
            tus datos.
          </p>
        </div>

        <div className="ft-card p-5 space-y-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <h3 className="font-display text-sm font-semibold text-[#0C192C]">
            Fórmulas auditables y supuestos editables
          </h3>
          <p className="text-xs text-[#475467] leading-relaxed">
            Usamos el sistema de amortización francés estándar en España y te permitimos ajustar
            cada impuesto o gasto para reflejar bonificaciones autonómicas o presupuestos reales.
          </p>
        </div>

        <div className="ft-card p-5 space-y-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59]">
            <Lock className="h-4 w-4" />
          </span>
          <h3 className="font-display text-sm font-semibold text-[#0C192C]">
            Privacidad y pagos verificados con Stripe
          </h3>
          <p className="text-xs text-[#475467] leading-relaxed">
            Las calculadoras gratuitas funcionan en local en tu navegador. Si creas cuenta, tu
            información se almacena aislada por usuario y los pagos los gestiona Stripe sin que
            FinanTool acceda a tu tarjeta.
          </p>
        </div>
      </section>

      {/* 7. FAQ ACCORDION (SYNCED WITH FAQPage JSON-LD) */}
      <section aria-labelledby="faq-heading" className="ft-card p-6 sm:p-8 space-y-6">
        <div className="max-w-2xl space-y-1.5">
          <p className="ft-kicker">Preguntas frecuentes</p>
          <h2 id="faq-heading" className="font-display text-2xl font-bold tracking-[-0.02em] text-[#0C192C]">
            Dudas habituales sobre hipotecas, gastos en España y FinanTool
          </h2>
        </div>

        <div className="divide-y divide-[#EAECF0] border-t border-b border-[#EAECF0]">
          {HOME_FAQ_ITEMS.map((item, index) => {
            const isOpen = openFaqIndex === index;
            const panelId = `home-faq-panel-${index}`;
            return (
              <div key={item.question}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#0C192C] hover:text-[#0C7A59] transition-colors min-h-[48px]"
                  >
                    <span>{item.question}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#667085] shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#0C7A59]' : ''
                      }`}
                    />
                  </button>
                </h3>
                {isOpen && (
                  <div
                    id={panelId}
                    className="pb-4 pr-6 text-sm text-[#475467] leading-relaxed"
                  >
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
