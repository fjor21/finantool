import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import {
  AUTONOMOUS_COMMUNITIES,
  AutonomousCommunity,
  AppRoute,
  MortgageInputs,
  PurchaseCostsInputs,
  SavingsInputs,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  formatEUR,
} from '../utils/finance';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { NumericInputField } from './FormControls';

interface OnboardingGuideProps {
  state: FinanToolPersistedState;
  onUpdateMortgage: (patch: Partial<MortgageInputs>) => void;
  onUpdatePurchaseCosts: (patch: Partial<PurchaseCostsInputs>) => void;
  onUpdateSavings: (patch: Partial<SavingsInputs>) => void;
  onDismiss: () => void;
  onComplete: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const OnboardingGuide: React.FC<OnboardingGuideProps> = ({
  state,
  onUpdateMortgage,
  onUpdatePurchaseCosts,
  onUpdateSavings,
  onDismiss,
  onComplete,
  onNavigate,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const mortgageResult = calculateMortgageAffordability(state.mortgage);
  const costsResult = calculatePurchaseCosts(state.purchaseCosts);

  const handleStep2PropertyPriceChange = (price: number) => {
    onUpdateMortgage({ propertyPrice: price });
    onUpdatePurchaseCosts({ propertyPrice: price });
  };

  const handleFinish = () => {
    const syncedTarget = Math.max(
      1000,
      Math.round(
        mortgageResult.requiredDownPayment + costsResult.totalPurchaseCosts
      )
    );
    onUpdateMortgage({
      estimatedExpenseRate: Number(costsResult.effectiveCostPercentage.toFixed(2)),
    });
    onUpdateSavings({
      currentSavings: state.mortgage.availableSavings,
      targetAmount: syncedTarget,
    });
    onComplete();
    onNavigate('resumen');
  };

  return (
    <section
      aria-label="Guía inicial de configuración"
      className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6"
    >
      <div className="ft-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#EAECF0] pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 ft-kicker">
              <span>Asistente inicial</span>
              <span aria-hidden="true">·</span>
              <span>Paso {step} de 3</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#0C192C]">
              {step === 1 && 'Tu capacidad mensual y liquidez actual'}
              {step === 2 && 'La vivienda que buscas y tu comunidad autónoma'}
              {step === 3 && 'Tu ritmo de ahorro mensual'}
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] max-w-2xl">
              {step === 1 &&
                'Introduce tus datos iniciales para sincronizar automáticamente la calculadora de hipoteca, gastos y ahorro.'}
              {step === 2 &&
                'Ajusta el precio orientativo de la vivienda y recuerda configurar el supuesto impositivo aplicable.'}
              {step === 3 &&
                'Indica cuánto puedes apartar al mes para calcular cuándo reunirás la entrada y los gastos.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-[#667085] hover:text-[#0C192C] px-2.5 py-1.5 rounded-lg hover:bg-[#F2F4F7] transition-colors whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            Ocultar guía
          </button>
        </div>

        {/* Barra de pasos */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { num: 1 as const, label: '01. Ingresos y ahorros' },
            { num: 2 as const, label: '02. Vivienda y región' },
            { num: 3 as const, label: '03. Plan de ahorro' },
          ].map((item) => (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num)}
              className={`rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors truncate ${
                step === item.num
                  ? 'bg-[#0C192C] text-white'
                  : step > item.num
                    ? 'bg-[#ECF7F3] text-[#0C7A59] border border-[#BCE3D6]'
                    : 'bg-[#F2F4F7] text-[#475467] hover:bg-[#E4E7EC]/70'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Contenido por paso */}
        {step === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <NumericInputField
              label="Ingresos netos mensuales"
              value={state.mortgage.monthlyNetIncome}
              onChange={(v) => onUpdateMortgage({ monthlyNetIncome: v })}
              min={100}
              max={50000}
              step={50}
              unit="EUR"
            />
            <NumericInputField
              label="Deudas mensuales actuales"
              value={state.mortgage.existingMonthlyDebt}
              onChange={(v) => onUpdateMortgage({ existingMonthlyDebt: v })}
              min={0}
              max={20000}
              step={25}
              unit="EUR"
            />
            <NumericInputField
              label="Ahorros disponibles"
              value={state.mortgage.availableSavings}
              onChange={(v) => {
                onUpdateMortgage({ availableSavings: v });
                onUpdateSavings({ currentSavings: v });
              }}
              min={0}
              max={2000000}
              step={1000}
              unit="EUR"
            />
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
            <NumericInputField
              label="Precio objetivo de la vivienda"
              value={state.mortgage.propertyPrice}
              onChange={handleStep2PropertyPriceChange}
              min={20000}
              max={3000000}
              step={5000}
              unit="EUR"
            />

            <div className="space-y-1.5">
              <label
                htmlFor="onboarding-community"
                className="block text-[13px] font-medium text-[#0C192C]"
              >
                Comunidad autónoma
              </label>
              <select
                id="onboarding-community"
                value={state.purchaseCosts.community}
                onChange={(e) =>
                  onUpdatePurchaseCosts({
                    community: e.target.value as AutonomousCommunity,
                  })
                }
                className="w-full min-h-[42px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm text-[#0C192C] focus:border-[#0C192C] focus:ring-2 focus:ring-[#0C7A59]/15 focus:outline-none transition-colors"
              >
                {AUTONOMOUS_COMMUNITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#667085] leading-relaxed">
                Ajusta el porcentaje fiscal en la calculadora de gastos si varía en tu región.
              </p>
            </div>

            <NumericInputField
              label="Supuesto de ITP / Impuesto"
              value={state.purchaseCosts.itpRatePercent}
              onChange={(v) => onUpdatePurchaseCosts({ itpRatePercent: v })}
              min={0}
              max={20}
              step={0.1}
              unit="%"
              isAssumption
            />
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
            <NumericInputField
              label="Ahorro mensual constante"
              value={state.savings.monthlySavings}
              onChange={(v) => onUpdateSavings({ monthlySavings: v })}
              min={0}
              max={50000}
              step={50}
              unit="EUR"
            />
            <NumericInputField
              label="Rentabilidad anual estimada"
              value={state.savings.annualInterestRate}
              onChange={(v) => onUpdateSavings({ annualInterestRate: v })}
              min={0}
              max={15}
              step={0.1}
              unit="%"
              isAssumption
            />
            <div className="ft-card-subtle p-4 space-y-1">
              <div className="text-xs text-[#667085]">
                Efectivo inicial estimado (entrada + gastos)
              </div>
              <div className="font-mono text-lg font-semibold text-[#0C192C] tabular-nums">
                {formatEUR(
                  mortgageResult.requiredDownPayment + costsResult.totalPurchaseCosts
                )}
              </div>
              <div className="text-xs text-[#475467]">
                Cuota estimada: {formatEUR(mortgageResult.monthlyPayment, 0)}/mes
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAECF0] pt-4">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[38px]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="ft-btn-primary px-4 py-2 text-xs min-h-[38px]"
              >
                Siguiente paso
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="ft-btn-accent px-4 py-2 text-xs min-h-[38px]"
              >
                <Check className="h-3.5 w-3.5" />
                Ver mi resumen unificado
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
