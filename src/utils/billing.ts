export type BillingPlanId = 'free' | 'premium' | 'kit';

export interface PlanDefinition {
  id: BillingPlanId;
  name: string;
  audience: string;
  priceAmountEur: number;
  priceLabel: string;
  cadenceLabel: string;
  billingMode: 'free' | 'subscription' | 'payment';
  features: string[];
}

export interface StripeIntegrationReadiness {
  checkoutEndpoint: string;
  portalEndpoint: string;
  entitlementsEndpoint: string;
  sessionStatusEndpoint: string;
}

export const BILLING_ENDPOINTS: StripeIntegrationReadiness = {
  checkoutEndpoint: '/api/stripe/create-checkout-session',
  portalEndpoint: '/api/stripe/create-portal-session',
  entitlementsEndpoint: '/api/account/entitlements',
  sessionStatusEndpoint: '/api/stripe/checkout-session-status',
};

export const BILLING_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Gratis',
    audience: 'Para explorar tu presupuesto inicial',
    priceAmountEur: 0,
    priceLabel: '0 €',
    cadenceLabel: '/ siempre',
    billingMode: 'free',
    features: [
      'Calculadoras completas de hipoteca, gastos y ahorro sin registro',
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
    features: [
      'Todo lo incluido en el plan Gratis',
      'Comparador paralelo de hasta 5 viviendas y escenarios de tipo',
      'Historial de escenarios guardado y sincronización en la nube',
      'Exportación de comparador e historial en CSV compatible con Excel',
      'No incluye el Kit de Compra (producto independiente)',
    ],
  },
  {
    id: 'kit',
    name: 'Kit de compra de vivienda',
    audience: 'Pago único independiente sin suscripción',
    priceAmountEur: 29,
    priceLabel: '29 €',
    cadenceLabel: '/ pago único',
    billingMode: 'payment',
    features: [
      'Checklists completos de finanzas, hipoteca, visitas y firma ante notario',
      'Plantillas de comparación de inmuebles, presupuesto integral y plan de ahorro',
      'Descarga completa en PDF, plantillas Excel (CSV) y texto (.txt)',
      'Sincronización de progreso y acceso permanente sin suscripción mensual',
    ],
  },
];

export function getStripeReadiness(): StripeIntegrationReadiness {
  return BILLING_ENDPOINTS;
}
