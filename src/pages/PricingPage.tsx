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
    feature: 'Calculadoras (Hipoteca, Gastos, Ahorro) e informe resumen',
    free: { included: true, detail: 'Ilimitado' },
    premium: { included: true, detail: 'Ilimitado' },
    kit: { included: true, detail: 'Incluido en web' },
  },
  {
    feature: 'Informe financiero descargable en PDF',
    free: { included: true, detail: 'Escenario activo' },
    premium: { included: true, detail: 'PDF + exportación CSV' },
    kit: { included: true, detail: 'PDF + Kit de 7 módulos' },
  },
  {
    feature: 'Comparador multipropiedad (hasta 5 viviendas)',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Incluido con historial' },
    kit: { included: false, detail: 'Requiere Premium' },
  },
  {
    feature: 'Sincronización en la nube entre dispositivos',
    free: { included: false, detail: 'Solo navegador local' },
    premium: { included: true, detail: 'Sincronización automática' },
    kit: { included: true, detail: 'Progreso del Kit en nube' },
  },
  {
    feature: 'Exportación CSV compatible con Excel',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Comparador e historial' },
    kit: { included: true, detail: 'Plantillas editables del Kit' },
  },
  {
    feature: 'Kit de Compra: checklists, presupuesto y plan de 7 módulos',
    free: { included: false, detail: 'No incluido' },
    premium: { included: false, detail: 'Producto independiente' },
    kit: { included: true, detail: 'Acceso permanente' },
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
                onClick={() => onNavigate('comparador')}
                className="font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap"
              >
                {isPremium ? 'Abrir comparador' : 'Ver comparador'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="font-semibold text-[#0B1B32] hover:underline whitespace-nowrap"
              >
                {hasKit ? 'Abrir Kit de Compra' : 'Ver Kit de Compra'}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
