import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  HelpCircle,
  Import,
  RotateCcw,
} from 'lucide-react';
import {
  AppRoute,
  NUMERIC_LIMITS,
  SavingsInputs,
  calculateSavingsSimulation,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import { BreakdownRow, NumericInputField } from '../components/FormControls';
import { SavingsProgressionChart } from '../components/charts/FinancialCharts';
import { PageHeader } from '../components/ui/FinanToolUI';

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
  const [guidedMode, setGuidedMode] = useState(false);
  const result = calculateSavingsSimulation(inputs);

  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const minYearMonth = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}`;

  const milestones = [25, 50, 75, 100].map((pct) => {
    const threshold = (inputs.targetAmount * pct) / 100;
    const reached = inputs.currentSavings >= threshold;
    const point = result.series.find((pt) => pt.totalBalance >= threshold) ?? null;
    return {
      pct,
      threshold,
      reached,
      month: reached ? 0 : point?.month ?? null,
      label: reached ? 'Alcanzado' : point?.label ?? 'Fuera de horizonte',
    };
  });

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      <PageHeader
        kicker="Simulador de ahorro · Capitalización mensual compuesta"
        title="¿Cuánto tardarás en reunir la entrada?"
        description="Proyecta el crecimiento de tus ahorros actuales mes a mes, visualiza el impacto de la rentabilidad y calcula cuánto necesitas ahorrar cada mes para llegar a una fecha concreta."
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
              {guidedMode ? 'Ocultar guía' : 'Modo guiado'}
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
            ¿Cómo funciona la capitalización y el ahorro para tu vivienda?
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF] text-xs text-[#596579]">
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">1. Interés compuesto</p>
              <p className="leading-relaxed">
                Tus ahorros acumulados generan rentabilidad mes a mes (cuentas remuneradas o letras), acelerando la fecha objetivo.
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">2. Aporte constante</p>
              <p className="leading-relaxed">
                Apartar una cantidad fija mensual es el motor principal para reunir la entrada y los gastos notariales sin sobresaltos.
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">3. Hitos intermedios</p>
              <p className="leading-relaxed">
                Divide tu objetivo en cuartos (25 %, 50 %, 75 %) para seguir tu disciplina financiera en el camino a la firma.
              </p>
            </div>
          </div>
        </div>
      )}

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
        {/* Columna izquierda: Inputs */}
        <div className="lg:col-span-5 space-y-6">
          <section className="ft-card p-6 space-y-5">
            <div className="border-b border-[#EAECF0] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0C192C]">
                1. Parámetros de tu plan de ahorro
              </h2>
            </div>

            <NumericInputField
              label="Ahorro actual disponible"
              value={inputs.currentSavings}
              onChange={(v) => onChange({ currentSavings: v })}
              min={0}
              max={NUMERIC_LIMITS.savingsMax}
              step={500}
              unit="EUR"
              helper="Capital inicial destinado a la compra de tu vivienda (hasta 250.000.000 €)."
            />

            <NumericInputField
              label="Ahorro mensual constante"
              value={inputs.monthlySavings}
              onChange={(v) => onChange({ monthlySavings: v })}
              min={0}
              max={NUMERIC_LIMITS.incomeMax}
              step={50}
              unit="EUR"
              withSlider
              sliderMin={100}
              sliderMax={10000}
              sliderStep={50}
              helper="Puedes escribir cualquier capacidad mensual hasta 5.000.000 €/mes."
            />

            <NumericInputField
              label="Rentabilidad anual estimada"
              value={inputs.annualInterestRate}
              onChange={(v) => onChange({ annualInterestRate: v })}
              min={0}
              max={25}
              step={0.1}
              unit="%"
              isAssumption
              helper="Rendimiento bruto anual estimado en cuenta remunerada o letras del Tesoro (capitalización mensual)."
            />

            <div className="pt-3 border-t border-[#EAECF0] space-y-3">
              <NumericInputField
                label="Importe objetivo a reunir"
                value={inputs.targetAmount}
                onChange={(v) => onChange({ targetAmount: v })}
                min={1000}
                max={NUMERIC_LIMITS.propertyPriceMax}
                step={1000}
                unit="EUR"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#667085] mr-1">Objetivos típicos:</span>
                {[
                  { label: '60 k€', amount: 60_000 },
                  { label: '180 k€', amount: 180_000 },
                  { label: '450 k€', amount: 450_000 },
                  { label: '2,1 M€', amount: 2_100_000 },
                ].map((preset) => (
                  <button
                    key={preset.amount}
                    type="button"
                    onClick={() => onChange({ targetAmount: preset.amount })}
                    className={`rounded-md border px-2 py-1 text-[11px] font-mono tabular-nums transition-colors ${
                      inputs.targetAmount === preset.amount
                        ? 'border-[#0A1628] bg-[#0A1628] text-white'
                        : 'border-[#E4E7EC] bg-[#FAFBFC] text-[#344054] hover:border-[#0A1628]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {mortgageCashNeeded > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({ targetAmount: Math.round(mortgageCashNeeded) })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline"
                >
                  <Import className="h-3.5 w-3.5" />
                  Importar efectivo necesario de mi hipoteca ({formatEUR(mortgageCashNeeded)})
                </button>
              )}
            </div>
          </section>

          <section className="ft-card-subtle p-6 space-y-4">
            <div className="border-b border-[#E4E7EC] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0C192C]">
                2. Planificación por fecha objetivo
              </h2>
              <p className="text-xs text-[#475467] mt-0.5">
                Calcula el ahorro mensual exacto para comprar en una fecha concreta
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="target-date-input"
                className="flex items-center gap-2 text-[13px] font-medium text-[#0C192C]"
              >
                <Calendar className="h-4 w-4 text-[#667085]" />
                Fecha deseada de compra (mes y año)
              </label>
              <input
                id="target-date-input"
                type="month"
                min={minYearMonth}
                value={inputs.targetDate}
                onChange={(e) => {
                  if (e.target.value) {
                    onChange({ targetDate: e.target.value });
                  }
                }}
                className="w-full min-h-[42px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 font-mono text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus:ring-2 focus:ring-[#0C7A59]/15 transition-colors"
              />
              <p className="text-[11px] text-[#667085]">
                Horizonte seleccionado: {formatMonthsDuration(result.monthsUntilSelectedDate)}.
              </p>
            </div>
          </section>
        </div>

        {/* Columna derecha: Resultados y gráfico */}
        <div className="lg:col-span-7 space-y-6">
          <section className="ft-card-dark p-6 sm:p-8 space-y-6">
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
                <p className="mt-1 text-xs text-[#6FE3B9] font-medium">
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
                    <span className="inline-flex items-center gap-1 text-[#6FE3B9]">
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
              <div className="rounded-lg bg-white/[0.05] border border-white/10 p-3.5">
                <div className="text-slate-300">Ahorro proyectado en fecha elegida</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {formatEUR(result.projectedBalanceAtSelectedDate)}
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.05] border border-white/10 p-3.5">
                <div className="text-slate-300">Aportaciones propias al objetivo</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {result.isReachable
                    ? formatEUR(result.projectedContributionsAtTarget)
                    : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-white/[0.05] border border-white/10 p-3.5">
                <div className="text-slate-300">Intereses compuestos generados</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[#6FE3B9]">
                  {result.isReachable
                    ? `+${formatEUR(result.projectedInterestAtTarget)}`
                    : '—'}
                </div>
              </div>
            </div>
          </section>

          <section className="ft-card p-6 space-y-5">
            <div className="border-b border-[#EAECF0] pb-4">
              <h3 className="font-display text-base font-semibold text-[#0C192C]">
                Curva de progresión de ahorro
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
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

          <section className="ft-card p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0C192C]">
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
            <p className="text-xs text-[#667085] leading-relaxed pt-2 border-t border-[#EAECF0]">
              <strong className="text-[#0C192C]">Cómo leer esta proyección:</strong> la línea
              verde incluye el interés compuesto bruto estimado mes a mes sobre tu saldo acumulado,
              mientras que la línea discontinua refleja únicamente el dinero que apartas de tu
              bolsillo. Recuerda que los intereses de cuentas remuneradas, depósitos o letras del
              Tesoro tributan en la base del ahorro del IRPF y que la inflación puede variar los
              precios de vivienda a medio plazo.
            </p>
          </section>

          <section className="ft-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAECEF]">
              <h3 className="font-display text-base font-semibold text-[#0A1628]">
                Hitos intermedios hacia tu entrada
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Cuándo alcanzarás cada cuarto de tu objetivo de {formatEUR(inputs.targetAmount)}
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF]">
              {milestones.map((m) => (
                <div
                  key={m.pct}
                  className={`p-4 space-y-1 ${m.reached ? 'bg-[#EEF8F4]/60' : ''}`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-[#0A7B59]">{m.pct} %</span>
                    <span className="font-mono text-[#667085] tabular-nums">
                      {formatEUR(m.threshold)}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#0A1628] pt-1">
                    {m.reached
                      ? 'Ya cubierto'
                      : m.month !== null
                        ? formatMonthsDuration(m.month)
                        : 'No alcanzado'}
                  </div>
                  <div className="text-[11px] text-[#667085]">{m.label}</div>
                </div>
              ))}
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 ft-card-subtle p-5">
            <span className="text-xs text-[#475467]">
              Revisa todos tus cálculos consolidados y descarga tu informe en PDF.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('resumen')}
              className="ft-btn-primary px-4 py-2.5 text-xs min-h-[40px]"
            >
              04. Ver resumen unificado e informe
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
