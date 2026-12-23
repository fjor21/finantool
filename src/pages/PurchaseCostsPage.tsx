import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  AUTONOMOUS_COMMUNITIES,
  AutonomousCommunity,
  AppRoute,
  PurchaseCostsInputs,
  calculatePurchaseCosts,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import { BreakdownRow, NumericInputField } from '../components/FormControls';
import {
  PurchaseCostsBreakdownChart,
  type CostBreakdownSegment,
} from '../components/charts/FinancialCharts';

interface PurchaseCostsPageProps {
  inputs: PurchaseCostsInputs;
  onChange: (patch: Partial<PurchaseCostsInputs>) => void;
  onReset: () => void;
  onApplyExpenseRateToMortgage: (effectivePct: number, propertyPrice: number) => void;
  onNavigate: (route: AppRoute) => void;
  mortgagePropertyPrice: number;
}

export const PurchaseCostsPage: React.FC<PurchaseCostsPageProps> = ({
  inputs,
  onChange,
  onReset,
  onApplyExpenseRateToMortgage,
  onNavigate,
  mortgagePropertyPrice,
}) => {
  const [appliedFeedback, setAppliedFeedback] = useState(false);
  const [communityChangedNotice, setCommunityChangedNotice] = useState(false);
  const result = calculatePurchaseCosts(inputs);

  const taxShare =
    result.totalPurchaseCosts > 0
      ? (result.totalTaxes / result.totalPurchaseCosts) * 100
      : 0;
  const feesShare =
    result.totalPurchaseCosts > 0
      ? (result.totalAdminFees / result.totalPurchaseCosts) * 100
      : 0;

  const handleApplyToMortgage = () => {
    const roundedPct = Number(result.effectiveCostPercentage.toFixed(2));
    onApplyExpenseRateToMortgage(roundedPct, inputs.propertyPrice);
    setAppliedFeedback(true);
    setTimeout(() => setAppliedFeedback(false), 3000);
  };

  const chartSegments: CostBreakdownSegment[] = [
    {
      label: result.primaryTaxLabel,
      amount: result.primaryTaxAmount,
      tone: 'emerald',
    },
    ...(result.secondaryTaxLabel && result.secondaryTaxAmount > 0
      ? [
          {
            label: result.secondaryTaxLabel,
            amount: result.secondaryTaxAmount,
            tone: 'navy' as const,
          },
        ]
      : []),
    {
      label: 'Notaría y registro',
      amount: inputs.notaryFee + inputs.registryFee,
      tone: 'slate',
    },
    {
      label: 'Tasación, gestoría y otros',
      amount: inputs.appraisalFee + inputs.agencyFee + inputs.otherFees,
      tone: 'muted',
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Gastos de compraventa · Estimación con supuestos editables
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Impuestos y gastos al comprar vivienda
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Configura el precio del inmueble, la comunidad autónoma y el tipo de vivienda para
            estimar impuestos, notaría, registro, tasación y gestoría.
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

      {/* Aviso de transparencia fiscal */}
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 flex items-start gap-3">
        <Info className="h-5 w-5 text-[#0B1B32] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          <strong className="font-semibold text-[#0B1B32]">
            Supuestos configurables pendientes de verificación:
          </strong>{' '}
          los impuestos (ITP, IVA y AJD) y aranceles notariales/registrales varían según la
          normativa autonómica vigente, posibles bonificaciones (jóvenes, vivienda habitual,
          VPO o familia numerosa) y el valor de referencia catastral. Ajusta cada porcentaje o
          importe según tu caso concreto y confírmalo con tu notaría o asesoría fiscal.
        </div>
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
        {/* Columna izquierda: Datos + Supuestos configurables */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                1. Datos de la operación
              </h2>
            </div>

            <NumericInputField
              label="Precio de compraventa de la vivienda"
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

            {mortgagePropertyPrice > 0 &&
              Math.abs(mortgagePropertyPrice - inputs.propertyPrice) >= 1 && (
                <button
                  type="button"
                  onClick={() => onChange({ propertyPrice: mortgagePropertyPrice })}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline"
                >
                  Usar precio de la calculadora hipotecaria ({formatEUR(mortgagePropertyPrice)})
                </button>
              )}

            <div className="space-y-2">
              <label
                htmlFor="community-select"
                className="block text-sm font-medium text-[#0B1B32]"
              >
                Comunidad o ciudad autónoma
              </label>
              <select
                id="community-select"
                value={inputs.community}
                onChange={(e) => {
                  onChange({
                    community: e.target.value as AutonomousCommunity,
                  });
                  setCommunityChangedNotice(true);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
              >
                {AUTONOMOUS_COMMUNITIES.map((com) => (
                  <option key={com} value={com}>
                    {com}
                  </option>
                ))}
              </select>
              <p className="text-xs text-slate-500">
                La selección de comunidad no modifica automáticamente los impuestos: ajusta abajo
                el tipo de ITP o AJD correspondiente.
              </p>
              {communityChangedNotice && (
                <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Has seleccionado {inputs.community}. Verifica y actualiza manualmente el porcentaje
                  de {inputs.propertyType === 'second-hand' ? 'ITP' : 'AJD'} aplicable a tu perfil.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-[#0B1B32]">
                Tipo de vivienda
              </span>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100">
                <button
                  type="button"
                  onClick={() => onChange({ propertyType: 'second-hand' })}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    inputs.propertyType === 'second-hand'
                      ? 'bg-white text-[#0B1B32] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1B32]'
                  }`}
                >
                  Segunda mano (ITP)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ propertyType: 'new' })}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    inputs.propertyType === 'new'
                      ? 'bg-white text-[#0B1B32] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1B32]'
                  }`}
                >
                  Obra nueva (IVA + AJD)
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-6 space-y-5">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="font-display text-base font-semibold text-[#0B1B32]">
                2. Supuestos fiscales y gastos estimados
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Todos los porcentajes e importes son supuestos orientativos editables
              </p>
            </div>

            {inputs.propertyType === 'second-hand' ? (
              <NumericInputField
                label={`Supuesto de ITP para ${inputs.community}`}
                value={inputs.itpRatePercent}
                onChange={(v) => onChange({ itpRatePercent: v })}
                min={0}
                max={20}
                step={0.1}
                unit="%"
                isAssumption
                helper="Porcentaje orientativo editable. El ITP real depende de cada comunidad autónoma y de bonificaciones personales (edad, VPO, familia numerosa)."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumericInputField
                  label="IVA vivienda nueva"
                  value={inputs.ivaRatePercent}
                  onChange={(v) => onChange({ ivaRatePercent: v })}
                  min={0}
                  max={21}
                  step={0.5}
                  unit="%"
                  isAssumption
                  helper="Generalmente 10 % en vivienda libre (4 % en VPO de régimen especial, sujeto a verificación)."
                />
                <NumericInputField
                  label="AJD (Actos Jurídicos Documentados)"
                  value={inputs.ajdRatePercent}
                  onChange={(v) => onChange({ ajdRatePercent: v })}
                  min={0}
                  max={5}
                  step={0.05}
                  unit="%"
                  isAssumption
                  helper="Impuesto autonómico por escritura de obra nueva."
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <NumericInputField
                label="Notaría estimada"
                value={inputs.notaryFee}
                onChange={(v) => onChange({ notaryFee: v })}
                min={0}
                max={10000}
                step={50}
                unit="EUR"
                isAssumption
              />
              <NumericInputField
                label="Registro de la Propiedad"
                value={inputs.registryFee}
                onChange={(v) => onChange({ registryFee: v })}
                min={0}
                max={10000}
                step={50}
                unit="EUR"
                isAssumption
              />
              <NumericInputField
                label="Tasación homologada"
                value={inputs.appraisalFee}
                onChange={(v) => onChange({ appraisalFee: v })}
                min={0}
                max={5000}
                step={25}
                unit="EUR"
                isAssumption
              />
              <NumericInputField
                label="Gestoría"
                value={inputs.agencyFee}
                onChange={(v) => onChange({ agencyFee: v })}
                min={0}
                max={5000}
                step={25}
                unit="EUR"
                isAssumption
              />
            </div>

            <NumericInputField
              label="Otros gastos (nota simple, copias, verificaciones)"
              value={inputs.otherFees}
              onChange={(v) => onChange({ otherFees: v })}
              min={0}
              max={10000}
              step={25}
              unit="EUR"
              isAssumption
            />
          </section>
        </div>

        {/* Columna derecha: Resultados */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl bg-[#0B1B32] text-white p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs text-slate-300">
                  Total gastos e impuestos estimados ({inputs.community})
                </p>
                <div className="mt-1 font-mono text-3xl sm:text-4xl font-semibold tabular-nums">
                  {formatEUR(result.totalPurchaseCosts)}
                </div>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-300">Sobre el precio de compra</p>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-300">
                  {formatPercentES(result.effectiveCostPercentage, 2)}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Impuestos ({formatPercentES(taxShare, 0)})</span>
                <span>Notaría, registro y gestión ({formatPercentES(feesShare, 0)})</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15 flex">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${taxShare}%` }}
                />
                <div
                  className="h-full bg-slate-300"
                  style={{ width: `${feesShare}%` }}
                />
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between text-xs text-slate-300">
              <span>Precio vivienda + gastos estimados</span>
              <span className="font-mono text-sm font-semibold text-white tabular-nums">
                {formatEUR(result.totalOperationBudget)}
              </span>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0B1B32]">
                Peso de cada partida en los gastos
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa visual entre impuestos y costes de formalización
              </p>
            </div>
            <PurchaseCostsBreakdownChart
              segments={chartSegments}
              total={result.totalPurchaseCosts}
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#0B1B32]">
              Desglose detallado de la estimación
            </h3>
            <div>
              <BreakdownRow
                label={result.primaryTaxLabel}
                sublabel="Calculado según supuesto configurable"
                value={formatEUR(result.primaryTaxAmount)}
                emphasis="strong"
              />
              {result.secondaryTaxLabel && (
                <BreakdownRow
                  label={result.secondaryTaxLabel}
                  sublabel="Calculado según supuesto configurable"
                  value={formatEUR(result.secondaryTaxAmount)}
                  emphasis="strong"
                />
              )}
              <BreakdownRow
                label="Notaría (arancel estimado)"
                value={formatEUR(inputs.notaryFee)}
              />
              <BreakdownRow
                label="Registro de la Propiedad"
                value={formatEUR(inputs.registryFee)}
              />
              <BreakdownRow
                label="Tasación"
                value={formatEUR(inputs.appraisalFee)}
              />
              <BreakdownRow
                label="Gestoría"
                value={formatEUR(inputs.agencyFee)}
              />
              <BreakdownRow
                label="Otros gastos"
                value={formatEUR(inputs.otherFees)}
              />
              <BreakdownRow
                label="Total gastos e impuestos estimados"
                value={formatEUR(result.totalPurchaseCosts)}
                emphasis="positive"
              />
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleApplyToMortgage}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap"
              >
                {appliedFeedback ? (
                  <>
                    <Check className="h-4 w-4" />
                    Aplicado ({formatPercentES(result.effectiveCostPercentage, 2)})
                  </>
                ) : (
                  <>
                    Aplicar este % a la calculadora de hipoteca
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('ahorro')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                03. Ir al simulador de ahorro
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed pt-2">
              <strong className="text-[#0B1B32]">Qué significa este resultado:</strong> estos
              gastos se abonan al contado en torno a la firma de la escritura y el banco no suele
              financiarlos dentro de la hipoteca. Si compras con hipoteca, deberás sumar la entrada
              (habitualmente el 20 % del precio) a este importe total.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
