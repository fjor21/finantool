import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
} from 'lucide-react';
import {
  AppRoute,
  MortgageInputs,
  NUMERIC_LIMITS,
  calculateMortgageAffordability,
  estimateNetMonthlyFromGross,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import { BreakdownRow, NumericInputField } from '../components/FormControls';
import { AmortizationChart } from '../components/charts/FinancialCharts';
import { PremiumUpgradeCallout } from '../components/PremiumUpgradeCallout';
import { PageHeader } from '../components/ui/FinanToolUI';

interface MortgageCalculatorPageProps {
  inputs: MortgageInputs;
  onChange: (patch: Partial<MortgageInputs>) => void;
  onReset: () => void;
  onNavigate: (route: AppRoute) => void;
  onTransferCashNeedToSavings: (cashNeeded: number) => void;
}

export const MortgageCalculatorPage: React.FC<MortgageCalculatorPageProps> = ({
  inputs,
  onChange,
  onReset,
  onNavigate,
  onTransferCashNeedToSavings,
}) => {
  const [guidedMode, setGuidedMode] = useState(false);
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

  const downPaymentPct =
    result.totalCashNeeded > 0
      ? (result.requiredDownPayment / result.totalCashNeeded) * 100
      : 0;
  const expensesPct =
    result.totalCashNeeded > 0
      ? (result.estimatedPurchaseExpenses / result.totalCashNeeded) * 100
      : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      <PageHeader
        kicker="Calculadora hipotecaria · Sistema de amortización francés"
        title="Capacidad hipotecaria y efectivo necesario"
        description="Calcula la cuota mensual estimada, tu hipoteca máxima según tu ratio de endeudamiento y la liquidez total que necesitas tener ahorrada antes de firmar."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGuidedMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] ${
                guidedMode
                  ? 'bg-[#0C192C] text-white'
                  : 'bg-[#F2F4F7] text-[#0C192C] hover:bg-[#EAECF0]'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {guidedMode ? 'Ocultar guía principiante' : 'Modo guiado'}
            </button>
            <button
              type="button"
              onClick={onReset}
              className="ft-btn-secondary px-4 py-2 text-xs min-h-[38px]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restablecer ejemplo
            </button>
          </div>
        }
      />

      {guidedMode && (
        <div className="ft-panel overflow-hidden border-[#BCE3D6]">
          <div className="px-5 py-3 bg-[#EEF8F4] border-b border-[#BCE3D6] font-semibold text-xs sm:text-sm flex items-center gap-2 text-[#0A7B59]">
            <HelpCircle className="h-4 w-4 shrink-0" />
            Guía rápida para entender tu hipoteca paso a paso
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF] text-xs text-[#596579]">
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">1. Cuota mensual (DTI)</p>
              <p className="leading-relaxed">
                El banco comprueba que tu cuota no supere el 30 %–35 % de tus ingresos netos mensuales para garantizar margen cómodo.
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">2. Entrada (LTV)</p>
              <p className="leading-relaxed">
                En España los bancos suelen prestar hasta el 80 % del valor de compra. El 20 % restante más ~10 % de gastos debes aportarlo ahorrado.
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">3. Sistema francés</p>
              <p className="leading-relaxed">
                Las cuotas son constantes: al principio pagas más intereses y menos capital; al final, amortizas mayor parte de capital.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="ft-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#475467]">
        <span>
          ¿Quieres comprobar si resistirías subidas de tipos (+1/+2/+3 %), caída de ingresos o un gasto imprevisto?
        </span>
        <button
          type="button"
          onClick={() => onNavigate('analisis')}
          className="inline-flex items-center gap-1 self-start sm:self-auto font-semibold text-[#0C7A59] hover:underline whitespace-nowrap shrink-0"
        >
          Abrir preparación y test de estrés
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {!result.isValid && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5C2C0] bg-[#FEF3F2] px-5 py-4 text-sm text-[#912018] space-y-1"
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
        {/* Columna izquierda: Datos del usuario + Supuestos */}
        <div className="lg:col-span-5 space-y-6">
          <section className="ft-card p-6 space-y-5">
            <div className="border-b border-[#EAECF0] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0C192C]">
                1. Tu situación financiera y vivienda objetivo
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Datos personales introducidos por ti (guardados en tu navegador)
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#344054]">Titularidad e ingreso</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex rounded-lg bg-[#F2F4F7] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setHolders(1)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        holders === 1
                          ? 'bg-white text-[#0A1628] shadow-xs font-semibold'
                          : 'text-[#667085] hover:text-[#0A1628]'
                      }`}
                    >
                      1 titular
                    </button>
                    <button
                      type="button"
                      onClick={() => setHolders(2)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        holders === 2
                          ? 'bg-white text-[#0A1628] shadow-xs font-semibold'
                          : 'text-[#667085] hover:text-[#0A1628]'
                      }`}
                    >
                      2 titulares
                    </button>
                  </div>
                  <div className="inline-flex rounded-lg bg-[#F2F4F7] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setIncomeInputMode('net')}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        incomeInputMode === 'net'
                          ? 'bg-white text-[#0A1628] shadow-xs font-semibold'
                          : 'text-[#667085] hover:text-[#0A1628]'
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
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        incomeInputMode === 'gross'
                          ? 'bg-white text-[#0A1628] shadow-xs font-semibold'
                          : 'text-[#667085] hover:text-[#0A1628]'
                      }`}
                    >
                      Brutos
                    </button>
                  </div>
                </div>
              </div>

              {incomeInputMode === 'net' ? (
                <NumericInputField
                  label={
                    holders === 2
                      ? 'Ingresos netos mensuales conjuntos (2 titulares)'
                      : 'Ingresos netos mensuales del hogar'
                  }
                  value={inputs.monthlyNetIncome}
                  onChange={(v) => onChange({ monthlyNetIncome: v })}
                  min={100}
                  max={NUMERIC_LIMITS.incomeMax}
                  step={50}
                  unit="EUR"
                  helper={
                    holders === 2
                      ? 'Suma de nóminas netas mensuales de ambos titulares (hasta 5.000.000 €/mes).'
                      : 'Nómina o ingresos netos recurrentes al mes (hasta 5.000.000 €/mes).'
                  }
                />
              ) : (
                <div className="space-y-3 rounded-lg border border-[#EAECEF] bg-[#FAFBFC] p-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <NumericInputField
                        label={
                          holders === 2
                            ? 'Ingresos brutos mensuales (2 titulares)'
                            : 'Ingresos brutos mensuales'
                        }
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
                      label="Retención est."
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
                  <p className="text-[11px] text-[#596579]">
                    Neto equivalente usado en el cálculo:{' '}
                    <strong className="font-mono text-[#0A1628] tabular-nums">
                      {formatEUR(inputs.monthlyNetIncome)}/mes
                    </strong>
                    .
                  </p>
                </div>
              )}
            </div>

            <NumericInputField
              label="Cuotas de deudas mensuales actuales"
              value={inputs.existingMonthlyDebt}
              onChange={(v) => onChange({ existingMonthlyDebt: v })}
              min={0}
              max={NUMERIC_LIMITS.debtMax}
              step={25}
              unit="EUR"
              helper="Préstamos coche, personales o tarjetas aplazadas."
            />

            <NumericInputField
              label="Ahorros disponibles para la compra"
              value={inputs.availableSavings}
              onChange={(v) => onChange({ availableSavings: v })}
              min={0}
              max={NUMERIC_LIMITS.savingsMax}
              step={1000}
              unit="EUR"
              helper="Liquidez total destinada a entrada + impuestos y gastos (sin tope artificial)."
            />

            <div className="pt-3 border-t border-[#EAECF0] space-y-4">
              <div className="space-y-2">
                <NumericInputField
                  label="Precio de compra de la vivienda"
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
                  helper="Introduce libremente cualquier importe desde 20.000 € hasta 100.000.000 €."
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#667085] mr-1">Escenarios rápidos:</span>
                  {[
                    { label: '120 k€', price: 120_000 },
                    { label: '350 k€', price: 350_000 },
                    { label: '650 k€', price: 650_000 },
                    { label: '1,5 M€', price: 1_500_000 },
                    { label: '7 M€', price: 7_000_000 },
                  ].map((preset) => (
                    <button
                      key={preset.price}
                      type="button"
                      onClick={() => onChange({ propertyPrice: preset.price })}
                      className={`rounded-md border px-2 py-1 text-[11px] font-mono tabular-nums transition-colors ${
                        inputs.propertyPrice === preset.price
                          ? 'border-[#0A1628] bg-[#0A1628] text-white'
                          : 'border-[#E4E7EC] bg-[#FAFBFC] text-[#344054] hover:border-[#0A1628]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumericInputField
                  label="Tipo de interés anual"
                  value={inputs.annualInterestRate}
                  onChange={(v) => onChange({ annualInterestRate: v })}
                  min={0}
                  max={25}
                  step={0.05}
                  unit="%"
                />
                <NumericInputField
                  label="Plazo de la hipoteca"
                  value={inputs.durationYears}
                  onChange={(v) => onChange({ durationYears: v })}
                  min={1}
                  max={40}
                  step={1}
                  unit="años"
                />
              </div>

              <NumericInputField
                label="Porcentaje de financiación"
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
                helper="En España lo habitual es financiar hasta el 80 % del menor valor entre compra y tasación."
              />
            </div>
          </section>

          {/* Supuestos configurables claramente separados */}
          <section className="ft-card-subtle p-6 space-y-5">
            <div className="border-b border-[#E4E7EC] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0C192C]">
                2. Supuestos de cálculo configurables
              </h2>
              <p className="text-xs text-[#475467] mt-0.5">
                Parámetros orientativos que puedes ajustar libremente
              </p>
            </div>

            <NumericInputField
              label="Ratio máximo de endeudamiento"
              value={inputs.maxDtiRatio}
              onChange={(v) => onChange({ maxDtiRatio: v })}
              min={15}
              max={50}
              step={1}
              unit="%"
              isAssumption
              withSlider
              sliderMin={25}
              sliderMax={45}
              sliderStep={1}
              helper="Criterio prudencial habitual: entre el 30 % y el 35 % de tus ingresos netos mensuales."
            />

            <NumericInputField
              label="Porcentaje estimado de gastos e impuestos"
              value={inputs.estimatedExpenseRate}
              onChange={(v) => onChange({ estimatedExpenseRate: v })}
              min={0}
              max={30}
              step={0.25}
              unit="%"
              isAssumption
              helper="Puedes afinarlo con tu comunidad autónoma en la calculadora de gastos de compra."
            />

            <button
              type="button"
              onClick={() => onNavigate('gastos')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline"
            >
              Calcular gastos detallados por comunidad autónoma
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        </div>

        {/* Columna derecha: Resultados calculados */}
        <div className="lg:col-span-7 space-y-6">
          {/* Tarjeta principal de resumen */}
          <section className="ft-card-dark p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-white/10 pb-6">
              <div>
                <p className="text-xs text-slate-300">
                  Cuota mensual estimada · Hipoteca de {formatEUR(result.loanAmount)}
                </p>
                <div className="mt-1 font-mono text-3xl sm:text-4xl font-semibold tabular-nums tracking-tight">
                  {formatEUR(result.monthlyPayment, 2)}
                  <span className="text-sm font-sans font-normal text-slate-300">
                    {' '}
                    / mes
                  </span>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-300">Endeudamiento resultante</p>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                  {result.actualDtiRatio !== null
                    ? formatPercentES(result.actualDtiRatio, 1)
                    : '—'}
                </div>
                <p className="text-xs text-slate-300">
                  Límite configurado: {formatPercentES(inputs.maxDtiRatio, 0)}
                </p>
              </div>
            </div>

            {/* Indicadores claros de viabilidad (color + texto explícito + icono) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg bg-white/[0.05] border border-white/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium">
                  {result.isWithinIncomeLimit ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#6FE3B9] shrink-0" />
                      <span className="text-[#6FE3B9]">
                        Viable por ingresos
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0" />
                      <span className="text-amber-300">
                        Supera el ratio de endeudamiento
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Cuota máxima con tu límite:{' '}
                  <span className="font-mono tabular-nums text-white font-medium">
                    {formatEUR(result.maxAffordableMonthlyPayment, 2)}/mes
                  </span>
                </p>
              </div>

              <div className="rounded-lg bg-white/[0.05] border border-white/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium">
                  {result.isWithinSavingsLimit ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#6FE3B9] shrink-0" />
                      <span className="text-[#6FE3B9]">
                        Ahorros suficientes
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-rose-300 shrink-0" />
                      <span className="text-rose-300">
                        Falta ahorro inicial
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {result.remainingSavings >= 0
                    ? 'Colchón tras la compra: '
                    : 'Déficit de liquidez: '}
                  <span className="font-mono tabular-nums text-white font-medium">
                    {formatEUR(Math.abs(result.remainingSavings))}
                  </span>
                </p>
              </div>
            </div>
          </section>

          {/* Desglose de capacidad y liquidez */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="ft-card p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#0C192C]">
                Capacidad máxima de compra
              </h3>
              <div>
                <BreakdownRow
                  label="Hipoteca máxima (según ingresos)"
                  sublabel={`Basado en un límite del ${formatPercentES(inputs.maxDtiRatio, 0)} DTI`}
                  value={formatEUR(result.maxAffordableMortgage)}
                  emphasis="strong"
                />
                <BreakdownRow
                  label="Vivienda máxima por ingresos"
                  sublabel={`Financiando el ${formatPercentES(inputs.financingPercentage, 0)}`}
                  value={formatEUR(result.maxAffordablePropertyByIncome)}
                />
                <BreakdownRow
                  label="Vivienda máxima por ahorros"
                  sublabel="Limitada por entrada + gastos estimados"
                  value={
                    result.maxAffordablePropertyBySavings !== null
                      ? formatEUR(result.maxAffordablePropertyBySavings)
                      : 'Sin límite por ahorro'
                  }
                />
                <BreakdownRow
                  label="Presupuesto máximo equilibrado"
                  sublabel="El menor límite entre ingresos y ahorros"
                  value={formatEUR(result.maxAffordablePropertyOverall)}
                  emphasis="positive"
                />
              </div>
            </section>

            <section className="ft-card p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#0C192C]">
                Liquidez necesaria al contado
              </h3>
              <div>
                <BreakdownRow
                  label="Entrada necesaria"
                  sublabel={`${formatPercentES(100 - inputs.financingPercentage, 0)} no financiado`}
                  value={formatEUR(result.requiredDownPayment)}
                />
                <BreakdownRow
                  label="Gastos estimados de compra"
                  sublabel={`${formatPercentES(inputs.estimatedExpenseRate, 2)} supuesto sobre precio`}
                  value={formatEUR(result.estimatedPurchaseExpenses)}
                />
                <BreakdownRow
                  label="Efectivo total necesario"
                  value={formatEUR(result.totalCashNeeded)}
                  emphasis="strong"
                />
                <BreakdownRow
                  label={
                    result.remainingSavings >= 0
                      ? 'Ahorro restante tras la compra'
                      : 'Ahorro adicional que necesitas'
                  }
                  value={
                    result.remainingSavings >= 0
                      ? formatEUR(result.remainingSavings)
                      : `−${formatEUR(Math.abs(result.remainingSavings))}`
                  }
                  emphasis={
                    result.remainingSavings >= 0 ? 'positive' : 'negative'
                  }
                />
              </div>

              {/* Barra visual de composición del efectivo */}
              <div className="pt-2 space-y-2">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAECF0] flex">
                  <div
                    className="h-full bg-[#0C192C]"
                    style={{ width: `${downPaymentPct}%` }}
                  />
                  <div
                    className="h-full bg-[#0C7A59]"
                    style={{ width: `${expensesPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#667085]">
                  <span>Entrada ({formatPercentES(downPaymentPct, 0)})</span>
                  <span>Gastos ({formatPercentES(expensesPct, 0)})</span>
                </div>
              </div>
            </section>
          </div>

          {/* CTA hacia simulador de ahorro */}
          <section className="ft-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-[#0C192C]">
                {result.remainingSavings < 0
                  ? `Te faltan ${formatEUR(Math.abs(result.remainingSavings))} para cubrir la entrada y los gastos`
                  : `Objetivo total de liquidez: ${formatEUR(result.totalCashNeeded)}`}
              </h3>
              <p className="text-xs text-[#475467]">
                Lleva este importe objetivo al simulador de ahorro para calcular en cuántos meses lo conseguirás.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onTransferCashNeedToSavings(Math.round(result.totalCashNeeded));
                onNavigate('ahorro');
              }}
              className="ft-btn-accent px-4 py-2.5 text-xs min-h-[40px]"
            >
              Simular plazo de ahorro
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>

          {/* Prueba de sensibilidad ante subidas de tipos */}
          <section className="ft-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECEF]">
              <h3 className="font-display text-base font-semibold text-[#0A1628]">
                Sensibilidad ante subidas de tipos de interés
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Comprueba cómo cambiaría tu cuota mensual y esfuerzo DTI si el interés fuera superior (clave en hipotecas variables o mixtas).
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF]">
              {[
                { label: 'Escenario actual', rate: inputs.annualInterestRate, data: result },
                { label: '+1,00 % de interés', rate: Math.min(25, inputs.annualInterestRate + 1), data: stressPlus1 },
                { label: '+2,00 % de interés', rate: Math.min(25, inputs.annualInterestRate + 2), data: stressPlus2 },
              ].map((item) => {
                const delta = item.data.monthlyPayment - result.monthlyPayment;
                return (
                  <div key={item.label} className="p-5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-[#475467]">{item.label}</span>
                      <span className="font-mono text-[#667085] tabular-nums">
                        {formatPercentES(item.rate, 2)}
                      </span>
                    </div>
                    <div className="font-mono text-xl font-bold text-[#0A1628] tabular-nums">
                      {formatEUR(item.data.monthlyPayment, 2)}
                      <span className="text-xs font-sans font-normal text-[#667085]">/mes</span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-[#F1F3F6]">
                      <span
                        className={
                          item.data.isWithinIncomeLimit
                            ? 'text-[#0A7B59] font-semibold'
                            : 'text-[#B54708] font-semibold'
                        }
                      >
                        DTI:{' '}
                        {item.data.actualDtiRatio !== null
                          ? formatPercentES(item.data.actualDtiRatio, 1)
                          : '—'}
                      </span>
                      {delta > 0.5 && (
                        <span className="font-mono text-[#B54708] tabular-nums">
                          +{formatEUR(delta, 0)}/mes
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Gráfico y coste total del préstamo */}
          <section className="ft-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EAECF0] pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#0C192C]">
                  Evolución anual de capital e intereses
                </h3>
                <p className="text-xs text-[#667085]">
                  Proyección orientativa bajo tipo constante durante {inputs.durationYears} años
                </p>
              </div>
              <div className="text-left sm:text-right text-xs text-[#475467]">
                <div>
                  Intereses totales estimados:{' '}
                  <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                    {formatEUR(result.totalInterestPaid)}
                  </span>
                </div>
                <div>
                  Total devuelto al banco:{' '}
                  <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                    {formatEUR(result.totalLoanCost)}
                  </span>
                </div>
              </div>
            </div>

            <AmortizationChart schedule={result.yearlySchedule} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#475467] leading-relaxed border-t border-[#EAECF0] pt-4">
              <p>
                <strong className="text-[#0C192C]">Sistema francés y TIN vs. TAE:</strong> la cuota
                usa el tipo nominal (TIN) y se mantiene constante si el interés no cambia. La TAE
                bancaria incluye además comisiones y costes vinculados.
              </p>
              <p>
                <strong className="text-[#0C192C]">Regla del 80 % (LTV) y DTI:</strong> en España
                los bancos suelen limitar el préstamo al 80 % del menor valor entre precio de compra
                y tasación, y la cuota total de deudas en torno al 30 %–35 % de ingresos netos.
              </p>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 ft-card-subtle p-5">
            <span className="text-xs text-[#475467]">
              Siguiente paso recomendado: afina los impuestos según tu comunidad autónoma.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('gastos')}
                className="ft-btn-primary px-4 py-2.5 text-xs min-h-[40px]"
              >
                02. Calcular gastos de compra
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <PremiumUpgradeCallout
            onNavigate={onNavigate}
            contextLabel="¿Quieres comparar varias viviendas o analizar ofertas bancarias en paralelo?"
          />
        </div>
      </div>
    </div>
  );
};
