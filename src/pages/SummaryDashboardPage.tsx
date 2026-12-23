import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileDown,
  Info,
  RefreshCw,
} from 'lucide-react';
import {
  AppRoute,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { BreakdownRow } from '../components/FormControls';
import { PremiumUpgradeCallout } from '../components/PremiumUpgradeCallout';

interface SummaryDashboardPageProps {
  state: FinanToolPersistedState;
  onNavigate: (route: AppRoute) => void;
  onSyncAllFromCostsAndMortgage: () => void;
  onDownloadPdf: () => void;
}

export const SummaryDashboardPage: React.FC<SummaryDashboardPageProps> = ({
  state,
  onNavigate,
  onSyncAllFromCostsAndMortgage,
  onDownloadPdf,
}) => {
  const [syncedNotice, setSyncedNotice] = useState(false);

  const mortgage = calculateMortgageAffordability(state.mortgage);
  const costs = calculatePurchaseCosts(state.purchaseCosts);
  const savings = calculateSavingsSimulation(state.savings);

  const priceMismatch =
    Math.abs(state.mortgage.propertyPrice - state.purchaseCosts.propertyPrice) >= 1;
  const expenseRateMismatch =
    Math.abs(state.mortgage.estimatedExpenseRate - costs.effectiveCostPercentage) >= 0.25;
  const targetMismatch =
    Math.abs(state.savings.targetAmount - mortgage.totalCashNeeded) >= 100;

  const hasOutOfSyncValues = priceMismatch || expenseRateMismatch || targetMismatch;

  const handleSync = () => {
    onSyncAllFromCostsAndMortgage();
    setSyncedNotice(true);
    setTimeout(() => setSyncedNotice(false), 3000);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Panel unificado · Visión global de tu compra de vivienda
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Resumen financiero consolidado
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Revisa en un solo lugar tu cuota hipotecaria, los impuestos estimados y tu plan de
            ahorro, diferenciando tus datos reales de los supuestos editables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('comparador')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[44px]"
          >
            Comparar viviendas
          </button>
          <button
            type="button"
            onClick={() => onNavigate('kit')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[44px]"
          >
            Kit de compra
          </button>
          <button
            type="button"
            onClick={onDownloadPdf}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap min-h-[44px]"
          >
            <FileDown className="h-4 w-4" />
            Descargar informe PDF
          </button>
        </div>
      </div>

      {/* Aviso de sincronización entre módulos si difieren */}
      {hasOutOfSyncValues && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Info className="h-5 w-5 text-amber-800 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-950 space-y-0.5">
              <div className="font-semibold">
                Hay valores sin sincronizar entre calculadoras
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                Por ejemplo, el precio de vivienda en Hipoteca ({formatEUR(state.mortgage.propertyPrice)}) o el
                porcentaje de gastos ({formatPercentES(state.mortgage.estimatedExpenseRate, 2)}) difieren de Gastos (
                {formatEUR(state.purchaseCosts.propertyPrice)} y{' '}
                {formatPercentES(costs.effectiveCostPercentage, 2)}) o del objetivo de ahorro.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSync}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap shrink-0"
          >
            {syncedNotice ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Sincronizado
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Sincronizar todo ahora
              </>
            )}
          </button>
        </div>
      )}

      {/* Tarjeta ejecutiva principal */}
      <section className="rounded-xl bg-[#0B1B32] text-white p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="space-y-1">
            <div className="text-xs text-slate-300">Cuota hipotecaria mensual</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatEUR(mortgage.monthlyPayment, 2)}
            </div>
            <div className="text-xs text-slate-300">
              {mortgage.actualDtiRatio !== null
                ? `Esfuerzo: ${formatPercentES(mortgage.actualDtiRatio, 1)} de tus ingresos`
                : 'Ingresos no válidos'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-slate-300">Efectivo total necesario</div>
            <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
              {formatEUR(mortgage.totalCashNeeded)}
            </div>
            <div className="text-xs text-slate-300">
              Entrada + {formatPercentES(state.mortgage.estimatedExpenseRate, 2)} gastos
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-slate-300">
              {mortgage.remainingSavings >= 0 ? 'Colchón restante' : 'Ahorro faltante'}
            </div>
            <div
              className={`font-mono text-2xl sm:text-3xl font-semibold tabular-nums ${
                mortgage.remainingSavings >= 0 ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {mortgage.remainingSavings >= 0
                ? formatEUR(mortgage.remainingSavings)
                : `−${formatEUR(Math.abs(mortgage.remainingSavings))}`}
            </div>
            <div className="text-xs text-slate-300">
              Sobre {formatEUR(state.mortgage.availableSavings)} disponibles
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-slate-300">Horizonte hasta tu objetivo</div>
            <div className="font-display text-xl sm:text-2xl font-bold">
              {savings.targetAlreadyReached
                ? 'Cubierto hoy'
                : savings.monthsToTarget !== null
                  ? formatMonthsDuration(savings.monthsToTarget)
                  : 'No alcanzable'}
            </div>
            <div className="text-xs text-emerald-300">
              {savings.estimatedCompletionLabel}
            </div>
          </div>
        </div>

        {/* Diagnóstico rápido */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-white/10 pt-5 text-xs">
          <div className="flex items-start gap-2.5">
            {mortgage.isWithinIncomeLimit ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <p className="text-slate-200 leading-relaxed">
              <strong className="text-white">Viabilidad por ingresos:</strong>{' '}
              {mortgage.isWithinIncomeLimit
                ? `Tu cuota estimada encaja dentro del límite configurado (${formatPercentES(state.mortgage.maxDtiRatio, 0)} DTI).`
                : `La cuota supera tu límite de endeudamiento (${formatEUR(mortgage.maxAffordableMonthlyPayment, 2)}/mes máximo).`}
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            {mortgage.isWithinSavingsLimit ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <p className="text-slate-200 leading-relaxed">
              <strong className="text-white">Viabilidad por liquidez:</strong>{' '}
              {mortgage.isWithinSavingsLimit
                ? 'Tus ahorros actuales cubren la entrada y los gastos estimados de compra.'
                : `Necesitas reunir ${formatEUR(Math.abs(mortgage.remainingSavings))} adicionales para cubrir entrada y gastos.`}
            </p>
          </div>
        </div>
      </section>

      {/* Tres bloques diferenciados: Hipoteca / Gastos / Ahorro */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                01. Hipoteca
              </h2>
              <span className="text-xs text-slate-500">Dato usuario + Supuesto</span>
            </div>
            <BreakdownRow
              label="Vivienda (dato usuario)"
              value={formatEUR(state.mortgage.propertyPrice)}
            />
            <BreakdownRow
              label="Financiación (dato usuario)"
              value={`${formatPercentES(state.mortgage.financingPercentage, 0)} (${formatEUR(mortgage.loanAmount)})`}
            />
            <BreakdownRow
              label="Ratio DTI máximo (supuesto editable)"
              value={formatPercentES(state.mortgage.maxDtiRatio, 0)}
            />
            <BreakdownRow
              label="Presupuesto máximo equilibrado"
              value={formatEUR(mortgage.maxAffordablePropertyOverall)}
              emphasis="positive"
            />
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline pt-2"
          >
            Editar simulación hipotecaria
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                02. Gastos e impuestos
              </h2>
              <span className="text-xs text-slate-500">Supuestos configurables</span>
            </div>
            <BreakdownRow
              label="Comunidad autónoma"
              value={state.purchaseCosts.community.split(' ')[0]}
            />
            <BreakdownRow
              label={costs.primaryTaxLabel}
              value={formatEUR(costs.primaryTaxAmount)}
            />
            <BreakdownRow
              label="Notaría, registro, tasación y gestoría"
              value={formatEUR(costs.totalAdminFees)}
            />
            <BreakdownRow
              label="Total gastos estimados"
              value={`${formatEUR(costs.totalPurchaseCosts)} (${formatPercentES(costs.effectiveCostPercentage, 2)})`}
              emphasis="strong"
            />
          </div>
          <button
            type="button"
            onClick={() => onNavigate('gastos')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline pt-2"
          >
            Ajustar impuestos y aranceles
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                03. Plan de ahorro
              </h2>
              <span className="text-xs text-slate-500">Proyección compuesta</span>
            </div>
            <BreakdownRow
              label="Ahorro inicial / mensual (usuario)"
              value={`${formatEUR(state.savings.currentSavings)} · ${formatEUR(state.savings.monthlySavings)}/m`}
            />
            <BreakdownRow
              label="Rentabilidad anual (supuesto editable)"
              value={formatPercentES(state.savings.annualInterestRate, 2)}
            />
            <BreakdownRow
              label="Objetivo de ahorro"
              value={formatEUR(state.savings.targetAmount)}
            />
            <BreakdownRow
              label={`Ahorro requerido para ${state.savings.targetDate}`}
              value={`${formatEUR(savings.requiredMonthlySavingsForDate, 0)} / mes`}
              emphasis={savings.monthlyDeltaForDate <= 0 ? 'positive' : 'warning'}
            />
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ahorro')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline pt-2"
          >
            Ajustar plan de ahorro
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      </div>

      {/* Transparencia y limitaciones */}
      <section className="rounded-xl border border-slate-200 bg-slate-50/80 p-6 space-y-3">
        <h2 className="font-display text-base font-semibold text-[#0B1B32]">
          Limitaciones y distinción entre tus datos y supuestos estimados
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 leading-relaxed">
          <p>
            <strong className="text-[#0B1B32]">Datos introducidos vs. supuestos:</strong> tus
            ingresos, deudas, ahorros y precio objetivo reflejan tu situación personal; en cambio,
            el ratio máximo DTI, los tipos de ITP/IVA/AJD, los aranceles y la rentabilidad del
            ahorro son supuestos editables sin validez oficial.
          </p>
          <p>
            <strong className="text-[#0B1B32]">Aspectos no modelados:</strong> las simulaciones
            asumen tipo de interés y ahorro constantes, y no incluyen revisiones de Euríbor,
            comisiones bancarias de apertura, seguros vinculados ni variaciones fiscales o de
            tasación bancaria.
          </p>
        </div>
      </section>

      <PremiumUpgradeCallout onNavigate={onNavigate} />
    </div>
  );
};
