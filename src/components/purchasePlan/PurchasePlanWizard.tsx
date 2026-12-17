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
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#0E7C5B]">
              Asistente guiado · Paso {step} de 3
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32]">
              Configura «Mi plan de compra»
            </h1>
            <p className="text-sm text-slate-600">
              Define tu punto de partida financiero y tu vivienda objetivo para obtener tu
              hoja de ruta personalizada en euros.
            </p>
          </div>
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 whitespace-nowrap shrink-0"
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
                      ? 'border-[#0B1B32] bg-[#0B1B32] text-white'
                      : isDone
                        ? 'border-emerald-200 bg-emerald-50/60 text-[#0B1B32]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span>0{item.id}.</span>
                    {isDone && <Check className="h-3.5 w-3.5 text-[#0E7C5B]" />}
                  </div>
                  <div className="mt-1 text-sm font-semibold">{item.title}</div>
                  <div
                    className={`text-xs mt-0.5 ${
                      isCurrent ? 'text-slate-300' : 'text-slate-500'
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
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0B1B32]">
              Paso 1 · Tu situación financiera actual
            </h2>
            <p className="text-sm text-slate-600">
              Introduce las cifras netas del hogar en euros para estimar tu ritmo de ahorro
              y capacidad hipotecaria.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="sm:col-span-2 space-y-2">
              <label
                htmlFor="plan-name-input"
                className="text-sm font-medium text-[#0B1B32]"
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
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
              />
            </div>

            <NumericInputField
              label="Ingresos netos mensuales del hogar"
              value={draft.monthlyNetHouseholdIncome}
              onChange={(val) => patchDraft({ monthlyNetHouseholdIncome: val })}
              min={1}
              max={1000000}
              step={50}
              unit="EUR"
              helper="Suma de nóminas o ingresos netos mensuales de quienes compran."
            />

            <NumericInputField
              label="Ahorros actuales disponibles"
              value={draft.currentSavings}
              onChange={(val) => patchDraft({ currentSavings: val })}
              min={0}
              max={50000000}
              step={500}
              unit="EUR"
              helper="Capital líquido disponible hoy para destinar a la compra."
            />

            <NumericInputField
              label="Gastos mensuales habituales"
              value={draft.monthlyHabitualExpenses}
              onChange={(val) => patchDraft({ monthlyHabitualExpenses: val })}
              min={0}
              max={1000000}
              step={50}
              unit="EUR"
              helper="Alquiler actual, suministros, alimentación y cuotas vigentes."
            />

            <NumericInputField
              label="Ahorro mensual previsto"
              value={draft.plannedMonthlySavings}
              onChange={(val) => patchDraft({ plannedMonthlySavings: val })}
              min={0}
              max={1000000}
              step={50}
              unit="EUR"
              helper={`Margen estimado tras gastos: ${formatEUR(disposableMargin)} / mes.`}
            />
          </div>

          {draft.plannedMonthlySavings > disposableMargin + 0.01 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                El ahorro mensual previsto ({formatEUR(draft.plannedMonthlySavings)}) supera tu
                margen actual tras gastos ({formatEUR(disposableMargin)}). Puedes seguir si
                cuentas con pagas extras o ingresos adicionales, o ajustarlo abajo.
              </p>
            </div>
          )}

          <div className="space-y-2 pt-2">
            <span className="block text-sm font-medium text-[#0B1B32]">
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
                        ? 'border-[#0B1B32] bg-[#0B1B32] text-white'
                        : 'border-slate-200 bg-white text-[#0B1B32] hover:bg-slate-50'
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
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0B1B32]">
              Paso 2 · Tu objetivo inmobiliario
            </h2>
            <p className="text-sm text-slate-600">
              Indica la vivienda que buscas y tu horizonte de compra. Si aún no tienes claro
              el porcentaje de hipoteca, aplicamos un 80 % orientativo editable.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label
                htmlFor="plan-community-select"
                className="text-sm font-medium text-[#0B1B32]"
              >
                Comunidad autónoma
              </label>
              <select
                id="plan-community-select"
                value={draft.community}
                onChange={(e) =>
                  handleCommunityChange(e.target.value as AutonomousCommunity)
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
              >
                {AUTONOMOUS_COMMUNITIES.map((ccaa) => (
                  <option key={ccaa} value={ccaa}>
                    {ccaa}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-[#0B1B32]">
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
                          ? 'border-[#0B1B32] bg-[#0B1B32] text-white'
                          : 'border-slate-200 bg-white text-[#0B1B32] hover:bg-slate-50'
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
              max={10000000}
              step={1000}
              unit="EUR"
              helper="Importe estimado de compraventa antes de impuestos y gastos."
            />

            <div className="space-y-2">
              <label
                htmlFor="plan-target-date"
                className="text-sm font-medium text-[#0B1B32]"
              >
                Fecha objetivo de compra
              </label>
              <input
                id="plan-target-date"
                type="month"
                value={draft.targetPurchaseDate}
                onChange={(e) => patchDraft({ targetPurchaseDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
              />
              <p className="text-xs text-slate-500">
                Calculamos si llegarás a tiempo con tu ahorro mensual previsto.
              </p>
            </div>

            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#0B1B32]">
                    Porcentaje de financiación deseado
                  </div>
                  <p className="text-xs text-slate-500">
                    Por defecto en España se financia hasta el 80 % (20 % de entrada + gastos).
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1B32] cursor-pointer">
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
                    className="h-4 w-4 rounded border-slate-300 text-[#0E7C5B] focus:ring-[#0E7C5B]"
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
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-950 leading-relaxed">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Estimación fiscal orientativa editable:</span>{' '}
                  {regionalProfile.verificationNote}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCostDetails((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1B32] hover:bg-amber-50 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-700" />
                {showCostDetails ? 'Ocultar impuestos y gastos' : 'Editar impuestos y gastos'}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showCostDetails ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {showCostDetails && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-amber-200/80 pt-4">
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
                  max={200000}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Registro de la Propiedad"
                  value={draft.registryFee}
                  onChange={(val) => patchDraft({ registryFee: val })}
                  min={0}
                  max={200000}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Gestoría estimada"
                  value={draft.agencyFee}
                  onChange={(val) => patchDraft({ agencyFee: val })}
                  min={0}
                  max={200000}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Tasación estimada"
                  value={draft.appraisalFee}
                  onChange={(val) => patchDraft({ appraisalFee: val })}
                  min={0}
                  max={200000}
                  step={25}
                  unit="EUR"
                />
                <NumericInputField
                  label="Otros costes"
                  value={draft.otherFees}
                  onChange={(val) => patchDraft({ otherFees: val })}
                  min={0}
                  max={200000}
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
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0B1B32]">
              Paso 3 · Confirmación editable antes de generar tu plan
            </h2>
            <p className="text-sm text-slate-600">
              Revisa tus datos principales, ajusta si lo deseas el interés o plazo
              hipotecario orientativo y genera tu plan personalizado.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0B1B32]">
                  1. Situación financiera
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-semibold text-[#0E7C5B] hover:underline"
                >
                  Editar
                </button>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Plan</dt>
                  <dd className="font-medium text-[#0B1B32]">{draft.name}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Ingresos netos/mes</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    {formatEUR(draft.monthlyNetHouseholdIncome)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Ahorros actuales</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    {formatEUR(draft.currentSavings)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Gastos habituales/mes</dt>
                  <dd className="font-mono font-medium tabular-nums">
                    {formatEUR(draft.monthlyHabitualExpenses)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Ahorro mensual previsto</dt>
                  <dd className="font-mono font-semibold text-[#0E7C5B] tabular-nums">
                    {formatEUR(draft.plannedMonthlySavings)}/mes
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Compradores</dt>
                  <dd className="font-medium text-[#0B1B32]">
                    {draft.buyersCount === 1 ? '1 titular' : '2 titulares'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0B1B32]">
                  2. Objetivo inmobiliario
                </h3>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-semibold text-[#0E7C5B] hover:underline"
                >
                  Editar
                </button>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Comunidad</dt>
                  <dd className="font-medium text-[#0B1B32] text-right">
                    {draft.community}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Precio objetivo</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    {formatEUR(draft.targetPropertyPrice)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Tipo de vivienda</dt>
                  <dd className="font-medium text-[#0B1B32]">
                    {draft.propertyType === 'second-hand'
                      ? 'Segunda mano'
                      : 'Obra nueva'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Fecha objetivo</dt>
                  <dd className="font-mono font-medium tabular-nums">
                    {draft.targetPurchaseDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Financiación deseada</dt>
                  <dd className="font-mono font-medium tabular-nums">
                    {formatPercentES(previewCalc.effectiveFinancingPercent, 0)}
                    {previewCalc.isDefaultFinancingAssumed ? ' (orientativa)' : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-t border-slate-200 pt-2">
                  <dt className="font-semibold text-[#0B1B32]">Liquidez total estimada</dt>
                  <dd className="font-mono font-bold text-[#0E7C5B] tabular-nums">
                    {formatEUR(previewCalc.totalCashNeeded)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Supuestos editables de hipoteca y rentabilidad */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-5">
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
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          {stepError}
        </div>
      )}

      {/* Barra inferior de acciones del asistente */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4">
        <div className="flex items-center gap-2.5">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Anterior
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveDraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5 text-[#0E7C5B]" />
            Guardar borrador y seguir más tarde
          </button>
        </div>

        {step < 3 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0E7C5B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] whitespace-nowrap"
          >
            Continuar al paso {step + 1}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFinish}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1B32] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] whitespace-nowrap"
          >
            <Check className="h-4 w-4 text-emerald-300" />
            Generar mi plan de compra
          </button>
        )}
      </div>
    </div>
  );
};
