import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AUTONOMOUS_COMMUNITIES,
  type AutonomousCommunity,
  NUMERIC_LIMITS,
  formatEUR,
  formatPercentES,
} from '../../utils/finance';
import {
  type BuyersCount,
  DEFAULT_ASSUMED_FINANCING_PERCENT,
  type PurchasePlanInputs,
  calculatePurchasePlan,
  validatePurchasePlanInputs,
} from '../../utils/purchasePlanEngine';
import {
  getDefaultClosingCostOverrides,
  getRegionalTaxProfile,
} from '../../utils/regionalTaxes';
import { NumericInputField } from '../FormControls';

interface PurchasePlanWizardProps {
  initialPlan: PurchasePlanInputs;
  onChangeDraft: (patch: Partial<PurchasePlanInputs>) => void;
  onSaveDraftAndExit: (plan: PurchasePlanInputs) => void;
  onCompleteWizard: (plan: PurchasePlanInputs) => void;
  onCancel?: () => void;
  canCancel?: boolean;
}

const STEPS = [
  { id: 1, title: 'Situación financiera', subtitle: 'Ingresos, gastos y ahorros' },
  { id: 2, title: 'Objetivo inmobiliario', subtitle: 'Vivienda, comunidad y fecha' },
  { id: 3, title: 'Confirmación', subtitle: 'Revisión editable del plan' },
] as const;

export const PurchasePlanWizard: React.FC<PurchasePlanWizardProps> = ({
  initialPlan,
  onChangeDraft,
  onSaveDraftAndExit,
  onCompleteWizard,
  onCancel,
  canCancel = false,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [draft, setDraft] = useState<PurchasePlanInputs>(initialPlan);
  const [showCostDetails, setShowCostDetails] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);

  const patchDraft = (patch: Partial<PurchasePlanInputs>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      onChangeDraft(patch);
      return next;
    });
    setStepError(null);
  };

  const handleCommunityChange = (community: AutonomousCommunity) => {
    const defaults = getDefaultClosingCostOverrides(community);
    patchDraft({
      community,
      itpRatePercent: defaults.itpRatePercent,
      ivaRatePercent: defaults.ivaRatePercent,
      ajdRatePercent: defaults.ajdRatePercent,
    });
  };

  const validation = useMemo(() => validatePurchasePlanInputs(draft), [draft]);
  const previewCalc = useMemo(() => calculatePurchasePlan(draft), [draft]);
  const regionalProfile = useMemo(
    () => getRegionalTaxProfile(draft.community),
    [draft.community]
  );

  const disposableMargin = Math.max(
    0,
    draft.monthlyNetHouseholdIncome - draft.monthlyHabitualExpenses
  );

  const validateStep1 = (): boolean => {
    const fe = validation.fieldErrors;
    const msg =
      fe.name ||
      fe.monthlyNetHouseholdIncome ||
      fe.currentSavings ||
      fe.monthlyHabitualExpenses ||
      fe.plannedMonthlySavings;
    if (msg) {
      setStepError(msg);
      return false;
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    const fe = validation.fieldErrors;
    const msg =
      fe.targetPropertyPrice ||
      fe.targetPurchaseDate ||
      fe.desiredFinancingPercent ||
      fe.closingCosts;
    if (msg) {
      setStepError(msg);
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  };

  const handleFinish = () => {
    if (!validation.isValid) {
      setStepError(
        validation.errors[0] || 'Revisa los importes antes de generar el plan.'
      );
      return;
    }
    onCompleteWizard({
      ...draft,
      wizardCompleted: true,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveDraft = () => {
    onSaveDraftAndExit({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Cabecera e indicador de 3 pasos */}
      <div className="ft-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="ft-kicker">
              Asistente guiado · Paso {step} de 3
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0C192C]">
              Configura «Mi plan de compra»
            </h1>
            <p className="text-sm text-[#475467]">
              Define tu punto de partida financiero y tu vivienda objetivo para obtener tu
              hoja de ruta personalizada en euros.
            </p>
          </div>
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="ft-btn-secondary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
            >
              Volver al panel
            </button>
          )}
        </div>

        <ol
          aria-label="Pasos de configuración"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          {STEPS.map((item) => {
            const isCurrent = step === item.id;
            const isDone = step > item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (item.id < step) setStep(item.id);
                    else if (item.id === 2 && validateStep1()) setStep(2);
                    else if (item.id === 3 && validateStep1() && validateStep2())
                      setStep(3);
                  }}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    isCurrent
                      ? 'border-[#0C192C] bg-[#0C192C] text-white'
                      : isDone
                        ? 'border-[#BCE3D6] bg-[#ECF7F3] text-[#0C192C]'
                        : 'border-[#E4E7EC] bg-[#F7F8FA] text-[#475467] hover:bg-[#F2F4F7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span>0{item.id}.</span>
                    {isDone && <Check className="h-3.5 w-3.5 text-[#0C7A59]" />}
                  </div>
                  <div className="mt-1 text-sm font-semibold">{item.title}</div>
                  <div
                    className={`text-xs mt-0.5 ${
                      isCurrent ? 'text-[#D0D5DD]' : 'text-[#667085]'
                    }`}
                  >
                    {item.subtitle}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Paso 1: Situación financiera */}
      {step === 1 && (
        <section className="ft-card p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Paso 1 · Tu situación financiera actual
            </h2>
            <p className="text-sm text-[#475467]">
              Introduce las cifras netas del hogar en euros para estimar tu ritmo de ahorro
              y capacidad hipotecaria.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="sm:col-span-2 space-y-2">
              <label
                htmlFor="plan-name-input"
                className="text-sm font-medium text-[#0C192C]"
              >
                Nombre del plan
              </label>
              <input
                id="plan-name-input"
                type="text"
                maxLength={100}
                value={draft.name}
                onChange={(e) => patchDraft({ name: e.target.value })}
                placeholder="Ej. Mi primer piso en Madrid"
                className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/25"
              />
            </div>

            <NumericInputField
              label="Ingresos netos mensuales del hogar"
              value={draft.monthlyNetHouseholdIncome}
              onChange={(val) => patchDraft({ monthlyNetHouseholdIncome: val })}
              min={1}
              max={NUMERIC_LIMITS.incomeMax}
              step={50}
              unit="EUR"
              helper="Suma de nóminas o ingresos netos mensuales de quienes compran."
            />

            <NumericInputField
              label="Ahorros actuales disponibles"
              value={draft.currentSavings}
              onChange={(val) => patchDraft({ currentSavings: val })}
              min={0}
              max={NUMERIC_LIMITS.savingsMax}
              step={500}
              unit="EUR"
              helper="Capital líquido disponible hoy para destinar a la compra."
            />

            <NumericInputField
              label="Gastos mensuales habituales"
              value={draft.monthlyHabitualExpenses}
              onChange={(val) => patchDraft({ monthlyHabitualExpenses: val })}
              min={0}
              max={NUMERIC_LIMITS.incomeMax}
              step={50}
              unit="EUR"
              helper="Alquiler actual, suministros, alimentación y cuotas vigentes."
            />

            <NumericInputField
              label="Ahorro mensual previsto"
              value={draft.plannedMonthlySavings}
              onChange={(val) => patchDraft({ plannedMonthlySavings: val })}
              min={0}
              max={NUMERIC_LIMITS.incomeMax}
              step={50}
              unit="EUR"
              helper={`Margen estimado tras gastos: ${formatEUR(disposableMargin)} / mes.`}
            />
          </div>

          {draft.plannedMonthlySavings > disposableMargin + 0.01 && (
            <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-4 flex items-start gap-3 text-xs text-[#7A2E0E]">
              <AlertTriangle className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
              <p>
                El ahorro mensual previsto ({formatEUR(draft.plannedMonthlySavings)}) supera tu
                margen actual tras gastos ({formatEUR(disposableMargin)}). Puedes seguir si
                cuentas con pagas extras o ingresos adicionales, o ajustarlo abajo.
              </p>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <span className="block text-sm font-medium text-[#0C192C]">
              Número de compradores titulares
            </span>
            <div className="grid grid-cols-2 gap-3 max-w-md">
              {([1, 2] as BuyersCount[]).map((count) => {
                const selected = draft.buyersCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => patchDraft({ buyersCount: count })}
                    className={`rounded-xl border px-4 py-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-[#0C192C] bg-[#0C192C] text-white'
                        : 'border-[#E4E7EC] bg-white text-[#0C192C] hover:bg-[#F7F8FA]'
                    }`}
                  >
                    {count === 1 ? '1 comprador' : '2 compradores'}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Paso 2: Objetivo inmobiliario */}
      {step === 2 && (
        <section className="ft-card p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Paso 2 · Tu objetivo inmobiliario
            </h2>
            <p className="text-sm text-[#475467]">
              Indica la vivienda que buscas y tu horizonte de compra. Si aún no tienes claro
              el porcentaje de hipoteca, aplicamos un 80 % orientativo editable.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label
                htmlFor="plan-community-select"
                className="text-sm font-medium text-[#0C192C]"
              >
                Comunidad autónoma
              </label>
              <select
                id="plan-community-select"
                value={draft.community}
                onChange={(e) =>
                  handleCommunityChange(e.target.value as AutonomousCommunity)
                }
                className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/25"
              >
                {AUTONOMOUS_COMMUNITIES.map((ccaa) => (
                  <option key={ccaa} value={ccaa}>
                    {ccaa}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-[#0C192C]">
                Tipo de vivienda
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { value: 'second-hand' as const, label: 'Segunda mano' },
                  { value: 'new' as const, label: 'Obra nueva' },
                ].map((opt) => {
                  const selected = draft.propertyType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => patchDraft({ propertyType: opt.value })}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-[#0C192C] bg-[#0C192C] text-white'
                          : 'border-[#E4E7EC] bg-white text-[#0C192C] hover:bg-[#F7F8FA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <NumericInputField
              label="Precio aproximado de la vivienda"
              value={draft.targetPropertyPrice}
              onChange={(val) => patchDraft({ targetPropertyPrice: val })}
              min={10000}
              max={NUMERIC_LIMITS.propertyPriceMax}
              step={1000}
              unit="EUR"
              helper="Importe estimado de compraventa antes de impuestos y gastos (hasta 100.000.000 €)."
            />

            <div className="space-y-2">
              <label
                htmlFor="plan-target-date"
                className="text-sm font-medium text-[#0C192C]"
              >
                Fecha objetivo de compra
              </label>
              <input
                id="plan-target-date"
                type="month"
                value={draft.targetPurchaseDate}
                onChange={(e) => patchDraft({ targetPurchaseDate: e.target.value })}
                className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 font-mono text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/25"
              />
              <p className="text-xs text-[#667085]">
                Calculamos si llegarás a tiempo con tu ahorro mensual previsto.
              </p>
            </div>

            <div className="sm:col-span-2 rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#0C192C]">
                    Porcentaje de financiación deseado
                  </div>
                  <p className="text-xs text-[#667085]">
                    Por defecto en España se financia hasta el 80 % (20 % de entrada + gastos).
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0C192C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.desiredFinancingPercent === null}
                    onChange={(e) =>
                      patchDraft({
                        desiredFinancingPercent: e.target.checked
                          ? null
                          : DEFAULT_ASSUMED_FINANCING_PERCENT,
                      })
                    }
                    className="h-4 w-4 rounded border-[#D0D5DD] accent-[#0C7A59] focus:ring-[#0C7A59]"
                  />
                  No lo sé todavía (aplicar 80 % orientativo)
                </label>
              </div>

              {draft.desiredFinancingPercent !== null && (
                <div className="max-w-sm">
                  <NumericInputField
                    label="Financiación solicitada (%)"
                    value={draft.desiredFinancingPercent}
                    onChange={(val) => patchDraft({ desiredFinancingPercent: val })}
                    min={1}
                    max={100}
                    step={1}
                    unit="%"
                    withSlider
                    sliderMin={50}
                    sliderMax={100}
                    sliderStep={1}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Aviso fiscal transparente y ajuste opcional de impuestos/gastos */}
          <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-[#7A2E0E] leading-relaxed">
                <AlertTriangle className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Estimación fiscal orientativa editable:</span>{' '}
                  {regionalProfile.verificationNote}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCostDetails((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5D6A7] bg-white px-3 py-1.5 text-xs font-semibold text-[#0C192C] hover:bg-[#FFFAEB] whitespace-nowrap shrink-0 transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#B54708]" />
                {showCostDetails ? 'Ocultar impuestos y gastos' : 'Editar impuestos y gastos'}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showCostDetails ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {showCostDetails && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#F5D6A7]/70 pt-4">
                {draft.propertyType === 'second-hand' ? (
                  <NumericInputField
                    label="ITP estimado (%)"
                    value={draft.itpRatePercent}
                    onChange={(val) => patchDraft({ itpRatePercent: val })}
                    min={0}
                    max={25}
                    step={0.1}
                    unit="%"
                    isAssumption
                  />
                ) : (
                  <>
                    <NumericInputField
                      label={
                        draft.community === 'Canarias'
                          ? 'IGIC / IVA est. (%)'
                          : 'IVA estimado (%)'
                      }
                      value={draft.ivaRatePercent}
                      onChange={(val) => patchDraft({ ivaRatePercent: val })}
                      min={0}
                      max={25}
                      step={0.1}
                      unit="%"
                      isAssumption
                    />
                    <NumericInputField
                      label="AJD estimado (%)"
                      value={draft.ajdRatePercent}
                      onChange={(val) => patchDraft({ ajdRatePercent: val })}
                      min={0}
                      max={10}
                      step={0.1}
                      unit="%"
                      isAssumption
                    />
                  </>
                )}
                <NumericInputField
                  label="Notaría estimada"
                  value={draft.notaryFee}
                  onChange={(val) => patchDraft({ notaryFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Registro de la Propiedad"
                  value={draft.registryFee}
                  onChange={(val) => patchDraft({ registryFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Gestoría estimada"
                  value={draft.agencyFee}
                  onChange={(val) => patchDraft({ agencyFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Tasación estimada"
                  value={draft.appraisalFee}
                  onChange={(val) => patchDraft({ appraisalFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={25}
                  unit="EUR"
                />
                <NumericInputField
                  label="Otros costes"
                  value={draft.otherFees}
                  onChange={(val) => patchDraft({ otherFees: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={25}
                  unit="EUR"
                />
              </div>
            )}
          </div>
        </section>
      )}

      {/* Paso 3: Confirmación y resumen editable */}
      {step === 3 && (
        <section className="ft-card p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Paso 3 · Confirmación editable antes de generar tu plan
            </h2>
            <p className="text-sm text-[#475467]">
              Revisa tus datos principales, ajusta si lo deseas el interés o plazo
              hipotecario orientativo y genera tu plan personalizado.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="ft-card-subtle p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0C192C]">
                  1. Situación financiera
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-semibold text-[#0C7A59] hover:underline"
                >
                  Editar
                </button>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Plan</dt>
                  <dd className="font-medium text-[#0C192C]">{draft.name}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Ingresos netos/mes</dt>
                  <dd className="font-mono font-semibold text-[#0C192C] tabular-nums">
                    {formatEUR(draft.monthlyNetHouseholdIncome)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Ahorros actuales</dt>
                  <dd className="font-mono font-semibold text-[#0C192C] tabular-nums">
                    {formatEUR(draft.currentSavings)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Gastos habituales/mes</dt>
                  <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                    {formatEUR(draft.monthlyHabitualExpenses)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Ahorro mensual previsto</dt>
                  <dd className="font-mono font-semibold text-[#0C7A59] tabular-nums">
                    {formatEUR(draft.plannedMonthlySavings)}/mes
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Compradores</dt>
                  <dd className="font-medium text-[#0C192C]">
                    {draft.buyersCount === 1 ? '1 titular' : '2 titulares'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="ft-card-subtle p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0C192C]">
                  2. Objetivo inmobiliario
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-semibold text-[#0C7A59] hover:underline"
                >
                  Editar
                </button>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Comunidad</dt>
                  <dd className="font-medium text-[#0C192C] text-right">
                    {draft.community}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Precio objetivo</dt>
                  <dd className="font-mono font-semibold text-[#0C192C] tabular-nums">
                    {formatEUR(draft.targetPropertyPrice)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Tipo de vivienda</dt>
                  <dd className="font-medium text-[#0C192C]">
                    {draft.propertyType === 'second-hand'
                      ? 'Segunda mano'
                      : 'Obra nueva'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Fecha objetivo</dt>
                  <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                    {draft.targetPurchaseDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#475467]">Financiación deseada</dt>
                  <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                    {formatPercentES(previewCalc.effectiveFinancingPercent, 0)}
                    {previewCalc.isDefaultFinancingAssumed ? ' (orientativa)' : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-t border-[#E4E7EC] pt-2">
                  <dt className="font-semibold text-[#0C192C]">Liquidez total estimada</dt>
                  <dd className="font-mono font-bold text-[#0C7A59] tabular-nums">
                    {formatEUR(previewCalc.totalCashNeeded)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Supuestos editables de hipoteca y rentabilidad */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#EAECF0] pt-5">
            <NumericInputField
              label="Interés hipotecario orientativo"
              value={draft.annualInterestRate}
              onChange={(val) => patchDraft({ annualInterestRate: val })}
              min={0}
              max={25}
              step={0.05}
              unit="%"
              isAssumption
            />
            <NumericInputField
              label="Plazo de hipoteca"
              value={draft.durationYears}
              onChange={(val) =>
                patchDraft({ durationYears: Math.round(Math.max(1, val)) })
              }
              min={1}
              max={40}
              step={1}
              unit="años"
              isAssumption
            />
            <NumericInputField
              label="Rentabilidad anual del ahorro"
              value={draft.annualSavingsYieldPercent}
              onChange={(val) => patchDraft({ annualSavingsYieldPercent: val })}
              min={0}
              max={25}
              step={0.1}
              unit="%"
              isAssumption
            />
          </div>
        </section>
      )}

      {stepError && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5C2C0] bg-[#FEF3F2] px-4 py-3 text-xs font-medium text-[#B42318]"
        >
          {stepError}
        </div>
      )}

      {/* Barra inferior de acciones del asistente */}
      <div className="ft-card flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="ft-btn-secondary px-4 py-2.5 text-xs whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Anterior
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveDraft}
            className="ft-btn-secondary px-4 py-2.5 text-xs whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5 text-[#0C7A59]" />
            Guardar borrador y seguir más tarde
          </button>
        </div>

        {step < 3 ? (
          <button
            type="button"
            onClick={handleNext}
            className="ft-btn-accent px-5 py-2.5 text-xs whitespace-nowrap"
          >
            Continuar al paso {step + 1}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFinish}
            className="ft-btn-primary px-6 py-2.5 text-xs whitespace-nowrap"
          >
            <Check className="h-4 w-4 text-[#6FE3B9]" />
            Generar mi plan de compra
          </button>
        )}
      </div>
    </div>
  );
};
