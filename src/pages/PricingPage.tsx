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
        <PageHeader
          kicker="Planes y facturación · Pagos gestionados con Stripe"
          title="Amplía tus herramientas cuando compares viviendas"
          description="Las calculadoras principales y el informe PDF básico son gratuitos. Premium (7,99 €/mes) y el Kit de Compra (29 € pago único) se contratan de forma independiente y transparente."
          actions={
            <div className="ft-card px-4 py-3 flex items-center gap-3 shrink-0">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59] shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="text-xs">
                <div className="text-[#667085]">
                  {user ? 'Estado de tu cuenta' : 'Pago seguro'}
                </div>
                <div className="font-semibold text-[#0C192C]">
                  {user ? activePlanSummary : 'Stripe Checkout · Cancela cuando quieras'}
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

      {/* Matriz comparativa clara y escaneable */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-4">
        <div className="ft-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#0C192C]">
              Comparativa detallada de capacidades
            </h2>
            <span className="text-xs text-[#667085]">
              Impuestos incluidos · Sin permanencia
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F7F8FA] text-xs font-semibold text-[#475467]">
                  <th className="py-3 px-6">Funcionalidad</th>
                  <th className="py-3 px-6">Gratis (0 €)</th>
                  <th className="py-3 px-6 text-[#0C192C]">Premium (7,99 €/mes)</th>
                  <th className="py-3 px-6">Kit Compra (29 €)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECF0] text-xs sm:text-sm">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-[#F7F8FA]/70 transition-colors">
                    <td className="py-3.5 px-6 font-medium text-[#0C192C]">
                      {row.feature}
                    </td>
                    {[row.free, row.premium, row.kit].map((cell, idx) => (
                      <td key={idx} className="py-3.5 px-6">
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            cell.included ? 'text-[#344054]' : 'text-[#98A2B3]'
                          }`}
                        >
                          {cell.included ? (
                            <Check className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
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
          <div className="border-t border-[#E4E7EC] bg-[#F7F8FA] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#475467]">
            <span>
              Los cobros se tramitan exclusivamente mediante Stripe Checkout. Premium no incluye el Kit y el Kit no concede suscripción Premium.
            </span>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('finanzas')}
                className="font-semibold text-[#0C7A59] hover:underline whitespace-nowrap"
              >
                {isPremium ? 'Abrir Suite Finanzas Premium' : 'Ver Suite Finanzas Premium'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="font-semibold text-[#0C192C] hover:underline whitespace-nowrap"
              >
                {hasKit ? 'Abrir Homebuyer Kit' : 'Ver Homebuyer Kit'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Guía de decisión: cuándo elegir Premium vs Homebuyer Kit */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="ft-card p-6 space-y-3">
            <p className="ft-kicker">
              Cuándo elegir FinanTool Premium · 7,99 €/mes
            </p>
            <h2 className="font-display text-lg font-bold tracking-[-0.015em] text-[#0C192C]">
              Si buscas control financiero mensual y comparar varias viviendas
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
              Ideal si estás ahorrando para comprar en los próximos meses o quieres organizar tu
              presupuesto, proyectar tu patrimonio a 1–20 años (ajustado a inflación), calcular tu
              objetivo FIRE, consultar al Asistente IA y guardar hasta 5 pisos en paralelo con
              exportación CSV.
            </p>
            <p className="text-xs text-[#667085]">
              Sin permanencia: cancela la renovación cuando quieras en un clic desde el portal de
              Stripe.
            </p>
          </div>

          <div className="ft-card p-6 space-y-3">
            <p className="ft-kicker">
              Cuándo elegir Homebuyer Kit · 29 € pago único
            </p>
            <h2 className="font-display text-lg font-bold tracking-[-0.015em] text-[#0C192C]">
              Si estás a punto de ofertar, negociar hipoteca o firmar arras
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
              Pensado para la fase decisiva de compra en España: evalúa la viabilidad real del
              inmueble, compara ofertas de bancos, simula subidas de tipos (+1/+2/+3 %) y
              amortizaciones anticipadas, revisa arras/FEIN/nota simple con el analizador
              documental, sigue la checklist de 9 etapas y genera tu Informe Final PDF de 10
              secciones.
            </p>
            <p className="text-xs text-[#667085]">
              Pago único con acceso permanente en tu cuenta. No requiere suscripción mensual.
            </p>
          </div>
        </div>
      </section>

      {/* Preguntas frecuentes sobre pagos y facturación */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="ft-card-subtle p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#0C192C]">
            Transparencia de facturación y seguridad de pagos
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs text-[#475467] leading-relaxed">
            <div className="space-y-1">
              <h3 className="font-semibold text-[#0C192C]">Pagos cifrados con Stripe</h3>
              <p>
                FinanTool nunca ve ni almacena los datos de tu tarjeta. Todo el proceso de pago,
                recibos y gestión de método de pago se realiza en Stripe.
              </p>
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-[#0C192C]">Cancelación sin llamadas ni trámites</h3>
              <p>
                En Premium puedes cancelar la renovación automática desde el botón «Gestionar
                suscripción» y conservarás el acceso hasta el final del mes ya abonado.
              </p>
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-[#0C192C]">Activación verificada en servidor</h3>
              <p>
                Tus permisos se activan automáticamente en cuanto Stripe confirma el pago por
                webhook, y quedan vinculados a tu cuenta verificada en cualquier dispositivo.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
