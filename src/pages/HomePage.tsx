import React, { useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowRight,
  BadgeCheck,
  Calculator,
  Check,
  ChevronDown,
  FileText,
  Home,
  PiggyBank,
  Scale,
  Wallet,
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
  formatNumberES,
  formatPercentES,
} from '../utils/finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { SavedScenarioRecord, PropertyScenarioInput } from '../utils/scenarios';
import { HOME_FAQ_ITEMS, getPathForRoute } from '../utils/seo';
import { parseSpanishNumericInput } from '../components/FormControls';
import {
  EditorialPhotoFrame,
  RadialProgressRing,
  StackedCostBar,
} from '../components/ui/VisualGraphics';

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

const DEMO_PRESETS = [
  { label: '240 k€', price: 240000, savings: 74000, income: 3200 },
  { label: '650 k€', price: 650000, savings: 200000, income: 8000 },
  { label: '1,5 M€', price: 1500000, savings: 460000, income: 18000 },
  { label: '7 M€', price: 7000000, savings: 2200000, income: 75000 },
] as const;

const CORE_FAQ = HOME_FAQ_ITEMS.slice(0, 4);

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = (prev.x + curr.x) / 2;
    d += ` C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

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

  const chartModel = useMemo(() => {
    const loan = Math.max(1, previewMortgage.loanAmount);
    const totalBase = Math.max(loan, previewMortgage.monthlyPayment * 360);
    const maxVal = Math.max(totalBase, 1);

    const w = 520;
    const h = 156;
    const padX = 6;
    const padTop = 12;
    const padBottom = 22;
    const plotH = h - padTop - padBottom;

    const monthlyRateBase = 0.031 / 12;
    const capitalPts: Array<{ x: number; y: number }> = [];
    const totalPts: Array<{ x: number; y: number }> = [];

    let bal = loan;
    let paid = 0;
    let capAmortized = 0;
    const steps = [0, 5, 10, 15, 20, 25, 30];

    for (let yr = 0; yr <= 30; yr += 1) {
      if (yr > 0) {
        for (let m = 0; m < 12; m += 1) {
          const interest = bal * monthlyRateBase;
          const principal = Math.min(bal, previewMortgage.monthlyPayment - interest);
          bal = Math.max(0, bal - principal);
          capAmortized += principal;
          paid += previewMortgage.monthlyPayment;
        }
      }
      if (steps.includes(yr)) {
        const x = padX + (yr / 30) * (w - padX * 2);
        capitalPts.push({ x, y: padTop + plotH - (capAmortized / maxVal) * plotH });
        totalPts.push({ x, y: padTop + plotH - (Math.min(maxVal, paid) / maxVal) * plotH });
      }
    }

    const totalLine = buildSmoothPath(totalPts);
    const capLine = buildSmoothPath(capitalPts);
    const baseY = (padTop + plotH).toFixed(1);
    const firstX = totalPts[0].x.toFixed(1);
    const lastX = totalPts[totalPts.length - 1].x.toFixed(1);

    return {
      w,
      h,
      totalLine,
      capLine,
      totalArea: `${totalLine} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`,
      capArea: `${capLine} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`,
    };
  }, [previewMortgage.loanAmount, previewMortgage.monthlyPayment]);

  const applyAndNavigate = (target: AppRoute) => {
    onUpdateMortgage({
      propertyPrice: previewPrice,
      availableSavings: previewSavings,
      monthlyNetIncome: previewIncome,
    });
    onNavigate(target);
  };

  const remainingCash = previewSavings - previewMortgage.totalCashNeeded;
  const dtiPercent = previewMortgage.actualDtiRatio ?? 0;
  const dtiOk = dtiPercent <= 35;

  return (
    <div className="pb-24 space-y-24 sm:space-y-32">
      {/* 1. HERO EDITORIAL ASIMÉTRICO + FOTOGRAFÍA + TARJETA FLOTANTE */}
      <section className="ft-hero-horizon relative overflow-hidden pt-10 sm:pt-14 pb-16 sm:pb-20">
        <div className="ft-grid-texture pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold text-[#0B7C57]">
                Planificación inmobiliaria en España
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-[-0.035em] text-[#0F172A] leading-[1.06] text-balance">
                Descubre qué vivienda puedes{' '}
                <span className="font-serif-accent text-[#0D9468] font-medium">permitirte</span>{' '}
                antes de buscar
              </h1>
              <p className="max-w-lg text-base sm:text-[17px] text-[#52606D] leading-relaxed">
                Calcula tu cuota mensual, los impuestos reales de tu comunidad y el ahorro que necesitas para comprar con tranquilidad.
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => applyAndNavigate('hipoteca')}
                  className="ft-btn-accent px-7 py-3.5 text-sm font-semibold rounded-xl whitespace-nowrap"
                >
                  Calcular mi capacidad gratis
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href={getPathForRoute('resumen')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('resumen');
                  }}
                  className="inline-flex items-center justify-center text-sm font-medium text-[#475569] hover:text-[#0F172A] transition-colors whitespace-nowrap py-2"
                >
                  Ir a mi resumen
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-xs text-[#64748B]">
                <span>Sin registro inicial</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>17 CC.AA. configurables</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>Hasta 100 M€</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <EditorialPhotoFrame
                src="/images/hero-architecture.jpg"
                alt="Salón luminoso de vivienda moderna en España con luz natural y suelo de roble"
                aspectClass="aspect-[16/11]"
              >
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#0B1B2B]/70 via-[#0B1B2B]/25 to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-4 bottom-4 sm:inset-x-5 sm:bottom-5 rounded-2xl bg-white/95 backdrop-blur-md border border-white/80 p-4 shadow-[0_18px_40px_-16px_rgba(11,27,43,0.45)] flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#64748B]">
                      Ejemplo actual · {formatCompactEUR(previewPrice)}
                    </p>
                    <p className="font-display text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums leading-tight">
                      {formatEUR(previewMortgage.monthlyPayment)}
                      <span className="text-xs font-medium text-[#64748B]"> / mes</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-[#64748B]">Esfuerzo</p>
                    <p
                      className={`font-display text-base font-bold tabular-nums ${
                        dtiOk ? 'text-[#0D9468]' : 'text-[#B45309]'
                      }`}
                    >
                      {formatPercentES(dtiPercent, 1)}
                    </p>
                  </div>
                </div>
              </EditorialPhotoFrame>
            </div>
          </div>

          {/* SIMULADOR INTERACTIVO EN VIVO */}
          <div className="ft-glass-stage p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-2.5">
                <span className="h-9 w-9 rounded-xl ft-icon-tile-mint flex items-center justify-center shrink-0">
                  <Calculator className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-bold text-[#0F172A]">
                    Simulador rápido en vivo
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Ajusta las cifras y mira cómo cambian tu cuota y tu esfuerzo
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[#64748B] mr-1 hidden sm:inline">Escenario:</span>
                {DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPreviewPrice(preset.price);
                      setPreviewSavings(preset.savings);
                      setPreviewIncome(preset.income);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums whitespace-nowrap ${
                      previewPrice === preset.price
                        ? 'bg-[#0B1B2B] text-white'
                        : 'bg-[#EEF3F1] text-[#334155] hover:bg-[#DFE9E5]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-2xl bg-[#F8FAF9] border border-[#E6ECE9] p-4 sm:p-5">
              <label className="block space-y-1.5 cursor-text">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#52606D]">
                  <Home className="h-3.5 w-3.5 text-[#0D9468]" />
                  Precio de la vivienda
                </span>
                <div className="flex items-baseline gap-1 rounded-xl bg-white border border-[#DCE5E1] focus-within:border-[#0D9468] focus-within:ring-2 focus-within:ring-[#0D9468]/15 px-3.5 py-2.5 transition-all">
                  <input
                    id="hero-price-input"
                    type="text"
                    inputMode="decimal"
                    aria-label="Precio de la vivienda"
                    value={focusedField === 'price' ? priceDraft : formatNumberES(previewPrice)}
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
                    className="w-full bg-transparent font-display text-lg font-bold text-[#0F172A] tabular-nums focus:outline-none"
                  />
                  <span className="text-xs font-medium text-[#64748B]">€</span>
                </div>
              </label>

              <label className="block space-y-1.5 cursor-text">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#52606D]">
                  <PiggyBank className="h-3.5 w-3.5 text-[#0D9468]" />
                  Ahorro disponible
                </span>
                <div className="flex items-baseline gap-1 rounded-xl bg-white border border-[#DCE5E1] focus-within:border-[#0D9468] focus-within:ring-2 focus-within:ring-[#0D9468]/15 px-3.5 py-2.5 transition-all">
                  <input
                    id="hero-savings-input"
                    type="text"
                    inputMode="decimal"
                    aria-label="Ahorro disponible"
                    value={focusedField === 'savings' ? savingsDraft : formatNumberES(previewSavings)}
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
                    className="w-full bg-transparent font-display text-lg font-bold text-[#0F172A] tabular-nums focus:outline-none"
                  />
                  <span className="text-xs font-medium text-[#64748B]">€</span>
                </div>
              </label>

              <label className="block space-y-1.5 cursor-text">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#52606D]">
                  <Wallet className="h-3.5 w-3.5 text-[#0D9468]" />
                  Ingresos netos al mes
                </span>
                <div className="flex items-baseline gap-1 rounded-xl bg-white border border-[#DCE5E1] focus-within:border-[#0D9468] focus-within:ring-2 focus-within:ring-[#0D9468]/15 px-3.5 py-2.5 transition-all">
                  <input
                    id="hero-income-input"
                    type="text"
                    inputMode="decimal"
                    aria-label="Ingresos netos mensuales"
                    value={focusedField === 'income' ? incomeDraft : formatNumberES(previewIncome)}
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
                    className="w-full bg-transparent font-display text-lg font-bold text-[#0F172A] tabular-nums focus:outline-none"
                  />
                  <span className="text-xs font-medium text-[#64748B]">€</span>
                </div>
              </label>
            </div>

            {/* Bloque visual de resultados: tarjeta marina + anillo DTI + gráfico de área */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5 ft-navy-card p-6 flex flex-col justify-between gap-5">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-white/70">
                      Cuota mensual · 80 % a 30 años
                    </p>
                    <div className="font-display text-3xl sm:text-4xl font-bold text-white tabular-nums tracking-[-0.03em] leading-none">
                      {formatEUR(previewMortgage.monthlyPayment)}
                    </div>
                    <p className="text-xs text-white/60 pt-1">
                      {remainingCash >= 0
                        ? `Colchón libre: ${formatCompactEUR(remainingCash)}`
                        : `Faltan ${formatCompactEUR(Math.abs(remainingCash))} de ahorro`}
                    </p>
                  </div>
                  <RadialProgressRing
                    percent={Math.min(100, (dtiPercent / 50) * 100)}
                    size={96}
                    strokeWidth={8}
                    label="Esfuerzo sobre ingresos"
                    valueText={`${Math.round(dtiPercent)}%`}
                    sublabel="ingresos"
                    variant="navy"
                    accentColor={dtiOk ? '#34D399' : '#FBBF24'}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/12 text-xs">
                  <div>
                    <div className="text-white/65">Ahorro necesario</div>
                    <div className="mt-0.5 font-display text-base font-bold text-white tabular-nums">
                      {formatCompactEUR(previewMortgage.totalCashNeeded)}
                    </div>
                  </div>
                  <div>
                    <div className="text-white/65">Límite recomendado</div>
                    <div className="mt-0.5 font-display text-base font-bold text-[#34D399] tabular-nums">
                      {formatCompactEUR(previewMortgage.maxAffordablePropertyOverall)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E6ECE9] p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    Evolución de tu hipoteca en 30 años
                  </p>
                  <div className="flex items-center gap-4 text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#0D9468]" aria-hidden="true" />
                      Capital amortizado
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#64748B]" aria-hidden="true" />
                      Total devuelto
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${chartModel.w} ${chartModel.h}`}
                  className="w-full h-[138px] sm:h-[150px]"
                  role="img"
                  aria-label="Evolución acumulada del capital amortizado frente al coste total en 30 años"
                >
                  <defs>
                    <linearGradient id="homeTotalFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0B1B2B" stopOpacity="0.10" />
                      <stop offset="100%" stopColor="#0B1B2B" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="homeCapFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0D9468" stopOpacity="0.30" />
                      <stop offset="100%" stopColor="#0D9468" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <line x1="6" y1="134" x2="514" y2="134" stroke="#EEF3F1" strokeWidth="1" />
                  <line x1="6" y1="74" x2="514" y2="74" stroke="#EEF3F1" strokeWidth="1" strokeDasharray="3 4" />
                  <path d={chartModel.totalArea} fill="url(#homeTotalFill)" />
                  <path d={chartModel.capArea} fill="url(#homeCapFill)" />
                  <path
                    d={chartModel.totalLine}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                  <path
                    d={chartModel.capLine}
                    fill="none"
                    stroke="#0D9468"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <text x="6" y="150" fontSize="10" fill="#64748B">Año 0</text>
                  <text x={chartModel.w / 2 - 14} y="150" fontSize="10" fill="#64748B">Año 15</text>
                  <text x={chartModel.w - 38} y="150" fontSize="10" fill="#64748B">Año 30</text>
                </svg>

                <div className="pt-2 border-t border-[#EEF3F1]">
                  <StackedCostBar
                    segments={[
                      { label: 'Entrada', amount: previewMortgage.requiredDownPayment, color: '#0D9468' },
                      { label: 'Gastos e impuestos', amount: previewMortgage.estimatedPurchaseExpenses, color: '#F59E0B' },
                      { label: 'Intereses', amount: previewMortgage.totalInterestPaid, color: '#64748B' },
                      { label: 'Capital', amount: previewMortgage.loanAmount, color: '#0B1B2B' },
                    ]}
                    formatValue={formatCompactEUR}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. BENEFICIOS CON MICRO-GRÁFICOS REALES */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold text-[#0B7C57]">Todo en un solo lugar</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A] text-balance">
            Claridad visual antes de firmar nada
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="ft-card-elevated p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <span className="h-11 w-11 rounded-xl ft-icon-tile-mint flex items-center justify-center">
                <Calculator className="h-5 w-5" />
              </span>
              <h3 className="font-display text-lg font-bold text-[#0F172A]">
                Tu límite real en segundos
              </h3>
              <p className="text-sm text-[#52606D] leading-relaxed">
                Conoce cuánto puedes financiar según tus ingresos y ahorro sin fórmulas confusas.
              </p>
            </div>
            <div className="rounded-xl bg-[#F4FAF7] border border-[#DCEFE7] p-3.5 space-y-2">
              <div className="flex justify-between text-[11px] font-medium text-[#52606D]">
                <span>Esfuerzo saludable</span>
                <span className="text-[#0D9468] font-bold tabular-nums">≤ 35 %</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white overflow-hidden flex">
                <div className="h-full bg-[#0D9468]" style={{ width: '58%' }} />
                <div className="h-full bg-[#F59E0B]/70" style={{ width: '22%' }} />
                <div className="h-full bg-[#E2E8F0]" style={{ width: '20%' }} />
              </div>
            </div>
          </div>

          <div className="ft-card-elevated p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <span className="h-11 w-11 rounded-xl ft-icon-tile-sky flex items-center justify-center">
                <PiggyBank className="h-5 w-5" />
              </span>
              <h3 className="font-display text-lg font-bold text-[#0F172A]">
                El ahorro exacto por CC.AA.
              </h3>
              <p className="text-sm text-[#52606D] leading-relaxed">
                Suma entrada, ITP o IVA/AJD y notaría para saber cuánto dinero al contado necesitas.
              </p>
            </div>
            <div className="rounded-xl bg-[#F3F8FC] border border-[#D9EBF5] p-3.5 space-y-2">
              <div className="flex justify-between text-[11px] font-medium text-[#52606D]">
                <span>Entrada + impuestos</span>
                <span className="text-[#0369A1] font-bold tabular-nums">~30 %</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white overflow-hidden flex gap-0.5">
                <div className="h-full bg-[#0B1B2B]" style={{ width: '66%' }} />
                <div className="h-full bg-[#0EA5E9]" style={{ width: '24%' }} />
                <div className="h-full bg-[#94A3B8]" style={{ width: '10%' }} />
              </div>
            </div>
          </div>

          <div className="ft-card-elevated p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <span className="h-11 w-11 rounded-xl ft-icon-tile-amber flex items-center justify-center">
                <Scale className="h-5 w-5" />
              </span>
              <h3 className="font-display text-lg font-bold text-[#0F172A]">
                Compara pisos con calma
              </h3>
              <p className="text-sm text-[#52606D] leading-relaxed">
                Contrasta viviendas lado a lado, exporta tu informe PDF y llega preparado a la firma.
              </p>
            </div>
            <div className="rounded-xl bg-[#FFFBF2] border border-[#F6E6C2] p-3.5 flex items-end justify-between gap-3 h-[62px]">
              <div className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full rounded-t-md bg-[#CBD5E1] h-5" />
                <span className="text-[10px] font-medium text-[#64748B]">Op. A</span>
              </div>
              <div className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full rounded-t-md bg-[#0D9468] h-8" />
                <span className="text-[10px] font-semibold text-[#0D9468]">Op. B</span>
              </div>
              <div className="flex-1 flex flex-col items-center gap-1">
                <div className="w-full rounded-t-md bg-[#0B1B2B] h-6" />
                <span className="text-[10px] font-medium text-[#64748B]">Op. C</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. RECORRIDO VISUAL EN 3 PASOS CON FOTOGRAFÍA EDITORIAL */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-16 sm:space-y-20">
        <div className="max-w-xl space-y-2">
          <p className="text-xs font-semibold text-[#0B7C57]">Paso a paso</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A] text-balance">
            Del primer número a la entrega de llaves
          </h2>
        </div>

        {/* Paso 1: Copy + Preview visual de panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <span className="font-display text-xs font-bold text-[#0D9468] tabular-nums">01. Diagnóstico</span>
            <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A] text-balance">
              Descubre tu capacidad real en un minuto
            </h3>
            <p className="text-sm sm:text-base text-[#52606D] leading-relaxed">
              Introduce 5 datos básicos y obtén tu cuota mensual, tu esfuerzo sobre ingresos y un veredicto claro en lenguaje cotidiano.
            </p>
            <button
              type="button"
              onClick={() => applyAndNavigate('hipoteca')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9468] hover:underline pt-1"
            >
              Abrir calculadora de hipoteca
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <div className="lg:col-span-7">
            <div className="rounded-3xl bg-gradient-to-br from-[#ECFBF5] via-[#F2F8F6] to-[#E8F3F8] border border-[#DCECE6] p-6 sm:p-8">
              <div className="ft-navy-card p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-white/65">Vivienda estimada</p>
                    <p className="font-display text-3xl font-bold text-white tabular-nums mt-0.5">
                      {formatEUR(previewMortgage.maxAffordablePropertyOverall)}
                    </p>
                  </div>
                  <RadialProgressRing
                    percent={Math.min(100, Math.round((previewSavings / Math.max(1, previewMortgage.totalCashNeeded)) * 100))}
                    size={84}
                    strokeWidth={7}
                    label="Ahorro cubierto"
                    valueText={`${Math.min(100, Math.round((previewSavings / Math.max(1, previewMortgage.totalCashNeeded)) * 100))}%`}
                    sublabel="ahorro"
                    variant="navy"
                    accentColor="#34D399"
                  />
                </div>
                <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/12 text-xs">
                  <div>
                    <p className="text-white/60">Entrada</p>
                    <p className="font-display font-bold text-white tabular-nums mt-0.5">
                      {formatCompactEUR(previewMortgage.requiredDownPayment)}
                    </p>
                  </div>
                  <div>
                    <p className="text-white/60">Gastos</p>
                    <p className="font-display font-bold text-white tabular-nums mt-0.5">
                      {formatCompactEUR(previewMortgage.estimatedPurchaseExpenses)}
                    </p>
                  </div>
                  <div>
                    <p className="text-white/60">Cuota</p>
                    <p className="font-display font-bold text-[#34D399] tabular-nums mt-0.5">
                      {formatEUR(previewMortgage.monthlyPayment, 0)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Paso 2: Fotografía plana de escritorio + Copy */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 order-2 lg:order-1">
            <EditorialPhotoFrame
              src="/images/planning-desk.jpg"
              alt="Mesa de planificación con llave de vivienda azul marino, cuaderno cuadriculado y plano arquitectónico"
              aspectClass="aspect-[4/3]"
            />
          </div>
          <div className="lg:col-span-5 order-1 lg:order-2 space-y-4">
            <span className="font-display text-xs font-bold text-[#0D9468] tabular-nums">02. Ahorro e impuestos</span>
            <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A] text-balance">
              Planifica cada euro antes de reservar
            </h3>
            <p className="text-sm sm:text-base text-[#52606D] leading-relaxed">
              Calcula ITP, IVA, AJD, notaría y registro según tu comunidad autónoma y fija una fecha realista para reunir la entrada.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('gastos')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9468] hover:underline pt-1"
            >
              Calcular gastos de compra
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Paso 3: Copy + Fotografía residencial mediterránea */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <span className="font-display text-xs font-bold text-[#0D9468] tabular-nums">03. Decisión y firma</span>
            <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A] text-balance">
              Compara viviendas y llega listo a notaría
            </h3>
            <p className="text-sm sm:text-base text-[#52606D] leading-relaxed">
              Contrasta opciones reales lado a lado, genera tu informe en PDF y sigue una checklist clara desde las arras hasta la firma.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('kit')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9468] hover:underline pt-1"
            >
              Ver Homebuyer Kit
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <div className="lg:col-span-7">
            <EditorialPhotoFrame
              src="/images/mediterranean-homes.jpg"
              alt="Terrazas residenciales mediterráneas contemporáneas en España con contraventanas verde salvia"
              aspectClass="aspect-[4/3]"
            />
          </div>
        </div>
      </section>

      {/* 4. PLANES CON JERARQUÍA VISUAL CLARA (Premium destacado en azul marino) */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#0B7C57]">Planes transparentes</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A]">
              Empieza gratis, amplía solo si lo necesitas
            </h2>
          </div>
          <a
            href={getPathForRoute('precios')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('precios');
            }}
            className="text-sm font-semibold text-[#0D9468] hover:underline whitespace-nowrap"
          >
            Comparar planes
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          <div className="ft-card-elevated p-7 flex flex-col justify-between gap-7">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl ft-icon-tile-sky flex items-center justify-center shrink-0">
                  <Calculator className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[#64748B]">Gratis</div>
                  <div className="font-display text-2xl font-bold text-[#0F172A] tabular-nums">0 €</div>
                </div>
              </div>
              <p className="text-sm text-[#52606D] leading-relaxed">
                Calcula qué vivienda puedes permitirte, tus gastos por comunidad y tu plan de ahorro.
              </p>
              <ul className="space-y-2.5 pt-4 border-t border-[#EEF3F1] text-xs text-[#475569]">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#0D9468] shrink-0" />
                  Hipoteca, gastos CC.AA. y ahorro
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#0D9468] shrink-0" />
                  Sin registro inicial ni tarjeta
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hipoteca')}
              className="ft-btn-secondary w-full py-3 text-xs"
            >
              Empezar gratis
            </button>
          </div>

          <div className="ft-navy-card p-7 flex flex-col justify-between gap-7">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-[#34D399]/18 border border-[#34D399]/30 flex items-center justify-center shrink-0">
                  <BadgeCheck className="h-5 w-5 text-[#34D399]" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[#34D399]">FinanTool Premium</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-2xl font-bold text-white tabular-nums">7,99 €</span>
                    <span className="text-xs text-white/65">/ mes</span>
                  </div>
                </div>
              </div>
              <p className="text-sm text-white/75 leading-relaxed">
                Para comparar viviendas lado a lado, guardar tu plan en la nube y usar el Asistente IA.
              </p>
              <ul className="space-y-2.5 pt-4 border-t border-white/12 text-xs text-white/85">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#34D399] shrink-0" />
                  Plan en la nube y comparador
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#34D399] shrink-0" />
                  Asistente IA · Sin permanencia
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="ft-btn-accent w-full py-3 text-xs"
            >
              Ver Premium
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="ft-card-elevated p-7 flex flex-col justify-between gap-7">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl ft-icon-tile-amber flex items-center justify-center shrink-0">
                  <FileText className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[#B45309]">Homebuyer Kit</div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-2xl font-bold text-[#0F172A] tabular-nums">29 €</span>
                    <span className="text-xs text-[#64748B]">único</span>
                  </div>
                </div>
              </div>
              <p className="text-sm text-[#52606D] leading-relaxed">
                Documentos, checklist de 9 etapas y control de arras/FEIN para comprar sin olvidos.
              </p>
              <ul className="space-y-2.5 pt-4 border-t border-[#EEF3F1] text-xs text-[#475569]">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#0D9468] shrink-0" />
                  Checklist y revisión de arras/FEIN
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#0D9468] shrink-0" />
                  Pago único · Sin suscripción
                </li>
              </ul>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="ft-btn-primary w-full py-3 text-xs"
            >
              Ver Homebuyer Kit
            </button>
          </div>
        </div>
      </section>

      {/* 5. FAQ CORTA */}
      <section className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-6">
        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A] text-center">
          Preguntas frecuentes
        </h2>
        <div className="divide-y divide-[#E6ECE9] border-t border-b border-[#E6ECE9]">
          {CORE_FAQ.map((item, idx) => {
            const open = openFaqIndex === idx;
            return (
              <div key={item.question}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(open ? null : idx)}
                  aria-expanded={open}
                  className="w-full py-4 flex items-center justify-between gap-4 text-left hover:text-[#0D9468] transition-colors"
                >
                  <span className="font-display text-sm font-semibold text-[#0F172A]">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#64748B] shrink-0 transition-transform ${
                      open ? 'rotate-180 text-[#0D9468]' : ''
                    }`}
                  />
                </button>
                {open && (
                  <p className="pb-4 text-sm text-[#52606D] leading-relaxed">
                    {item.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
