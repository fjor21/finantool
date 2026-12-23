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
    audience: 'Suite integral de finanzas personales, patrimonio e IA',
    priceAmountEur: 7.99,
    priceLabel: '7,99 €',
    cadenceLabel: '/ mes',
    billingMode: 'subscription',
    features: [
      'Panel financiero personal, control de gastos/presupuestos e importación CSV bancaria',
      'Simulador de 6 decisiones clave a 1–20 años (nominal y real) + planificador FIRE y objetivos',
      'Asistente Financiero IA web conectado a tus métricas reales + comparador de 5 viviendas',
      'Sincronización en la nube, informes PDF/CSV y cancelación online desde Stripe',
      'No incluye el Homebuyer Kit (producto de pago único independiente)',
    ],
  },
  {
    id: 'kit',
    name: 'Homebuyer Kit',
    audience: 'Suite completa de compra de vivienda · Pago único',
    priceAmountEur: 29,
    priceLabel: '29 €',
    cadenceLabel: '/ pago único',
    billingMode: 'payment',
    features: [
      'Analizador completo de vivienda, impuestos autonómicos configurables y diagnóstico de viabilidad',
      'Simulador hipotecario fija/mixta/variable, comparador bancario, estrés (+1/+2/+3 %) y amortización',
      'Checklist interactivo de 9 etapas + Analizador Documental IA (Nota Simple, arras, FEIN)',
      'Informe Final de Compra en PDF (10 secciones), plantillas Excel (CSV) y acceso permanente',
    ],
  },
];

export function getStripeReadiness(): StripeIntegrationReadiness {
  return BILLING_ENDPOINTS;
}
