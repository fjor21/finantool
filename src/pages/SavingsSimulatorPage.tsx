import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Import,
  RotateCcw,
} from 'lucide-react';
import {
  AppRoute,
  SavingsInputs,
  calculateSavingsSimulation,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import { BreakdownRow, NumericInputField } from '../components/FormControls';
import { SavingsProgressionChart } from '../components/charts/FinancialCharts';

interface SavingsSimulatorPageProps {
  inputs: SavingsInputs;
  onChange: (patch: Partial<SavingsInputs>) => void;
  onReset: () => void;
  mortgageCashNeeded: number;
  onNavigate: (route: AppRoute) => void;
}

export const SavingsSimulatorPage: React.FC<SavingsSimulatorPageProps> = ({
  inputs,
  onChange,
  onReset,
  mortgageCashNeeded,
  onNavigate,
}) => {
  const result = calculateSavingsSimulation(inputs);

  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const minYearMonth = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}`;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Simulador de ahorro · Capitalización mensual compuesta
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            ¿Cuánto tardarás en reunir la entrada?
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Proyecta el crecimiento de tus ahorros actuales mes a mes, visualiza el impacto de
            la rentabilidad y calcula cuánto necesitas ahorrar cada mes para llegar a una fecha concreta.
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
        {/* Columna izquierda: Inputs */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                1. Parámetros de tu plan de ahorro
              </h2>
            </div>

            <NumericInputField
              label="Ahorro actual disponible"
              value={inputs.currentSavings}
              onChange={(v) => onChange({ currentSavings: v })}
              min={0}
              max={2000000}
              step={500}
              unit="EUR"
              helper="Capital inicial destinado a la compra de tu vivienda."
            />

            <NumericInputField
              label="Ahorro mensual constante"
              value={inputs.monthlySavings}
              onChange={(v) => onChange({ monthlySavings: v })}
              min={0}
              max={50000}
              step={50}
              unit="EUR"
              withSlider
              sliderMin={100}
              sliderMax={4000}
              sliderStep={50}
            />

            <NumericInputField
              label="Rentabilidad anual estimada"
              value={inputs.annualInterestRate}
              onChange={(v) => onChange({ annualInterestRate: v })}
              min={0}
              max={15}
              step={0.1}
              unit="%"
              isAssumption
              helper="Rendimiento bruto anual estimado en cuenta remunerada o letras del Tesoro (capitalización mensual)."
            />

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <NumericInputField
                label="Importe objetivo a reunir"
                value={inputs.targetAmount}
                onChange={(v) => onChange({ targetAmount: v })}
                min={1000}
                max={3000000}
                step={1000}
                unit="EUR"
              />

              {mortgageCashNeeded > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({ targetAmount: Math.round(mortgageCashNeeded) })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline"
                >
                  <Import className="h-3.5 w-3.5" />
                  Importar efectivo necesario de mi hipoteca ({formatEUR(mortgageCashNeeded)})
                </button>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-slate-50/80 p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                2. Planificación por fecha objetivo
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Calcula el ahorro mensual exacto para comprar en una fecha concreta
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="target-date-input"
                className="flex items-center gap-2 text-sm font-medium text-[#0B1B32]"
              >
                <Calendar className="h-4 w-4 text-slate-500" />
                Fecha deseada de compra (mes y año)
              </label>
              <input
                id="target-date-input"
                type="month"
                min={minYearMonth}
                value={inputs.targetDate}
                onChange={(e) => onChange({ targetDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
              />
              <p className="text-xs text-slate-500">
                Horizonte seleccionado: {formatMonthsDuration(result.monthsUntilSelectedDate)}.
              </p>
            </div>
          </section>
        </div>

        {/* Columna derecha: Resultados y gráfico */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl bg-[#0B1B32] text-white p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-white/10 pb-6">
              <div>
                <p className="text-xs text-slate-300">
                  Tiempo estimado para alcanzar {formatEUR(inputs.targetAmount)}
                </p>
                <div className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  {result.targetAlreadyReached
                    ? 'Objetivo cubierto'
                    : result.monthsToTarget !== null
                      ? formatMonthsDuration(result.monthsToTarget)
                      : 'No alcanzable'}
                </div>
                <p className="mt-1 text-xs text-emerald-300 font-medium">
                  {result.estimatedCompletionLabel}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-300">
                  Ahorro mensual necesario para tu fecha objetivo
                </p>
                <div className="mt-1 font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {formatEUR(result.requiredMonthlySavingsForDate, 0)}
                  <span className="text-sm font-sans font-normal text-slate-300">
                    {' '}
                    / mes
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {result.monthlyDeltaForDate <= 0 ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      Tu ritmo actual cubre la fecha objetivo
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Faltan {formatEUR(result.monthlyDeltaForDate, 0)}/mes respecto a tu ritmo actual
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-slate-300">Ahorro proyectado en fecha elegida</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {formatEUR(result.projectedBalanceAtSelectedDate)}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-slate-300">Aportaciones propias al objetivo</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {result.isReachable
                    ? formatEUR(result.projectedContributionsAtTarget)
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-slate-300">Intereses compuestos generados</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-300">
                  {result.isReachable
                    ? `+${formatEUR(result.projectedInterestAtTarget)}`
                    : '—'}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Curva de progresión de ahorro
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa entre tu saldo total acumulado (con rentabilidad del{' '}
                {formatPercentES(inputs.annualInterestRate, 2)}) y tus aportaciones directas
              </p>
            </div>

            <SavingsProgressionChart
              series={result.series}
              targetAmount={inputs.targetAmount}
              selectedDateMonths={result.monthsUntilSelectedDate}
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0B1B32]">
              Resumen comparativo de tu objetivo
            </h3>
            <BreakdownRow
              label="Capital inicial disponible"
              value={formatEUR(inputs.currentSavings)}
            />
            <BreakdownRow
              label="Restante por acumular hasta el objetivo"
              value={formatEUR(Math.max(0, inputs.targetAmount - inputs.currentSavings))}
            />
            <BreakdownRow
              label="Tu ritmo actual de ahorro mensual"
              value={`${formatEUR(inputs.monthlySavings)} / mes`}
            />
            <BreakdownRow
              label={`Ritmo necesario para ${formatMonthsDuration(result.monthsUntilSelectedDate)}`}
              value={`${formatEUR(result.requiredMonthlySavingsForDate)} / mes`}
              emphasis={result.monthlyDeltaForDate <= 0 ? 'positive' : 'warning'}
            />
            <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
              <strong className="text-[#0B1B32]">Cómo leer esta proyección:</strong> la línea
              verde incluye el interés compuesto generado mes a mes sobre tu saldo acumulado,
              mientras que la línea discontinua refleja únicamente el dinero que apartas de tu
              bolsillo. La diferencia entre ambas es el efecto de la rentabilidad.
            </p>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-5">
            <span className="text-xs text-slate-600">
              Revisa todos tus cálculos consolidados y descarga tu informe en PDF.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('resumen')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap"
            >
              04. Ver resumen unificado e informe
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
