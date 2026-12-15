import React, { useEffect, useState } from 'react';
import { Check, Info, X } from 'lucide-react';
import { AppRoute } from '../utils/finance';
import {
  BILLING_PLANS,
  CheckoutPreparationPayload,
  PlanDefinition,
  buildStripeCheckoutPayload,
  getStripeReadiness,
} from '../utils/billing';

interface PricingSectionProps {
  onNavigate?: (route: AppRoute) => void;
  compact?: boolean;
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  onNavigate,
  compact = false,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<PlanDefinition | null>(null);
  const stripeStatus = getStripeReadiness();

  useEffect(() => {
    if (!selectedPlan) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPlan(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPlan]);

  const preparedPayload: CheckoutPreparationPayload | null = selectedPlan
    ? buildStripeCheckoutPayload(selectedPlan)
    : null;

  return (
    <section
      id="precios"
      className={compact ? 'py-16 border-t border-slate-200' : 'py-10'}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Planes transparentes · Preparado para Stripe (pagos aún desactivados)
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Empieza gratis y amplía cuando compares varias viviendas
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Todas las calculadoras, el resumen financiero unificado y el informe PDF básico son
            gratuitos y funcionan sin registro. Los planes de pago se encuentran en preparación y
            no realizan ningún cobro en esta versión.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {BILLING_PLANS.map((plan) => {
            const isPremium = plan.id === 'premium';
            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl p-6 sm:p-7 ${
                  isPremium
                    ? 'bg-[#0B1B32] text-white'
                    : 'border border-slate-200 bg-white text-[#0B1B32]'
                }`}
              >
                <div className="space-y-5">
                  <div>
                    <p
                      className={`text-xs font-medium ${
                        isPremium ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {plan.audience}
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold">
                      {plan.name}
                    </h3>
                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="font-mono text-3xl font-semibold tabular-nums">
                        {plan.priceLabel}
                      </span>
                      <span
                        className={`text-xs ${
                          isPremium ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {plan.cadenceLabel}
                      </span>
                    </div>
                  </div>

                  <ul
                    className={`space-y-3 border-t pt-5 text-sm ${
                      isPremium
                        ? 'border-white/10 text-slate-200'
                        : 'border-slate-100 text-slate-700'
                    }`}
                  >
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            isPremium ? 'text-emerald-400' : 'text-[#0E7C5B]'
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4 space-y-2">
                  {plan.id === 'free' ? (
                    <button
                      type="button"
                      onClick={() => onNavigate && onNavigate('hipoteca')}
                      className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      Usar plan Gratis ahora
                    </button>
                  ) : (
                    <>
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(
                              plan.id === 'premium' ? 'comparador' : 'kit'
                            )
                          }
                          className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap ${
                            isPremium
                              ? 'bg-[#0E7C5B] hover:bg-[#0B664B]'
                              : 'bg-[#0B1B32] hover:bg-[#162D4C]'
                          }`}
                        >
                          {plan.id === 'premium'
                            ? 'Probar comparador y CSV ahora'
                            : 'Abrir Kit de compra ahora'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedPlan(plan)}
                        className={`w-full rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isPremium
                            ? 'border-white/20 text-white hover:bg-white/10'
                            : 'border-slate-200 text-[#0B1B32] hover:bg-slate-50'
                        }`}
                      >
                        Estado Stripe · {plan.priceLabel}
                        {plan.cadenceLabel}
                      </button>
                      <p
                        className={`text-center text-xs ${
                          isPremium ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        Acceso abierto en pre-lanzamiento (Stripe aún sin activar)
                      </p>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Modal informativo de estado de integración Stripe (no simula transacciones completadas) */}
      {selectedPlan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 py-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stripe-status-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPlan(null);
          }}
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-amber-800">
                  Integración de pagos en preparación
                </p>
                <h3
                  id="stripe-status-title"
                  className="mt-1 font-display text-lg font-bold text-[#0B1B32]"
                >
                  {selectedPlan.name} ({selectedPlan.priceLabel}
                  {selectedPlan.cadenceLabel})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                aria-label="Cerrar ventana"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0B1B32]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950 leading-relaxed">
              <Info className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold block mb-1">
                  Los pagos reales están desactivados actualmente
                </strong>
                No se ha iniciado ninguna sesión de cobro ni se ha registrado ninguna compra.
                Esta aplicación está preparada para conectar Stripe Checkout (EUR / es-ES) en el
                lanzamiento comercial.
              </div>
            </div>

            {preparedPayload && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="font-semibold text-[#0B1B32]">
                  Configuración preparada para Stripe Checkout
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Modo</span>
                  <span className="font-mono text-[#0B1B32]">{preparedPayload.mode}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Divisa / Idioma</span>
                  <span className="font-mono text-[#0B1B32]">
                    {preparedPayload.currency.toUpperCase()} · {preparedPayload.locale}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Estado pasarela</span>
                  <span className="font-mono text-amber-800">
                    {stripeStatus.isLivePaymentsEnabled ? 'Activa' : 'Desactivada (Pre-lanzamiento)'}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  const target: AppRoute =
                    selectedPlan.id === 'premium'
                      ? 'comparador'
                      : selectedPlan.id === 'kit'
                        ? 'kit'
                        : 'resumen';
                  setSelectedPlan(null);
                  if (onNavigate) onNavigate(target);
                }}
                className="flex-1 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors"
              >
                {selectedPlan.id === 'premium'
                  ? 'Abrir comparador ahora'
                  : selectedPlan.id === 'kit'
                    ? 'Abrir Kit de compra ahora'
                    : 'Continuar con herramientas gratuitas'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
