import React from 'react';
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

export const PricingPage: React.FC<PricingPageProps> = ({
  onNavigate,
  onOpenAuth,
  onRequireAuth,
  checkoutReturn = null,
  onClearCheckoutReturn,
}) => {
  const { entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  return (
    <div className="py-6">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-4">
        <div className="border-b border-slate-200 pb-6 space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Tarifas y recursos · Pasarela Stripe en modo TEST
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Elige el plan adaptado a tu fase de compra
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Usa todas las calculadoras, el resumen financiero unificado y el informe PDF básico de
            forma gratuita y sin registro. Premium y el Kit de Compra son productos independientes.
          </p>
        </div>
      </div>

      <PricingSection
        onNavigate={onNavigate}
        onOpenAuth={onOpenAuth}
        onRequireAuth={onRequireAuth}
        checkoutReturn={checkoutReturn}
        onClearCheckoutReturn={onClearCheckoutReturn}
      />

      {/* Matriz comparativa concreta */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-16">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-[#0B1B32]">
              Comparativa detallada de capacidades
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Funcionalidad</th>
                  <th className="py-3 px-6">Gratis (0 €)</th>
                  <th className="py-3 px-6">Premium (7,99 €/mes)</th>
                  <th className="py-3 px-6">Kit Compra (29 € único)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Calculadoras + Resumen financiero unificado
                  </td>
                  <td className="py-3.5 px-6">Ilimitado (sin registro)</td>
                  <td className="py-3.5 px-6">Ilimitado</td>
                  <td className="py-3.5 px-6">Incluido en web</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Informe descargable en PDF
                  </td>
                  <td className="py-3.5 px-6">Informe básico del escenario activo</td>
                  <td className="py-3.5 px-6">Informe básico + exportación CSV</td>
                  <td className="py-3.5 px-6">Informe básico + Kit PDF de 7 módulos</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Comparador de hasta 5 viviendas + historial en la nube
                  </td>
                  <td className="py-3.5 px-6 text-slate-400">No incluido</td>
                  <td className="py-3.5 px-6">
                    Incluido (hasta 5 viviendas, edición, historial y nube)
                  </td>
                  <td className="py-3.5 px-6 text-slate-500">
                    No incluido (requiere Premium)
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Exportación CSV compatible con Excel
                  </td>
                  <td className="py-3.5 px-6 text-slate-400">No incluido</td>
                  <td className="py-3.5 px-6">Exportación de comparador e historial</td>
                  <td className="py-3.5 px-6">Plantillas CSV editables del Kit</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Checklists, presupuesto y plan de ahorro (7 módulos)
                  </td>
                  <td className="py-3.5 px-6 text-slate-400">No incluido</td>
                  <td className="py-3.5 px-6 text-slate-500">
                    No incluido (producto independiente)
                  </td>
                  <td className="py-3.5 px-6">
                    Kit completo descargable en PDF, CSV y texto + nube
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Los pagos se procesan mediante Stripe Checkout (entorno TEST). Premium no incluye el Kit y el Kit no concede Premium.
            </span>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('comparador')}
                className="font-semibold text-[#0E7C5B] hover:underline"
              >
                {isPremium ? 'Abrir comparador' : 'Ver comparador Premium'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="font-semibold text-[#0B1B32] hover:underline"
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
