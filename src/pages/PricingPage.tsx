import React from 'react';
import { Check, Minus, ShieldCheck } from 'lucide-react';
import { AppRoute } from '../utils/finance';
import {
  PricingSection,
  type CheckoutReturnState,
} from '../components/PricingSection';
import { PageHeader } from '../components/ui/FinanToolUI';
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
    feature: 'Calculadoras conectadas (Hipoteca, Impuestos CC.AA., Ahorro) sin límite de importe',
    free: { included: true, detail: 'Ilimitado' },
    premium: { included: true, detail: 'Ilimitado' },
    kit: { included: true, detail: 'Incluido' },
  },
  {
    feature: 'Índice de preparación (0–100), diagnóstico ejecutivo y PDF básico',
    free: { included: true, detail: '1 escenario' },
    premium: { included: true, detail: 'Completo + PDF/CSV' },
    kit: { included: true, detail: 'Informe 10 secciones' },
  },
  {
    feature: 'Mi plan de compra en la nube con seguimiento mensual y alertas',
    free: { included: false, detail: 'Vista previa' },
    premium: { included: true, detail: 'Incluido en la nube' },
    kit: { included: false, detail: 'Requiere Premium' },
  },
  {
    feature: 'Comparador multipropiedad lado a lado',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Hasta 5 viviendas + CSV' },
    kit: { included: true, detail: 'Comparador del Kit' },
  },
  {
    feature: 'Finanzas Personales (presupuestos CSV, 20 años e inflación FIRE)',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: 'Suite completa' },
    kit: { included: false, detail: 'No incluido' },
  },
  {
    feature: 'Asistente Financiero IA conectado a tus cifras reales',
    free: { included: false, detail: 'No incluido' },
    premium: { included: true, detail: '50 consultas/día' },
    kit: { included: false, detail: 'Solo documental' },
  },
  {
    feature: 'Operación real: checklist 9 etapas, ofertas bancarias, estrés y FEIN/arras IA',
    free: { included: false, detail: 'No incluido' },
    premium: { included: false, detail: 'Producto aparte' },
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
      ? 'Premium activo + Homebuyer Kit'
      : isPremium
        ? 'FinanTool Premium activo'
        : hasKit
          ? 'Homebuyer Kit adquirido'
          : 'Plan Gratis';

  return (
    <div className="py-8 sm:py-10 space-y-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <PageHeader
          kicker="Planes transparentes · Pago seguro con Stripe"
          title="3 opciones claras según el momento de tu compra"
          description="Empieza gratis sin registro para calcular tu capacidad real. Activa FinanTool Premium (7,99 €/mes) para planificar mes a mes y comparar viviendas, o adquiere el Homebuyer Kit (29 € pago único) al acercarte a la firma."
          actions={
            <div className="ft-panel px-4 py-3 flex items-center gap-3 shrink-0">
              <ShieldCheck className="h-4 w-4 text-[#0A7B59] shrink-0" />
              <div className="text-xs">
                <div className="text-[#667085]">
                  {user ? 'Estado de tu cuenta' : 'Facturación transparente'}
                </div>
                <div className="font-semibold text-[#0A1628]">
                  {user ? activePlanSummary : 'Stripe Checkout · Cancela en 1 clic'}
                </div>
              </div>
            </div>
          }
        />
      </div>

      <PricingSection
        hideHeading
        onNavigate={onNavigate}
        onOpenAuth={onOpenAuth}
        onRequireAuth={onRequireAuth}
        checkoutReturn={checkoutReturn}
        onClearCheckoutReturn={onClearCheckoutReturn}
      />

      {/* Matriz comparativa de 3 niveles */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="ft-panel overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#0A1628]">
              Comparativa directa por plan
            </h2>
            <span className="text-xs text-[#667085]">
              Impuestos incluidos · Sin permanencia
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="ft-ledger-table">
              <thead>
                <tr>
                  <th className="min-w-[280px]">Capacidad</th>
                  <th>Gratis (0 €)</th>
                  <th className="text-[#0A1628]">Premium (7,99 €/mes)</th>
                  <th>Homebuyer Kit (29 € único)</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td className="font-medium text-[#0A1628]">{row.feature}</td>
                    {[row.free, row.premium, row.kit].map((cell, idx) => (
                      <td key={idx} className="whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs ${
                            cell.included ? 'text-[#344054]' : 'text-[#98A2B3]'
                          }`}
                        >
                          {cell.included ? (
                            <Check className="h-3.5 w-3.5 text-[#0A7B59] shrink-0" />
                          ) : (
                            <Minus className="h-3.5 w-3.5 text-[#D0D5DD] shrink-0" />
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
          <div className="border-t border-[#EAECEF] bg-[#FAFBFC] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#596579]">
            <span>
              FinanTool Premium (7,99 €/mes) y Homebuyer Kit (29 € pago único) son independientes y pueden contratarse por separado o combinarse.
            </span>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('finanzas')}
                className="font-semibold text-[#0A7B59] hover:underline whitespace-nowrap"
              >
                {isPremium ? 'Abrir Suite Premium' : 'Ver Suite Premium'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="font-semibold text-[#0A1628] hover:underline whitespace-nowrap"
              >
                {hasKit ? 'Abrir Homebuyer Kit' : 'Ver Homebuyer Kit'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Guía de decisión en una sola estructura dividida por hairlines */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="ft-panel grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECEF]">
          <div className="p-6 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#0A7B59]">
              Explorar · Gratis (0 €)
            </p>
            <h2 className="font-display text-base font-bold text-[#0A1628]">
              Si quieres comprobar tu límite hoy
            </h2>
            <p className="text-xs text-[#596579] leading-relaxed">
              Calcula hipoteca, impuestos por comunidad autónoma, cuota bajo estrés y descarga tu primer diagnóstico sin crear cuenta.
            </p>
          </div>

          <div className="p-6 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#0A1628]">
              Planificar y comparar · Premium (7,99 €/mes)
            </p>
            <h2 className="font-display text-base font-bold text-[#0A1628]">
              Si ahorras o comparas pisos
            </h2>
            <p className="text-xs text-[#596579] leading-relaxed">
              Guarda tu plan en la nube, compara hasta 5 viviendas, proyecta tu patrimonio a 20 años (FIRE) y pregunta al Asistente IA con tus cifras reales.
            </p>
          </div>

          <div className="p-6 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#B54708]">
              Cerrar la operación · Kit (29 € único)
            </p>
            <h2 className="font-display text-base font-bold text-[#0A1628]">
              Si vas a ofertar o firmar arras y FEIN
            </h2>
            <p className="text-xs text-[#596579] leading-relaxed">
              Analiza Nota Simple, contrato de arras y FEIN, compara ofertas bancarias y descarga tu informe ejecutivo final de 10 secciones.
            </p>
          </div>
        </div>
      </section>

      {/* Transparencia de facturación */}
      <footer className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-6">
        <div className="border-t border-[#EAECEF] pt-6 grid grid-cols-1 md:grid-cols-3 gap-5 text-xs text-[#596579] leading-relaxed">
          <div className="space-y-1">
            <h3 className="font-semibold text-[#0A1628]">Pagos cifrados con Stripe</h3>
            <p>
              FinanTool nunca ve ni almacena los datos de tu tarjeta. Todo el cobro, recibos e historial se procesan en Stripe.
            </p>
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-[#0A1628]">Cancelación sin llamadas</h3>
            <p>
              Cancela la renovación en un clic desde «Gestionar suscripción» conservando el acceso hasta el final del periodo ya abonado.
            </p>
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-[#0A1628]">Activación verificada</h3>
            <p>
              Los permisos se activan en servidor tras la confirmación del webhook de Stripe y se vinculan a tu correo verificado.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
