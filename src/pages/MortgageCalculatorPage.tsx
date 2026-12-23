import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import {
  AppRoute,
  MortgageInputs,
  calculateMortgageAffordability,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import { BreakdownRow, NumericInputField } from '../components/FormControls';
import { AmortizationChart } from '../components/charts/FinancialCharts';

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
  const result = calculateMortgageAffordability(inputs);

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
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Calculadora hipotecaria · Sistema de amortización francés
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Capacidad hipotecaria y efectivo necesario
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Calcula la cuota mensual estimada, tu hipoteca máxima según tu ratio de
            endeudamiento y la liquidez total que necesitas tener ahorrada antes de firmar.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0B1B32] transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restablecer ejemplo
        </button>
      </div>

      {!result.isValid && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 space-y-1"
        >
          <div className="font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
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
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                1. Tu situación financiera y vivienda objetivo
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Datos personales introducidos por ti (guardados en tu navegador)
              </p>
            </div>

            <NumericInputField
              label="Ingresos netos mensuales del hogar"
              value={inputs.monthlyNetIncome}
              onChange={(v) => onChange({ monthlyNetIncome: v })}
              min={100}
              max={50000}
              step={50}
              unit="EUR"
              helper="Suma de nóminas o ingresos netos recurrentes al mes."
            />

            <NumericInputField
              label="Cuotas de deudas mensuales actuales"
              value={inputs.existingMonthlyDebt}
              onChange={(v) => onChange({ existingMonthlyDebt: v })}
              min={0}
              max={20000}
              step={25}
              unit="EUR"
              helper="Préstamos coche, personales o tarjetas aplazadas."
            />

            <NumericInputField
              label="Ahorros disponibles para la compra"
              value={inputs.availableSavings}
              onChange={(v) => onChange({ availableSavings: v })}
              min={0}
              max={2000000}
              step={1000}
              unit="EUR"
              helper="Liquidez total destinada a entrada + impuestos y gastos."
            />

            <div className="pt-2 border-t border-slate-100 space-y-5">
              <NumericInputField
                label="Precio de compra de la vivienda"
                value={inputs.propertyPrice}
                onChange={(v) => onChange({ propertyPrice: v })}
                min={20000}
                max={3000000}
                step={5000}
                unit="EUR"
                withSlider
                sliderMin={60000}
                sliderMax={650000}
                sliderStep={5000}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumericInputField
                  label="Tipo de interés anual"
                  value={inputs.annualInterestRate}
                  onChange={(v) => onChange({ annualInterestRate: v })}
                  min={0}
                  max={15}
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
          <section className="rounded-xl border border-slate-200 bg-slate-50/80 p-6 space-y-5">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                2. Supuestos de cálculo configurables
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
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
              max={20}
              step={0.25}
              unit="%"
              isAssumption
              helper="Puedes afinarlo con tu comunidad autónoma en la calculadora de gastos de compra."
            />

            <button
              type="button"
              onClick={() => onNavigate('gastos')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline"
            >
              Calcular gastos detallados por comunidad autónoma
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        </div>

        {/* Columna derecha: Resultados calculados */}
        <div className="lg:col-span-7 space-y-6">
          {/* Tarjeta principal de resumen */}
          <section className="rounded-xl bg-[#0B1B32] text-white p-6 sm:p-8 space-y-6">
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
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium">
                  {result.isWithinIncomeLimit ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300">
                        Viable por ingresos
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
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

              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium">
                  {result.isWithinSavingsLimit ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300">
                        Ahorros suficientes
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                      <span className="text-red-300">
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
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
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

            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Liquidez necesaria upfront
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
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 flex">
                  <div
                    className="h-full bg-[#0B1B32]"
                    style={{ width: `${downPaymentPct}%` }}
                  />
                  <div
                    className="h-full bg-[#0E7C5B]"
                    style={{ width: `${expensesPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Entrada ({formatPercentES(downPaymentPct, 0)})</span>
                  <span>Gastos ({formatPercentES(expensesPct, 0)})</span>
                </div>
              </div>
            </section>
          </div>

          {/* CTA hacia simulador de ahorro */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
                {result.remainingSavings < 0
                  ? `Te faltan ${formatEUR(Math.abs(result.remainingSavings))} para cubrir la entrada y los gastos`
                  : `Objetivo total de liquidez: ${formatEUR(result.totalCashNeeded)}`}
              </h3>
              <p className="text-xs text-slate-600">
                Lleva este importe objetivo al simulador de ahorro para calcular en cuántos meses lo conseguirás.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onTransferCashNeedToSavings(Math.round(result.totalCashNeeded));
                onNavigate('ahorro');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap shrink-0"
            >
              Simular plazo de ahorro
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>

          {/* Gráfico y coste total del préstamo */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                  Evolución anual de capital e intereses
                </h3>
                <p className="text-xs text-slate-500">
                  Proyección orientativa bajo tipo constante durante {inputs.durationYears} años
                </p>
              </div>
              <div className="text-left sm:text-right text-xs text-slate-600">
                <div>
                  Intereses totales estimados:{' '}
                  <span className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                    {formatEUR(result.totalInterestPaid)}
                  </span>
                </div>
                <div>
                  Total devuelto al banco:{' '}
                  <span className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                    {formatEUR(result.totalLoanCost)}
                  </span>
                </div>
              </div>
            </div>

            <AmortizationChart schedule={result.yearlySchedule} />
            <p className="text-xs text-slate-500 leading-relaxed border-t border-slate-100 pt-3">
              <strong className="text-[#0B1B32]">Cómo leer estos resultados:</strong> bajo el
              sistema de amortización francés, la cuota mensual se mantiene fija si el tipo no
              varía, pero en los primeros años pagas una mayor proporción de intereses. El
              presupuesto máximo equilibrado refleja el límite más restrictivo entre tu capacidad
              de pago mensual (DTI) y tu ahorro disponible para la entrada y los gastos.
            </p>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-5">
            <span className="text-xs text-slate-600">
              Siguiente paso recomendado: afina los impuestos según tu comunidad autónoma.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('gastos')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap"
              >
                02. Calcular gastos de compra
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
