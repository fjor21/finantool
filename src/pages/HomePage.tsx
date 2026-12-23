import React, { useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  Activity,
  ArrowRight,
  ChevronDown,
  FileText,
  FolderCheck,
  Home,
  PiggyBank,
  ReceiptText,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import {
  AppRoute,
  MortgageInputs,
  NUMERIC_LIMITS,
  PurchaseCostsInputs,
  SavingsInputs,
  calculateMortgageAffordability,
  formatCompactEUR,
  formatEUR,
} from '../utils/finance';
import { calculateReadinessScore } from '../utils/readinessScoreEngine';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { SavedScenarioRecord, PropertyScenarioInput } from '../utils/scenarios';
import { HOME_FAQ_ITEMS, getPathForRoute } from '../utils/seo';
import { parseSpanishNumericInput } from '../components/FormControls';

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

const SAMPLE_PROPERTIES = [
  {
    name: 'Opción A · Piso 2ª mano (Madrid)',
    price: 235000,
    taxLabel: 'ITP 6 % + gastos',
    cashNeeded: 67800,
    monthlyPayment: 804,
    dtiPercent: 25.1,
    total30yCost: 289440,
    verdict: 'Equilibrada',
    recommended: true,
  },
  {
    name: 'Opción B · Obra nueva (zona metro)',
    price: 285000,
    taxLabel: 'IVA 10 % + AJD',
    cashNeeded: 91200,
    monthlyPayment: 974,
    dtiPercent: 30.4,
    total30yCost: 350640,
    verdict: 'Exige liquidez extra',
    recommended: false,
  },
  {
    name: 'Opción C · Piso a reformar',
    price: 190000,
    taxLabel: 'ITP + 28.000 € reforma',
    cashNeeded: 80400,
    monthlyPayment: 650,
    dtiPercent: 20.3,
    total30yCost: 234000,
    verdict: 'Menor cuota, mayor obra',
    recommended: false,
  },
];

const HERO_PRESETS = [
  { label: '240 k€', price: 240000, savings: 74000, income: 3200 },
  { label: '650 k€', price: 650000, savings: 200000, income: 8000 },
  { label: '1,5 M€', price: 1500000, savings: 460000, income: 18000 },
  { label: '7 M€', price: 7000000, savings: 2200000, income: 75000 },
] as const;

const CAPABILITY_TILES: Array<{
  route: AppRoute;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    route: 'hipoteca',
    title: 'Hipoteca francesa',
    subtitle: 'Cuota y capacidad DTI',
    icon: Home,
  },
  {
    route: 'gastos',
    title: 'Impuestos CC.AA.',
    subtitle: 'ITP, IVA, AJD y notaría',
    icon: ReceiptText,
  },
  {
    route: 'ahorro',
    title: 'Plan de ahorro',
    subtitle: 'Fecha y cuota mensual',
    icon: PiggyBank,
  },
  {
    route: 'comparador',
    title: 'Comparador 5 pisos',
    subtitle: 'Entrada, cuota y CSV',
    icon: Scale,
  },
  {
    route: 'analisis',
    title: 'Test de estrés',
    subtitle: '+1 / +2 / +3 % TIN',
    icon: ShieldAlert,
  },
  {
    route: 'kit',
    title: 'Homebuyer Kit',
    subtitle: 'Arras, FEIN y 9 etapas',
    icon: FolderCheck,
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  state,
  scenarios,
  onNavigate,
  onUpdateMortgage,
}) => {
  const hasPersonalData = Boolean(
    state.hasUserEditedData || state.onboardingCompleted || scenarios.length > 0
  );

  const [previewPrice, setPreviewPrice] = useState<number>(() =>
    hasPersonalData && state.mortgage.propertyPrice > 0
      ? Math.min(NUMERIC_LIMITS.propertyPriceMax, Math.max(10000, state.mortgage.propertyPrice))
      : 240000
  );
  const [previewSavings, setPreviewSavings] = useState<number>(() =>
    hasPersonalData && state.mortgage.availableSavings >= 0
      ? Math.min(NUMERIC_LIMITS.savingsMax, Math.max(0, state.mortgage.availableSavings))
      : 74000
  );
  const [previewIncome, setPreviewIncome] = useState<number>(() =>
    hasPersonalData && state.mortgage.monthlyNetIncome > 0
      ? Math.min(NUMERIC_LIMITS.incomeMax, Math.max(500, state.mortgage.monthlyNetIncome))
      : 3200
  );

  const [focusedField, setFocusedField] = useState<'price' | 'savings' | 'income' | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [savingsDraft, setSavingsDraft] = useState('');
  const [incomeDraft, setIncomeDraft] = useState('');

  const [demoTab, setDemoTab] = useState<'report' | 'comparator'>('report');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const previewMortgage = useMemo(
    () =>
      calculateMortgageAffordability({
        monthlyNetIncome: previewIncome,
        existingMonthlyDebt: 0,
        availableSavings: previewSavings,
        propertyPrice: previewPrice,
        annualInterestRate: 3.1,
        durationYears: 30,
        financingPercentage: 80,
        maxDtiRatio: 35,
        estimatedExpenseRate: 10,
      }),
    [previewIncome, previewSavings, previewPrice]
  );

  const stressPlus2Mortgage = useMemo(
    () =>
      calculateMortgageAffordability({
        monthlyNetIncome: previewIncome,
        existingMonthlyDebt: 0,
        availableSavings: previewSavings,
        propertyPrice: previewPrice,
        annualInterestRate: 5.1,
        durationYears: 30,
        financingPercentage: 80,
        maxDtiRatio: 35,
        estimatedExpenseRate: 10,
      }),
    [previewIncome, previewSavings, previewPrice]
  );

  const previewReadiness = useMemo(
    () =>
      calculateReadinessScore({
        monthlyNetIncome: previewIncome,
        existingMonthlyDebt: 0,
        monthlyFixedExpenses: Math.round(previewIncome * 0.45),
        availableSavings: previewSavings,
        monthlySavings: Math.round(previewIncome * 0.2),
        propertyPrice: previewPrice,
        financingPercentage: 80,
        annualInterestRate: 3.1,
        durationYears: 30,
        estimatedExpenseRate: 10,
        incomeStability: 'indefinido_estable',
      }),
    [previewIncome, previewSavings, previewPrice]
  );

  const applyAndNavigate = (target: AppRoute) => {
    onUpdateMortgage({
      propertyPrice: previewPrice,
      availableSavings: previewSavings,
      monthlyNetIncome: previewIncome,
    });
    onNavigate(target);
  };

  const scrollToPreview = () => {
    const el = document.getElementById('producto-preview');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const arcRadius = 32;
  const arcCirc = 2 * Math.PI * arcRadius;
  const arcOffset =
    arcCirc * (1 - Math.max(0, Math.min(100, previewReadiness.score)) / 100);

  const priceSliderMax = previewPrice > 1_000_000 ? Math.min(NUMERIC_LIMITS.propertyPriceMax, Math.ceil(previewPrice * 1.35 / 100_000) * 100_000) : 1_000_000;
  const savingsSliderMax = previewSavings > 400_000 ? Math.min(NUMERIC_LIMITS.savingsMax, Math.ceil(previewSavings * 1.35 / 50_000) * 50_000) : 400_000;
  const incomeSliderMax = previewIncome > 15_000 ? Math.min(NUMERIC_LIMITS.incomeMax, Math.ceil(previewIncome * 1.35 / 1_000) * 1_000) : 15_000;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-20">
      {/* 1. HERO COMERCIAL ASIMÉTRICO + SIMULADOR LIBRE EN VIVO */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-7">
          <div className="space-y-4">
            <p className="ft-kicker">
              Planificación hipotecaria y financiera · España
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-[-0.03em] text-[#0A1628] leading-[1.08] text-balance">
              Decide qué vivienda puedes comprar con precisión bancaria, antes de dar el paso
            </h1>
            <p className="text-sm sm:text-base text-[#475467] leading-relaxed max-w-xl">
              Calcula cuota, impuestos por comunidad autónoma, colchón tras la firma y estrés de tipos en segundos. Sin límites artificiales de importe, desde tu primer piso hasta operaciones de alto patrimonio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => applyAndNavigate('analisis')}
              className="ft-btn-accent px-5 py-3 text-sm min-h-[44px]"
            >
              Calcular mi situación gratis
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={scrollToPreview}
              className="ft-btn-secondary px-4 py-3 text-sm min-h-[44px]"
            >
              Ver ejemplo de análisis
            </button>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#EAECEF] text-xs">
            <div>
              <div className="font-semibold text-[#0A1628]">Sin registro inicial</div>
              <div className="text-[#667085] mt-0.5">Calculadoras gratuitas</div>
            </div>
            <div>
              <div className="font-semibold text-[#0A1628]">17 CC.AA. (ITP / IVA)</div>
              <div className="text-[#667085] mt-0.5">Fiscalidad editable</div>
            </div>
            <div>
              <div className="font-semibold text-[#0A1628]">Hasta 100 M€</div>
              <div className="text-[#667085] mt-0.5">Sin topes de precio</div>
            </div>
          </div>
        </div>

        {/* Simulador interactivo en Midnight Navy */}
        <div className="lg:col-span-6 ft-panel-dark p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-4">
              <div className="relative h-20 w-20 shrink-0">
                <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
                  <circle
                    cx="40"
                    cy="40"
                    r={arcRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r={arcRadius}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={arcCirc}
                    strokeDashoffset={arcOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-xl font-bold text-white tabular-nums leading-none">
                    {previewReadiness.score}
                  </span>
                  <span className="font-mono text-[9px] text-slate-400">/100</span>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#6FE3B9]">
                  Diagnóstico en vivo · 80 % · 3,10 % TIN · 30 años
                </p>
                <div className="font-display text-lg font-bold text-white mt-0.5">
                  {previewReadiness.bandLabel}
                </div>
                <p className="text-[11px] text-slate-400">
                  Precio máximo prudente:{' '}
                  <strong className="font-mono text-white">
                    {formatEUR(previewMortgage.maxAffordablePropertyOverall)}
                  </strong>
                </p>
              </div>
            </div>
          </div>

          {/* Escenarios rápidos en 1 clic */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400">Escenario rápido:</span>
            <div className="flex flex-wrap gap-1.5">
              {HERO_PRESETS.map((preset) => {
                const isActive = previewPrice === preset.price;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPreviewPrice(preset.price);
                      setPreviewSavings(preset.savings);
                      setPreviewIncome(preset.income);
                    }}
                    className={`rounded-md px-2.5 py-1 font-mono font-medium transition-colors ${
                      isActive
                        ? 'bg-[#10B981] text-[#0A1628]'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            {/* Precio vivienda */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <label htmlFor="hero-price-input" className="text-slate-300">
                  Precio de la vivienda objetivo
                </label>
                <div className="relative w-36 shrink-0">
                  <input
                    id="hero-price-input"
                    type="text"
                    inputMode="decimal"
                    value={
                      focusedField === 'price'
                        ? priceDraft
                        : previewPrice.toLocaleString('es-ES')
                    }
                    onFocus={() => {
                      setFocusedField('price');
                      setPriceDraft(String(previewPrice));
                    }}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPriceDraft(raw);
                      const parsed = parseSpanishNumericInput(raw, 'EUR');
                      if (parsed !== null) {
                        setPreviewPrice(
                          Math.min(NUMERIC_LIMITS.propertyPriceMax, Math.max(10000, Math.round(parsed)))
                        );
                      }
                    }}
                    className="w-full rounded-md border border-white/15 bg-white/10 px-2.5 py-1 pr-6 text-right font-mono text-xs font-semibold text-white tabular-nums focus:border-[#10B981] focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] text-slate-300">
                    €
                  </span>
                </div>
              </div>
              <input
                aria-label="Deslizador de precio de vivienda"
                type="range"
                min={50000}
                max={priceSliderMax}
                step={priceSliderMax > 1_000_000 ? 50000 : 5000}
                value={Math.min(priceSliderMax, previewPrice)}
                onChange={(e) => setPreviewPrice(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>

            {/* Ahorro disponible */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <label htmlFor="hero-savings-input" className="text-slate-300">
                  Ahorro líquido disponible
                </label>
                <div className="relative w-36 shrink-0">
                  <input
                    id="hero-savings-input"
                    type="text"
                    inputMode="decimal"
                    value={
                      focusedField === 'savings'
                        ? savingsDraft
                        : previewSavings.toLocaleString('es-ES')
                    }
                    onFocus={() => {
                      setFocusedField('savings');
                      setSavingsDraft(String(previewSavings));
                    }}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setSavingsDraft(raw);
                      const parsed = parseSpanishNumericInput(raw, 'EUR');
                      if (parsed !== null) {
                        setPreviewSavings(
                          Math.min(NUMERIC_LIMITS.savingsMax, Math.max(0, Math.round(parsed)))
                        );
                      }
                    }}
                    className="w-full rounded-md border border-white/15 bg-white/10 px-2.5 py-1 pr-6 text-right font-mono text-xs font-semibold text-white tabular-nums focus:border-[#10B981] focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] text-slate-300">
                    €
                  </span>
                </div>
              </div>
              <input
                aria-label="Deslizador de ahorro disponible"
                type="range"
                min={0}
                max={savingsSliderMax}
                step={savingsSliderMax > 400_000 ? 25000 : 2500}
                value={Math.min(savingsSliderMax, previewSavings)}
                onChange={(e) => setPreviewSavings(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>

            {/* Ingresos netos */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <label htmlFor="hero-income-input" className="text-slate-300">
                  Ingresos netos mensuales del hogar
                </label>
                <div className="relative w-36 shrink-0">
                  <input
                    id="hero-income-input"
                    type="text"
                    inputMode="decimal"
                    value={
                      focusedField === 'income'
                        ? incomeDraft
                        : previewIncome.toLocaleString('es-ES')
                    }
                    onFocus={() => {
                      setFocusedField('income');
                      setIncomeDraft(String(previewIncome));
                    }}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setIncomeDraft(raw);
                      const parsed = parseSpanishNumericInput(raw, 'EUR');
                      if (parsed !== null) {
                        setPreviewIncome(
                          Math.min(NUMERIC_LIMITS.incomeMax, Math.max(500, Math.round(parsed)))
                        );
                      }
                    }}
                    className="w-full rounded-md border border-white/15 bg-white/10 px-2.5 py-1 pr-6 text-right font-mono text-xs font-semibold text-white tabular-nums focus:border-[#10B981] focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] text-slate-300">
                    €
                  </span>
                </div>
              </div>
              <input
                aria-label="Deslizador de ingresos netos mensuales"
                type="range"
                min={800}
                max={incomeSliderMax}
                step={incomeSliderMax > 15_000 ? 1000 : 100}
                value={Math.min(incomeSliderMax, previewIncome)}
                onChange={(e) => setPreviewIncome(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>
          </div>

          {/* Tira de resultados inmediatos */}
          <div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-4 text-xs">
            <div>
              <div className="text-slate-400">Cuota base</div>
              <div className="font-mono text-base font-bold text-white tabular-nums mt-0.5">
                {formatCompactEUR(previewMortgage.monthlyPayment)}/m
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                DTI {(previewMortgage.actualDtiRatio ?? 0).toFixed(1)} %
              </div>
            </div>
            <div>
              <div className="text-slate-400">Si sube +2 % TIN</div>
              <div className="font-mono text-base font-bold text-amber-300 tabular-nums mt-0.5">
                {formatCompactEUR(stressPlus2Mortgage.monthlyPayment)}/m
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                DTI {(stressPlus2Mortgage.actualDtiRatio ?? 0).toFixed(1)} %
              </div>
            </div>
            <div>
              <div className="text-slate-400">Entrada + gastos</div>
              <div className="font-mono text-base font-bold text-[#6FE3B9] tabular-nums mt-0.5">
                {formatCompactEUR(previewMortgage.totalCashNeeded)}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {previewSavings >= previewMortgage.totalCashNeeded
                  ? 'Liquidez cubierta'
                  : `Faltan ${formatCompactEUR(previewMortgage.totalCashNeeded - previewSavings)}`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => applyAndNavigate('hipoteca')}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
          >
            Abrir calculadora completa con estas cifras
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* 2. TIRA DE CAPACIDADES EN UNA SOLA HERRAMIENTA (INSPIRACIÓN FINFLOW) */}
      <section className="space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <p className="ft-kicker">Ecosistema unificado</p>
          <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[#0A1628]">
            Todo el proceso de compra en un mismo centro de control
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {CAPABILITY_TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.route}
                type="button"
                onClick={() => onNavigate(tile.route)}
                className="ft-panel p-4 text-left hover:border-[#BCC4D0] hover:bg-white transition-all group flex flex-col justify-between gap-3"
              >
                <span className="h-9 w-9 rounded-lg bg-[#F4F6F8] text-[#0A1628] group-hover:bg-[#EEF8F4] group-hover:text-[#0A7B59] inline-flex items-center justify-center transition-colors">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[#0A1628]">{tile.title}</div>
                  <div className="text-[11px] text-[#667085] mt-0.5 leading-snug">
                    {tile.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. DEMOSTRACIÓN VISUAL DEL PRODUCTO (TABS LIMPIAS CON UNDERLINE) */}
      <section id="producto-preview" className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="ft-kicker">Vista previa del workspace</p>
            <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[#0A1628]">
              De números aislados a un diagnóstico claro para negociar con el banco
            </h2>
          </div>

          <div className="ft-tab-bar">
            <button
              type="button"
              onClick={() => setDemoTab('report')}
              className={`ft-tab ${demoTab === 'report' ? 'ft-tab-active' : ''}`}
            >
              <Activity className="h-3.5 w-3.5 text-[#0A7B59]" />
              Diagnóstico de viabilidad
            </button>
            <button
              type="button"
              onClick={() => setDemoTab('comparator')}
              className={`ft-tab ${demoTab === 'comparator' ? 'ft-tab-active' : ''}`}
            >
              <Scale className="h-3.5 w-3.5 text-[#0A7B59]" />
              Comparador de viviendas
            </button>
          </div>
        </div>

        {demoTab === 'report' ? (
          <div className="ft-panel overflow-hidden">
            <div className="px-6 py-4 bg-[#FAFBFC] border-b border-[#EAECEF] flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-medium text-[#667085]">
                  Ejemplo ilustrativo · Pareja con 3.400 €/mes netos y 76.000 € ahorrados
                </span>
                <h3 className="font-display text-sm font-bold text-[#0A1628]">
                  Informe de viabilidad hipotecaria y compra segura
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analisis')}
                className="ft-btn-accent px-3.5 py-2 text-xs"
              >
                Generar con mis datos
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#EAECEF]">
              <div className="lg:col-span-5 p-6 space-y-5">
                <div className="flex items-baseline justify-between border-b border-[#F1F3F6] pb-4">
                  <div>
                    <div className="text-xs text-[#667085]">Índice de preparación</div>
                    <div className="font-mono text-3xl font-bold text-[#0A1628] tabular-nums">
                      78<span className="text-base font-normal text-[#667085]"> / 100</span>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#0A7B59]">
                    Casi preparado · Margen positivo
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-[#F1F3F6]">
                    <span className="text-[#596579]">Precio máximo recomendable</span>
                    <span className="font-mono font-bold text-[#0A1628] tabular-nums">248.000 €</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#F1F3F6]">
                    <span className="text-[#596579]">Liquidez total necesaria (20 % + ITP)</span>
                    <span className="font-mono font-bold text-[#0A1628] tabular-nums">69.400 €</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-[#F1F3F6]">
                    <span className="text-[#596579]">Esfuerzo mensual base (DTI)</span>
                    <span className="font-mono font-bold text-[#0A7B59] tabular-nums">24,8 %</span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span className="text-[#596579]">Colchón libre tras firmar</span>
                    <span className="font-mono font-bold text-[#B54708] tabular-nums">6.600 € (2,8 meses)</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#B54708]">
                    Riesgos identificados
                  </h4>
                  <ul className="space-y-2 text-xs text-[#475467] leading-relaxed">
                    <li className="border-b border-[#F1F3F6] pb-2">
                      Tu colchón posterior quedaría por debajo de 3 meses si surgen gastos de mudanza o amueblamiento.
                    </li>
                    <li>
                      Con una subida de tipos de +2,0 %, la cuota pasaría de 843 € a 1.072 €/mes (DTI 31,5 %).
                    </li>
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0A7B59]">
                    Plan de acción priorizado
                  </h4>
                  <ol className="space-y-2 text-xs text-[#475467] leading-relaxed">
                    <li className="border-b border-[#F1F3F6] pb-2">
                      <strong className="text-[#0A1628]">1.</strong> Acumular 3.400 € extra (5 meses de ahorro) antes de entregar arras.
                    </li>
                    <li className="border-b border-[#F1F3F6] pb-2">
                      <strong className="text-[#0A1628]">2.</strong> Comparar al menos 2 viviendas bajo escenario de tipos fijos y mixtos.
                    </li>
                    <li>
                      <strong className="text-[#0A1628]">3.</strong> Revisar FEIN y nota simple antes de firmar señal.
                    </li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="ft-panel overflow-hidden">
            <div className="px-6 py-4 bg-[#FAFBFC] border-b border-[#EAECEF] flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-medium text-[#667085]">
                  Ejemplo ilustrativo · Comparativa con 3,10 % TIN a 30 años y 80 % financiación
                </span>
                <h3 className="font-display text-sm font-bold text-[#0A1628]">
                  Comparador real de viviendas candidatas (coste total + esfuerzo)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('comparador')}
                className="ft-btn-accent px-3.5 py-2 text-xs"
              >
                Comparar mis viviendas
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="ft-ledger-table">
                <thead>
                  <tr>
                    <th>Vivienda analizada</th>
                    <th className="text-right">Precio</th>
                    <th className="text-right">Liquidez inicial</th>
                    <th className="text-right">Cuota/mes</th>
                    <th className="text-right">Esfuerzo DTI</th>
                    <th className="text-right">Coste total hipoteca</th>
                    <th>Lectura</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_PROPERTIES.map((prop) => (
                    <tr
                      key={prop.name}
                      className={prop.recommended ? 'bg-[#F3FAF7]/60' : undefined}
                    >
                      <td>
                        <div className="font-semibold text-[#0A1628]">{prop.name}</div>
                        <div className="text-[11px] text-[#667085]">{prop.taxLabel}</div>
                      </td>
                      <td className="text-right font-mono tabular-nums font-medium">
                        {formatEUR(prop.price)}
                      </td>
                      <td className="text-right font-mono tabular-nums">
                        {formatEUR(prop.cashNeeded)}
                      </td>
                      <td className="text-right font-mono tabular-nums font-semibold text-[#0A1628]">
                        {formatEUR(prop.monthlyPayment)}
                      </td>
                      <td
                        className={`text-right font-mono tabular-nums font-semibold ${
                          prop.dtiPercent <= 28 ? 'text-[#0A7B59]' : 'text-[#475467]'
                        }`}
                      >
                        {prop.dtiPercent.toFixed(1)} %
                      </td>
                      <td className="text-right font-mono tabular-nums">
                        {formatEUR(prop.total30yCost)}
                      </td>
                      <td>
                        <span
                          className={`text-xs font-semibold ${
                            prop.recommended ? 'text-[#0A7B59]' : 'text-[#596579]'
                          }`}
                        >
                          {prop.verdict}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 4. METODOLOGÍA EN 3 PASOS */}
      <section className="space-y-6">
        <div className="space-y-1.5">
          <p className="ft-kicker">Metodología</p>
          <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[#0A1628]">
            Un proceso estructurado en lugar de calculadoras sueltas
          </h2>
        </div>

        <div className="ft-panel grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF]">
          <div className="p-6 space-y-2.5">
            <div className="font-mono text-xs font-semibold text-[#0A7B59]">01</div>
            <h3 className="font-display text-base font-bold text-[#0A1628]">
              Conecta tus cifras reales
            </h3>
            <p className="text-xs sm:text-sm text-[#596579] leading-relaxed">
              Introduce ingresos netos o brutos, uno o dos titulares, ahorro y comunidad autónoma. Hipoteca, impuestos (ITP o IVA+AJD) y liquidez se recalculan al instante.
            </p>
          </div>
          <div className="p-6 space-y-2.5">
            <div className="font-mono text-xs font-semibold text-[#0A7B59]">02</div>
            <h3 className="font-display text-base font-bold text-[#0A1628]">
              Evalúa riesgos antes de ofertar
            </h3>
            <p className="text-xs sm:text-sm text-[#596579] leading-relaxed">
              Somete tu operación a subidas de tipos (+1 / +2 / +3 %), caídas de ingresos o gastos imprevistos para conocer tu margen real tras firmar.
            </p>
          </div>
          <div className="p-6 space-y-2.5">
            <div className="font-mono text-xs font-semibold text-[#0A7B59]">03</div>
            <h3 className="font-display text-base font-bold text-[#0A1628]">
              Compara, decide y firma con orden
            </h3>
            <p className="text-xs sm:text-sm text-[#596579] leading-relaxed">
              Contrasta hasta 5 viviendas lado a lado, exporta informes en PDF para el banco y gestiona arras, FEIN y notaría con el Homebuyer Kit.
            </p>
          </div>
        </div>
      </section>

      {/* 5. ARQUITECTURA SIMPLIFICADA DE 3 PLANES CLAROS */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <p className="ft-kicker">3 planes claros · Sin sorpresas</p>
            <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[#0A1628]">
              Elige según la fase de tu compra
            </h2>
          </div>
          <a
            href={getPathForRoute('precios')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('precios');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A7B59] hover:underline"
          >
            Ver comparativa completa
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="ft-panel overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF]">
          <div className="p-6 sm:p-7 flex flex-col justify-between space-y-6 bg-white">
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                Gratis · 0 €
              </div>
              <h3 className="font-display text-lg font-bold text-[#0A1628]">
                Explora tu capacidad real
              </h3>
              <p className="text-xs sm:text-sm text-[#596579] leading-relaxed">
                Calculadoras de hipoteca, ITP/IVA y ahorro sin límite de importe, índice inicial 0–100 y PDF básico de tu escenario.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hipoteca')}
              className="ft-btn-secondary w-full px-4 py-2.5 text-xs"
            >
              Empezar gratis
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-6 sm:p-7 flex flex-col justify-between space-y-6 bg-[#0A1628] text-white">
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#6FE3B9]">
                FinanTool Premium · 7,99 €/mes
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                Planificación continua + IA
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Mi plan de compra en la nube con seguimiento mensual, comparador de hasta 5 viviendas + CSV, patrimonio a 20 años (FIRE) y Asistente IA.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="ft-btn-accent w-full px-4 py-2.5 text-xs"
            >
              Ver FinanTool Premium
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-6 sm:p-7 flex flex-col justify-between space-y-6 bg-white">
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#B54708]">
                Homebuyer Kit · 29 € pago único
              </div>
              <h3 className="font-display text-lg font-bold text-[#0A1628]">
                Cierra tu compra con control
              </h3>
              <p className="text-xs sm:text-sm text-[#596579] leading-relaxed">
                Producto independiente sin suscripción: checklist de 9 etapas, analizador IA de Nota Simple/arras/FEIN, ofertas bancarias e informe de 10 secciones.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('kit')}
              className="ft-btn-primary w-full px-4 py-2.5 text-xs"
            >
              Explorar Kit 29 €
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 6. PREGUNTAS FRECUENTES */}
      <section className="space-y-5">
        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0A1628]">
          Preguntas frecuentes
        </h2>
        <div className="ft-panel divide-y divide-[#EAECEF]">
          {HOME_FAQ_ITEMS.map((item, idx) => {
            const open = openFaqIndex === idx;
            return (
              <div key={item.question}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(open ? null : idx)}
                  aria-expanded={open}
                  className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#FAFBFC] transition-colors"
                >
                  <span className="font-display text-sm font-semibold text-[#0A1628]">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#667085] shrink-0 transition-transform ${
                      open ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {open && (
                  <div className="px-5 sm:px-6 pb-4 text-xs sm:text-sm text-[#596579] leading-relaxed">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. CIERRE CONVERSIÓN FINAL */}
      <section className="ft-panel-dark p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6FE3B9]">
            Empieza en menos de un minuto
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Comprueba tu capacidad real antes de dar el paso
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Obtén tu índice de preparación financiera, tus gastos fiscales autonómicos y tu test de estrés sin coste inicial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('analisis')}
            className="ft-btn-accent px-5 py-3 text-xs sm:text-sm"
          >
            Calcular mi preparación gratis
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('informes')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/15 px-4 py-3 text-xs font-semibold text-white transition-colors"
          >
            <FileText className="h-3.5 w-3.5" />
            Ver informes PDF
          </button>
        </div>
      </section>
    </div>
  );
};
