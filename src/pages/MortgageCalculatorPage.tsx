import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import {
  AppRoute,
  MortgageInputs,
  NUMERIC_LIMITS,
  calculateMortgageAffordability,
  estimateNetMonthlyFromGross,
  formatCompactEUR,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import { BreakdownRow, NumericInputField } from '../components/FormControls';
import { AmortizationChart } from '../components/charts/FinancialCharts';
import {
  RadialProgressRing,
  StackedCostBar,
} from '../components/ui/VisualGraphics';

interface MortgageCalculatorPageProps {
  inputs: MortgageInputs;
  onChange: (patch: Partial<MortgageInputs>) => void;
  onReset: () => void;
  onNavigate: (route: AppRoute) => void;
  onTransferCashNeedToSavings: (cashNeeded: number) => void;
}

const QUICK_PRICE_PRESETS = [
  { label: '200 k€', price: 200_000 },
  { label: '450 k€', price: 450_000 },
  { label: '1,5 M€', price: 1_500_000 },
  { label: '7 M€', price: 7_000_000 },
];

export const MortgageCalculatorPage: React.FC<MortgageCalculatorPageProps> = ({
  inputs,
  onChange,
  onReset,
  onNavigate,
  onTransferCashNeedToSavings,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [holders, setHolders] = useState<1 | 2>(1);
  const [incomeInputMode, setIncomeInputMode] = useState<'net' | 'gross'>('net');
  const [irpfRate, setIrpfRate] = useState<number>(22);
  const [grossMonthlyIncome, setGrossMonthlyIncome] = useState<number>(() =>
    Math.round(inputs.monthlyNetIncome / (1 - 0.22))
  );

  const result = calculateMortgageAffordability(inputs);

  const stressPlus1 = calculateMortgageAffordability({
    ...inputs,
    annualInterestRate: Math.min(25, Number((inputs.annualInterestRate + 1).toFixed(2))),
  });
  const stressPlus2 = calculateMortgageAffordability({
    ...inputs,
    annualInterestRate: Math.min(25, Number((inputs.annualInterestRate + 2).toFixed(2))),
  });

  const isComfortable = result.isWithinIncomeLimit && result.isWithinSavingsLimit;
  const plainVerdict = !result.isValid
    ? 'Revisa los valores para calcular tu cuota.'
    : isComfortable
      ? `Con tus datos, esta compra parece asumible y te quedarían ${formatEUR(result.remainingSavings)} de colchón.`
      : !result.isWithinSavingsLimit && !result.isWithinIncomeLimit
        ? `Necesitas ${formatEUR(Math.abs(result.remainingSavings))} más de ahorro y la cuota supera tu límite cómodo.`
        : !result.isWithinSavingsLimit
          ? `La cuota encaja con tus ingresos, pero te faltan ${formatEUR(Math.abs(result.remainingSavings))} de ahorro inicial.`
          : `Tienes ahorro suficiente, pero la cuota pesa demasiado sobre tus ingresos (prueba un plazo mayor o un precio menor).`;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[32px] font-bold tracking-[-0.03em] text-[#0F172A] leading-tight">
            Calculadora de hipoteca
          </h1>
          <p className="text-sm text-[#52606D]">
            Ajusta 5 datos para conocer tu cuota mensual y si es asumible.
          </p>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="text-xs font-medium text-[#64748B] hover:text-[#0F172A] inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restablecer
        </button>
      </header>

      {!result.isValid && (
        <div
          role="alert"
          className="rounded-2xl border border-[#F5C2C0] bg-[#FEF3F2] px-5 py-4 text-sm text-[#912018] space-y-1"
        >
          <div className="font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B42318] shrink-0" />
            Revisa los datos introducidos
          </div>
          <ul className="list-disc pl-5 text-xs space-y-0.5">
            {result.validationErrors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* NIVEL BÁSICO: Solo 5 campos visibles */}
        <section className="lg:col-span-5 space-y-6 rounded-2xl bg-white border border-[#E6ECE9] p-6 shadow-[0_14px_34px_-24px_rgba(11,27,43,0.12)]">
          <div className="flex items-center gap-3 pb-4 border-b border-[#EEF3F1]">
            <span className="h-9 w-9 rounded-xl ft-icon-tile-mint flex items-center justify-center shrink-0">
              <Calculator className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F172A]">
                Datos de tu hipoteca
              </h2>
              <p className="text-xs text-[#64748B]">5 valores básicos</p>
            </div>
          </div>

          <div className="space-y-5">
            {/* 1. Precio de la vivienda */}
            <div className="space-y-2.5">
              <NumericInputField
                label="Precio de la vivienda"
                value={inputs.propertyPrice}
                onChange={(v) => onChange({ propertyPrice: v })}
                min={20000}
                max={NUMERIC_LIMITS.propertyPriceMax}
                step={5000}
                unit="EUR"
                withSlider
                sliderMin={60000}
                sliderMax={1000000}
                sliderStep={5000}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_PRICE_PRESETS.map((preset) => (
                  <button
                    key={preset.price}
                    type="button"
                    onClick={() => onChange({ propertyPrice: preset.price })}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                      inputs.propertyPrice === preset.price
                        ? 'bg-[#0D9468] text-white'
                        : 'bg-[#F3F6F5] text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Ahorro disponible */}
            <NumericInputField
              label="Ahorro disponible"
              value={inputs.availableSavings}
              onChange={(v) => onChange({ availableSavings: v })}
              min={0}
              max={NUMERIC_LIMITS.savingsMax}
              step={1000}
              unit="EUR"
            />

            {/* 3. Ingresos netos mensuales */}
            <NumericInputField
              label={
                holders === 2
                  ? 'Ingresos netos mensuales (2 titulares)'
                  : 'Ingresos netos mensuales'
              }
              value={inputs.monthlyNetIncome}
              onChange={(v) => onChange({ monthlyNetIncome: v })}
              min={100}
              max={NUMERIC_LIMITS.incomeMax}
              step={50}
              unit="EUR"
            />

            {/* 4 y 5. Plazo y Tipo de interés */}
            <div className="grid grid-cols-2 gap-4">
              <NumericInputField
                label="Plazo"
                value={inputs.durationYears}
                onChange={(v) => onChange({ durationYears: v })}
                min={1}
                max={40}
                step={1}
                unit="años"
              />
              <NumericInputField
                label="Tipo de interés"
                value={inputs.annualInterestRate}
                onChange={(v) => onChange({ annualInterestRate: v })}
                min={0}
                max={25}
                step={0.05}
                unit="%"
              />
            </div>
          </div>

          {/* NIVEL AVANZADO: Colapsado por defecto */}
          <div className="border-t border-[#EEF3F1] pt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="w-full flex items-center justify-between text-xs font-semibold text-[#334155] hover:text-[#0D9468] transition-colors py-1"
            >
              <span>Opciones avanzadas</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            {showAdvanced && (
              <div className="mt-5 space-y-5">
                {/* 1 o 2 titulares + netos o brutos */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex rounded-lg bg-[#EEF3F1] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setHolders(1)}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        holders === 1
                          ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                          : 'text-[#64748B]'
                      }`}
                    >
                      1 titular
                    </button>
                    <button
                      type="button"
                      onClick={() => setHolders(2)}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        holders === 2
                          ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                          : 'text-[#64748B]'
                      }`}
                    >
                      2 titulares
                    </button>
                  </div>

                  <div className="inline-flex rounded-lg bg-[#EEF3F1] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setIncomeInputMode('net')}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        incomeInputMode === 'net'
                          ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                          : 'text-[#64748B]'
                      }`}
                    >
                      Netos
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGrossMonthlyIncome(
                          Math.round(inputs.monthlyNetIncome / Math.max(0.25, 1 - irpfRate / 100))
                        );
                        setIncomeInputMode('gross');
                      }}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                        incomeInputMode === 'gross'
                          ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                          : 'text-[#64748B]'
                      }`}
                    >
                      Brutos + IRPF
                    </button>
                  </div>
                </div>

                {incomeInputMode === 'gross' && (
                  <div className="space-y-2 rounded-xl bg-[#F5F8F6] p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <NumericInputField
                          label="Ingresos brutos/mes"
                          value={grossMonthlyIncome}
                          onChange={(gross) => {
                            setGrossMonthlyIncome(gross);
                            onChange({
                              monthlyNetIncome: Math.max(
                                100,
                                Math.round(estimateNetMonthlyFromGross(gross, irpfRate))
                              ),
                            });
                          }}
                          min={150}
                          max={NUMERIC_LIMITS.incomeMax}
                          step={100}
                          unit="EUR"
                        />
                      </div>
                      <NumericInputField
                        label="IRPF"
                        value={irpfRate}
                        onChange={(pct) => {
                          setIrpfRate(pct);
                          onChange({
                            monthlyNetIncome: Math.max(
                              100,
                              Math.round(estimateNetMonthlyFromGross(grossMonthlyIncome, pct))
                            ),
                          });
                        }}
                        min={0}
                        max={55}
                        step={1}
                        unit="%"
                      />
                    </div>
                    <p className="text-[11px] text-[#52606D]">
                      Neto aplicado: {formatEUR(inputs.monthlyNetIncome)}/mes
                    </p>
                  </div>
                )}

                <NumericInputField
                  label="Deudas mensuales actuales"
                  value={inputs.existingMonthlyDebt}
                  onChange={(v) => onChange({ existingMonthlyDebt: v })}
                  min={0}
                  max={NUMERIC_LIMITS.debtMax}
                  step={25}
                  unit="EUR"
                />

                <NumericInputField
                  label="Financiación (LTV)"
                  value={inputs.financingPercentage}
                  onChange={(v) => onChange({ financingPercentage: v })}
                  min={1}
                  max={100}
                  step={1}
                  unit="%"
                  withSlider
                  sliderMin={50}
                  sliderMax={100}
                  sliderStep={1}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <NumericInputField
                    label="Límite DTI máx."
                    value={inputs.maxDtiRatio}
                    onChange={(v) => onChange({ maxDtiRatio: v })}
                    min={15}
                    max={50}
                    step={1}
                    unit="%"
                    isAssumption
                  />
                  <NumericInputField
                    label="% gastos compra"
                    value={inputs.estimatedExpenseRate}
                    onChange={(v) => onChange({ estimatedExpenseRate: v })}
                    min={0}
                    max={30}
                    step={0.25}
                    unit="%"
                    isAssumption
                  />
                </div>

                {/* Escenarios de estrés de tipos */}
                <div className="border-t border-[#EEF3F1] pt-4 space-y-2.5">
                  <p className="text-xs font-semibold text-[#334155]">
                    Si sube el tipo de interés
                  </p>
                  <div className="divide-y divide-[#EEF3F1] text-xs">
                    {[
                      { label: 'Actual', rate: inputs.annualInterestRate, data: result },
                      { label: '+1 % TIN', rate: Math.min(25, inputs.annualInterestRate + 1), data: stressPlus1 },
                      { label: '+2 % TIN', rate: Math.min(25, inputs.annualInterestRate + 2), data: stressPlus2 },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between py-2">
                        <span className="text-[#52606D]">
                          {row.label} ({formatPercentES(row.rate, 2)})
                        </span>
                        <span className="font-display font-bold text-[#0F172A] tabular-nums">
                          {formatEUR(row.data.monthlyPayment, 2)}/mes
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Soporta importes de hasta 100.000.000 € en vivienda, 250.000.000 € en ahorro y 5.000.000 €/mes en ingresos.
                  </p>
                </div>

                <div className="flex flex-wrap gap-4 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => onNavigate('gastos')}
                    className="font-semibold text-[#0D9468] hover:underline"
                  >
                    Impuestos por CC.AA.
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('analisis')}
                    className="font-semibold text-[#0D9468] hover:underline"
                  >
                    Análisis y test de estrés
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RESULTADO CLARO Y DIRECTO */}
        <div className="lg:col-span-7 space-y-6">
          {/* Cuota mensual protagonista + anillo DTI en tarjeta ejecutiva azul marino */}
          <section className="ft-navy-card p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#34D399]">
                  Cuota mensual estimada
                </p>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.035em] text-white tabular-nums leading-none">
                    {formatEUR(result.monthlyPayment, 2)}
                  </span>
                  <span className="text-sm font-medium text-white/65">/ mes</span>
                </div>
                <p className="flex items-start gap-2 text-sm text-white/80 pt-1 max-w-md leading-relaxed">
                  {isComfortable ? (
                    <CheckCircle2 className="h-4 w-4 text-[#34D399] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-[#FBBF24] shrink-0 mt-0.5" />
                  )}
                  <span>{plainVerdict}</span>
                </p>
              </div>

              {result.actualDtiRatio !== null && (
                <div className="shrink-0 flex sm:flex-col items-center gap-2">
                  <RadialProgressRing
                    percent={Math.min(100, (result.actualDtiRatio / 50) * 100)}
                    size={108}
                    strokeWidth={9}
                    label="Esfuerzo sobre ingresos"
                    valueText={`${Math.round(result.actualDtiRatio)}%`}
                    sublabel="ingresos"
                    variant="navy"
                    accentColor={result.isWithinIncomeLimit ? '#34D399' : '#FBBF24'}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-white/12 pt-5">
              <div>
                <p className="text-[11px] font-medium text-white/65">Ahorro necesario</p>
                <div className="mt-0.5 font-display text-xl font-bold text-white tabular-nums">
                  {formatEUR(result.totalCashNeeded)}
                </div>
              </div>
              <div>
                <p className="text-[11px] font-medium text-white/65">Importe a financiar</p>
                <div className="mt-0.5 font-display text-xl font-bold text-white tabular-nums">
                  {formatCompactEUR(result.loanAmount)}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[11px] font-medium text-white/65">% de tus ingresos</p>
                <div
                  className={`mt-0.5 font-display text-xl font-bold tabular-nums ${
                    result.isWithinIncomeLimit ? 'text-[#34D399]' : 'text-[#FBBF24]'
                  }`}
                >
                  {result.actualDtiRatio !== null
                    ? formatPercentES(result.actualDtiRatio, 1)
                    : '—'}
                </div>
              </div>
            </div>
          </section>

          {/* Gráfico simple de coste total + barra apilada proporcional */}
          <section className="rounded-2xl bg-white border border-[#E6ECE9] p-6 space-y-5 shadow-[0_14px_34px_-24px_rgba(11,27,43,0.12)]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Coste total durante {inputs.durationYears} años
              </h2>
              <span className="text-xs text-[#64748B] tabular-nums">
                Total devuelto:{' '}
                <strong className="text-[#0F172A]">{formatEUR(result.totalLoanCost)}</strong>
              </span>
            </div>

            <StackedCostBar
              segments={[
                { label: 'Entrada', amount: result.requiredDownPayment, color: '#0D9468' },
                { label: 'Gastos e impuestos', amount: result.estimatedPurchaseExpenses, color: '#F59E0B' },
                { label: 'Intereses', amount: result.totalInterestPaid, color: '#64748B' },
                { label: 'Capital', amount: result.loanAmount, color: '#0B1B2B' },
              ]}
              formatValue={formatCompactEUR}
            />

            <AmortizationChart
              schedule={result.yearlySchedule}
              stressSchedule={showAdvanced ? stressPlus2.yearlySchedule : undefined}
            />

            <div className="pt-3 border-t border-[#EEF3F1]">
              <BreakdownRow
                label="Entrada"
                value={formatEUR(result.requiredDownPayment)}
              />
              <BreakdownRow
                label="Gastos e impuestos estimados"
                value={formatEUR(result.estimatedPurchaseExpenses)}
              />
              <BreakdownRow
                label="Intereses totales de la hipoteca"
                value={formatEUR(result.totalInterestPaid)}
              />
              <BreakdownRow
                label="Precio máximo recomendable"
                value={formatEUR(result.maxAffordablePropertyOverall)}
                emphasis="positive"
              />
            </div>
          </section>

          {/* 1 acción siguiente */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#ECFBF5] via-[#F4FBF8] to-white border border-[#CBECE0] p-5">
            <div className="space-y-0.5">
              <p className="font-display text-sm font-bold text-[#0F172A]">
                {result.remainingSavings < 0
                  ? 'Calcula cómo reunir el ahorro que falta'
                  : 'Afina los impuestos de tu comunidad autónoma'}
              </p>
              <p className="text-xs text-[#52606D]">
                {result.remainingSavings < 0
                  ? 'Te llevamos este objetivo directamente al simulador de ahorro.'
                  : 'Sustituye el porcentaje estimado por ITP, IVA, AJD y notaría reales.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (result.remainingSavings < 0) {
                  onTransferCashNeedToSavings(Math.round(result.totalCashNeeded));
                  onNavigate('ahorro');
                } else {
                  onNavigate('gastos');
                }
              }}
              className="ft-btn-accent px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {result.remainingSavings < 0 ? 'Planificar ahorro' : 'Calcular gastos'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
