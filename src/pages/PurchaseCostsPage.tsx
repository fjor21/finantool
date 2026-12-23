import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  HelpCircle,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  AUTONOMOUS_COMMUNITIES,
  AutonomousCommunity,
  AppRoute,
  NUMERIC_LIMITS,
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
import { PageHeader } from '../components/ui/FinanToolUI';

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
  const [guidedMode, setGuidedMode] = useState(false);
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
      <PageHeader
        kicker="Gastos de compraventa · Estimación con supuestos editables"
        title="Impuestos y gastos al comprar vivienda"
        description="Configura el precio del inmueble, la comunidad autónoma y el tipo de vivienda para estimar impuestos, notaría, registro, tasación y gestoría."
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
            ¿Qué son los gastos de compra y por qué los debes pagar al contado?
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF] text-xs text-[#596579]">
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">1. ITP o IVA + AJD</p>
              <p className="leading-relaxed">
                Impuestos autonómicos y estatales (ITP en segunda mano, IVA y AJD en obra nueva) que rondan entre el 7 % y el 11 % según tu comunidad.
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">2. Notaría y Registro</p>
              <p className="leading-relaxed">
                Honorarios oficiales por elevar la compra a escritura pública e inscribir la titularidad a tu nombre en el Registro de la Propiedad.
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="font-semibold text-[#0A1628]">3. Sin financiación bancaria</p>
              <p className="leading-relaxed">
                Los bancos en España no financian los impuestos ni los gastos notariales; debes disponer de este capital ahorrado además de la entrada.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Aviso de transparencia fiscal (3 niveles en España) */}
      <div className="ft-card px-5 py-4 flex items-start gap-3">
        <Info className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-[#475467] leading-relaxed space-y-1.5">
          <p>
            <strong className="font-semibold text-[#0C192C]">
              Supuestos configurables por tres niveles fiscales en España:
            </strong>{' '}
            (1) <strong className="text-[#0C192C]">estatal</strong> (IVA en obra nueva península/Baleares o IGIC en Canarias),
            (2) <strong className="text-[#0C192C]">autonómico</strong> (ITP en segunda mano y AJD en obra nueva, liquidados sobre el mayor valor entre escritura y valor de referencia catastral) y
            (3) <strong className="text-[#0C192C]">circunstancias personales</strong> (bonificaciones por menor de 35 años, vivienda habitual, VPO, familia numerosa o discapacidad).
          </p>
          <p className="text-xs text-[#667085]">
            Ajusta cada tipo según tu situación concreta y confirma el importe final con tu notaría o asesoría fiscal.
          </p>
        </div>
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
        {/* Columna izquierda: Datos + Supuestos configurables */}
        <div className="lg:col-span-6 space-y-6">
          <section className="ft-card p-6 space-y-5">
            <div className="border-b border-[#EAECF0] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0C192C]">
                1. Datos de la operación
              </h2>
            </div>

            <div className="space-y-2">
              <NumericInputField
                label="Precio de compraventa de la vivienda"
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
                helper="Admite cualquier importe desde 20.000 € hasta 100.000.000 €."
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#667085] mr-1">Escenarios:</span>
                {[
                  { label: '150 k€', price: 150_000 },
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

            {mortgagePropertyPrice > 0 &&
              Math.abs(mortgagePropertyPrice - inputs.propertyPrice) >= 1 && (
                <button
                  type="button"
                  onClick={() => onChange({ propertyPrice: mortgagePropertyPrice })}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0C7A59] hover:underline"
                >
                  Usar precio de la calculadora hipotecaria ({formatEUR(mortgagePropertyPrice)})
                </button>
              )}

            <div className="space-y-1.5">
              <label
                htmlFor="community-select"
                className="block text-[13px] font-medium text-[#0C192C]"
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
                className="w-full min-h-[42px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus:ring-2 focus:ring-[#0C7A59]/15 transition-colors"
              >
                {AUTONOMOUS_COMMUNITIES.map((com) => (
                  <option key={com} value={com}>
                    {com}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#667085] leading-relaxed">
                La selección de comunidad no modifica automáticamente los impuestos: ajusta abajo
                el tipo de ITP o AJD correspondiente.
              </p>
              {communityChangedNotice && (
                <p className="text-xs font-medium text-[#7A3508] bg-[#FFFAEB] border border-[#F5D6A7] rounded-lg px-3 py-2">
                  Has seleccionado {inputs.community}. Verifica y actualiza manualmente el porcentaje
                  de {inputs.propertyType === 'second-hand' ? 'ITP' : 'AJD'} aplicable a tu perfil.
                </p>
              )}
              {inputs.community === 'Canarias' && inputs.propertyType === 'new' && (
                <p className="text-xs font-medium text-[#0C192C] bg-[#F7F8FA] border border-[#E4E7EC] rounded-lg px-3 py-2">
                  Nota para Canarias: en vivienda de obra nueva se aplica el IGIC en lugar del IVA
                  peninsular. Introduce el tipo de IGIC aplicable en el campo inferior.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-[13px] font-medium text-[#0C192C]">
                Tipo de vivienda
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#F2F4F7]">
                <button
                  type="button"
                  onClick={() => onChange({ propertyType: 'second-hand' })}
                  className={`rounded-md px-3 py-2 min-h-[38px] text-xs font-medium transition-colors whitespace-nowrap ${
                    inputs.propertyType === 'second-hand'
                      ? 'bg-white text-[#0C192C] ring-1 ring-[#E4E7EC] font-semibold'
                      : 'text-[#475467] hover:text-[#0C192C]'
                  }`}
                >
                  Segunda mano (ITP)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ propertyType: 'new' })}
                  className={`rounded-md px-3 py-2 min-h-[38px] text-xs font-medium transition-colors whitespace-nowrap ${
                    inputs.propertyType === 'new'
                      ? 'bg-white text-[#0C192C] ring-1 ring-[#E4E7EC] font-semibold'
                      : 'text-[#475467] hover:text-[#0C192C]'
                  }`}
                >
                  Obra nueva ({inputs.community === 'Canarias' ? 'IGIC + AJD' : 'IVA + AJD'})
                </button>
              </div>
            </div>
          </section>

          <section className="ft-card-subtle p-6 space-y-5">
            <div className="border-b border-[#E4E7EC] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0C192C]">
                2. Supuestos fiscales y gastos estimados
              </h2>
              <p className="text-xs text-[#475467] mt-0.5">
                Todos los porcentajes e importes son supuestos orientativos editables
              </p>
            </div>

            {inputs.propertyType === 'second-hand' ? (
              <NumericInputField
                label={`Supuesto de ITP para ${inputs.community}`}
                value={inputs.itpRatePercent}
                onChange={(v) => onChange({ itpRatePercent: v })}
                min={0}
                max={25}
                step={0.1}
                unit="%"
                isAssumption
                helper="Porcentaje orientativo editable. El ITP depende de cada comunidad y de bonificaciones personales (edad, vivienda habitual, VPO o familia numerosa)."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <NumericInputField
                  label={
                    inputs.community === 'Canarias'
                      ? 'IGIC vivienda nueva (Canarias)'
                      : 'IVA vivienda nueva'
                  }
                  value={inputs.ivaRatePercent}
                  onChange={(v) => onChange({ ivaRatePercent: v })}
                  min={0}
                  max={25}
                  step={0.5}
                  unit="%"
                  isAssumption
                  helper={
                    inputs.community === 'Canarias'
                      ? 'En Canarias aplica el IGIC autonómico en lugar del IVA peninsular (verifica el tipo vigente).'
                      : 'Generalmente 10 % en vivienda libre península/Baleares (4 % en VPO de régimen especial, sujeto a verificación).'
                  }
                />
                <NumericInputField
                  label="AJD (Actos Jurídicos Documentados)"
                  value={inputs.ajdRatePercent}
                  onChange={(v) => onChange({ ajdRatePercent: v })}
                  min={0}
                  max={10}
                  step={0.05}
                  unit="%"
                  isAssumption
                  helper="Impuesto autonómico por escritura de compraventa de obra nueva."
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E4E7EC]">
              <NumericInputField
                label="Notaría estimada"
                value={inputs.notaryFee}
                onChange={(v) => onChange({ notaryFee: v })}
                min={0}
                max={NUMERIC_LIMITS.feeMax}
                step={50}
                unit="EUR"
                isAssumption
              />
              <NumericInputField
                label="Registro de la Propiedad"
                value={inputs.registryFee}
                onChange={(v) => onChange({ registryFee: v })}
                min={0}
                max={NUMERIC_LIMITS.feeMax}
                step={50}
                unit="EUR"
                isAssumption
              />
              <NumericInputField
                label="Tasación homologada"
                value={inputs.appraisalFee}
                onChange={(v) => onChange({ appraisalFee: v })}
                min={0}
                max={NUMERIC_LIMITS.feeMax}
                step={25}
                unit="EUR"
                isAssumption
              />
              <NumericInputField
                label="Gestoría"
                value={inputs.agencyFee}
                onChange={(v) => onChange({ agencyFee: v })}
                min={0}
                max={NUMERIC_LIMITS.feeMax}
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
              max={NUMERIC_LIMITS.feeMax}
              step={25}
              unit="EUR"
              isAssumption
            />
          </section>
        </div>

        {/* Columna derecha: Resultados */}
        <div className="lg:col-span-6 space-y-6">
          <section className="ft-card-dark p-6 sm:p-8 space-y-5">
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
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#6FE3B9]">
                  {formatPercentES(result.effectiveCostPercentage, 2)}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Impuestos ({formatPercentES(taxShare, 0)})</span>
                <span>Notaría, registro y gestión ({formatPercentES(feesShare, 0)})</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/15 flex">
                <div
                  className="h-full bg-[#3EC79A]"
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

          <section className="ft-card p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0C192C]">
                Peso de cada partida en los gastos
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Comparativa visual entre impuestos y costes de formalización
              </p>
            </div>
            <PurchaseCostsBreakdownChart
              segments={chartSegments}
              total={result.totalPurchaseCosts}
            />
          </section>

          <section className="ft-card p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#0C192C]">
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

            <div className="pt-4 border-t border-[#EAECF0] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleApplyToMortgage}
                className="ft-btn-accent px-4 py-2.5 text-xs min-h-[40px]"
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
                className="ft-btn-secondary px-4 py-2.5 text-xs min-h-[40px]"
              >
                03. Ir al simulador de ahorro
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-xs text-[#667085] leading-relaxed pt-2">
              <strong className="text-[#0C192C]">Qué significa este resultado:</strong> estos
              gastos se abonan al contado en torno a la firma de la escritura y el banco no suele
              financiarlos dentro de la hipoteca. Si compras con hipoteca, deberás sumar la entrada
              (habitualmente el 20 % del precio) a este importe total.
            </p>
          </section>

          <section className="ft-panel overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFBFC] border-b border-[#EAECEF]">
              <h3 className="font-display text-sm font-semibold text-[#0A1628]">
                Reparto legal de gastos en España (Ley 5/2019 LCCI)
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF] text-xs text-[#596579] leading-relaxed">
              <div className="p-4 space-y-1">
                <p className="font-semibold text-[#0A1628]">Asume el comprador</p>
                <p>
                  Impuestos de compraventa (ITP o IVA/IGIC + AJD), notaría y registro de la compraventa, gestoría de compraventa y tasación homologada del inmueble.
                </p>
              </div>
              <div className="p-4 space-y-1">
                <p className="font-semibold text-[#0A1628]">Asume el banco (préstamo)</p>
                <p>
                  Notaría, Registro de la Propiedad, gestoría y AJD correspondientes a la escritura del préstamo hipotecario (excepto copias solicitadas por el cliente).
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
