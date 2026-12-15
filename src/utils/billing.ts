export type BillingPlanId = 'free' | 'premium' | 'kit';

export interface PlanDefinition {
  id: BillingPlanId;
  name: string;
  audience: string;
  priceAmountEur: number;
  priceLabel: string;
  cadenceLabel: string;
  billingMode: 'free' | 'subscription' | 'payment';
  stripePricePlaceholder: string;
  features: string[];
}

export interface StripeIntegrationReadiness {
  isLivePaymentsEnabled: boolean;
  publishableKeyConfigured: boolean;
  checkoutEndpoint: string;
}

export const BILLING_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Gratis',
    audience: 'Para explorar tu presupuesto inicial',
    priceAmountEur: 0,
    priceLabel: '0 €',
    cadenceLabel: '/ siempre',
    billingMode: 'free',
    stripePricePlaceholder: 'free_tier',
    features: [
      'Calculadoras completas de hipoteca, gastos y ahorro',
      'Panel unificado de resumen financiero',
      'Exportación de informe PDF básico de tu escenario activo',
      'Guardado local automático en tu navegador',
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    audience: 'Para compradores comparando varios pisos y bancos',
    priceAmountEur: 7.99,
    priceLabel: '7,99 €',
    cadenceLabel: '/ mes',
    billingMode: 'subscription',
    stripePricePlaceholder: 'price_finantool_premium_monthly_eur',
    features: [
      'Todo lo incluido en el plan Gratis',
      'Comparador paralelo de hasta 5 viviendas y escenarios de tipo',
      'Exportación avanzada de cuadros de amortización en CSV y PDF',
      'Seguimiento mensual de progreso hacia la entrada',
    ],
  },
  {
    id: 'kit',
    name: 'Kit de compra de vivienda',
    audience: 'Recurso descargable sin suscripción',
    priceAmountEur: 29,
    priceLabel: '29 €',
    cadenceLabel: '/ pago único',
    billingMode: 'payment',
    stripePricePlaceholder: 'price_finantool_homebuyer_kit_eur',
    features: [
      'Checklist completo de visitas, arras, tasación y notaría',
      'Plantilla de presupuesto integral de compra y reforma',
      'Guía de preguntas clave para revisar la FEIN con bancos',
      'Acceso inmediato tras el lanzamiento de la pasarela',
    ],
  },
];

export function getStripeReadiness(): StripeIntegrationReadiness {
  const publishableKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY
      : undefined;

  return {
    isLivePaymentsEnabled: false,
    publishableKeyConfigured: Boolean(publishableKey),
    checkoutEndpoint: '/api/stripe/create-checkout-session',
  };
}

export interface CheckoutPreparationPayload {
  planId: BillingPlanId;
  mode: 'subscription' | 'payment';
  currency: 'eur';
  locale: 'es';
  priceIdPlaceholder: string;
  unitAmountCents: number;
  successUrl: string;
  cancelUrl: string;
}

export function buildStripeCheckoutPayload(
  plan: PlanDefinition
): CheckoutPreparationPayload | null {
  if (plan.billingMode === 'free') return null;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';

  return {
    planId: plan.id,
    mode: plan.billingMode,
    currency: 'eur',
    locale: 'es',
    priceIdPlaceholder: plan.stripePricePlaceholder,
    unitAmountCents: Math.round(plan.priceAmountEur * 100),
    successUrl: `${origin}/#precios?checkout=success`,
    cancelUrl: `${origin}/#precios?checkout=cancel`,
  };
}
