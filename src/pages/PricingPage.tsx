import React from 'react';
import { Check, Minus, ShieldCheck } from 'lucide-react';
import { AppRoute } from '../utils/finance';
import {
  PricingSection,
  type CheckoutReturnState,
} from '../components/PricingSection';
import { useAuth } from '../contexts/AuthContext';
import { type StripeProductChoice } from '../lib/billingApi';

interface PricingPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth?: (mode?: 'login' | 'register', contextMessage?: string) => void;
  onRequireAuth?: (product?: StripeProductChoice) => void;
  checkoutReturn?: CheckoutReturnState | null;
  onClearCheckoutReturn?: () => void;
}

const COMPARISON_ROWS: {
  feature: string;
  free: { included: boolean; detail: string };
  premium: { included: boolean; detail: string };
  kit: { included: boolean; detail: string };
}[] = [
  {
    feature: 'Calculadoras (Hipoteca, Gastos, Ahorro) e informe PDF básico',
    free: { included: true, detail: 'Ilimitado' },
    premium: { included: true, detail: 'Ilimitado' },
    kit: { included: true, detail: 'Incluido en web' },
  },
  {
    feature: 'Panel financiero personal, control de gastos/presupuestos e importación CSV',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Suite completa + nube' },
    kit: { included: false, detail: 'Requiere Premium' },
  },
  {
    feature: 'Simulador de 6 decisiones a 1–20 años, Planificador de objetivos y FIRE',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Nominal y real (inflación)' },
    kit: { included: false, detail: 'Requiere Premium' },
  },
  {
    feature: 'Asistente Financiero IA web conectado a tus métricas reales',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: '50 consultas/día' },
    kit: { included: false, detail: 'Requiere Premium' },
  },
  {
    feature: 'Comparador multipropiedad, historial y exportación PDF/CSV',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Hasta 5 viviendas + CSV' },
    kit: { included: true, detail: 'Comparador del Kit + CSV' },
  },
  {
    feature: 'Homebuyer Kit: analizador integral, simulador hipotecario, estrés (+1/+2/+3 %) y 9 etapas',
    free: { included: false, detail: 'No incluido' },
    premium: { included: false, detail: 'Producto independiente' },
    kit: { included: true, detail: 'Acceso permanente' },
  },
  {
    feature: 'Analizador Documental IA (Nota Simple, arras, FEIN) + Informe Final PDF (10 secciones)',
    free: { included: false, detail: 'No incluido' },
    premium: { included: false, detail: 'Producto independiente' },
    kit: { included: true, detail: 'Incluido en el Kit' },
  },
];

export const PricingPage: React.FC<PricingPageProps> = ({
  onNavigate,
  onOpenAuth,
  onRequireAuth,
  checkoutReturn = null,
  onClearCheckoutReturn,
}) => {
  const { user, entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const activePlanSummary =
    isPremium && hasKit
      ? 'Premium activo + Kit de Compra'
      : isPremium
        ? 'FinanTool Premium activo'
        : hasKit
          ? 'Kit de Compra adquirido'
          : 'Plan Gratis';

  return (
    <div className="py-8 sm:py-10 space-y-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-slate-200 pb-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#0E7C5B]">
              Planes y facturación · Pagos gestionados con Stripe
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
              Amplía tus herramientas cuando compares viviendas
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Las calculadoras principales y el informe PDF básico son gratuitos. Premium
              (7,99 €/mes) y el Kit de Compra (29 € pago único) se contratan de forma
              independiente y transparente.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center gap-3 shrink-0">
            <ShieldCheck className="h-4 w-4 text-[#0E7C5B] shrink-0" />
            <div className="text-xs">
              <div className="text-slate-500">
                {user ? 'Estado de tu cuenta' : 'Pago seguro'}
              </div>
              <div className="font-semibold text-[#0B1B32]">
                {user ? activePlanSummary : 'Stripe Checkout · Cancela cuando quieras'}
              </div>
            </div>
          </div>
        </div>
      </div>

      <PricingSection
        hideHeading
        onNavigate={onNavigate}
        onOpenAuth={onOpenAuth}
        onRequireAuth={onRequireAuth}
        checkoutReturn={checkoutReturn}
        onClearCheckoutReturn={onClearCheckoutReturn}
      />

      {/* Matriz comparativa clara y escaneable */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#0B1B32]">
              Comparativa detallada de capacidades
            </h2>
            <span className="text-xs text-slate-500">
              Impuestos incluidos · Sin permanencia
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Funcionalidad</th>
                  <th className="py-3 px-6">Gratis (0 €)</th>
                  <th className="py-3 px-6 text-[#0B1B32]">Premium (7,99 €/mes)</th>
                  <th className="py-3 px-6">Kit Compra (29 €)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/50">
                    <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                      {row.feature}
                    </td>
                    {[row.free, row.premium, row.kit].map((cell, idx) => (
                      <td key={idx} className="py-3.5 px-6">
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            cell.included ? 'text-slate-700' : 'text-slate-400'
                          }`}
                        >
                          {cell.included ? (
                            <Check className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
                          ) : (
                            <Minus className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                          )}
                          <span>{cell.detail}</span>
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Los cobros se tramitan exclusivamente mediante Stripe Checkout. Premium no incluye el Kit y el Kit no concede suscripción Premium.
            </span>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('finanzas')}
                className="font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap"
              >
                {isPremium ? 'Abrir Suite Finanzas Premium' : 'Ver Suite Finanzas Premium'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="font-semibold text-[#0B1B32] hover:underline whitespace-nowrap"
              >
                {hasKit ? 'Abrir Homebuyer Kit' : 'Ver Homebuyer Kit'}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
