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
    audience: 'Para explorar tu capacidad hipotecaria inicial',
    priceAmountEur: 0,
    priceLabel: '0 €',
    cadenceLabel: '/ siempre',
    billingMode: 'free',
    features: [
      'Calculadoras completas de hipoteca, gastos y ahorro sin registro',
      'Panel unificado de resumen financiero y capacidad de compra',
      'Exportación de informe PDF básico de tu escenario activo',
      'Guardado local automático en tu navegador',
    ],
  },
  {
    id: 'premium',
    name: 'FinanTool Pro',
    audience: 'Suite integral de finanzas personales, patrimonio e IA',
    priceAmountEur: 7.99,
    priceLabel: '7,99 €',
    cadenceLabel: '/ mes',
    billingMode: 'subscription',
    features: [
      'Panel financiero personal, control de presupuestos e importación CSV bancaria',
      'Comparador avanzado de hasta 5 viviendas en paralelo (liquidez, cuota y endeudamiento)',
      'Simulador patrimonial a 20 años, objetivo FIRE y Asistente Financiero IA web dedicado',
      'Sincronización segura en la nube e informes ejecutivos descargables en PDF/CSV',
      'Cancelación en 1 clic desde tu panel de facturación en Stripe',
    ],
  },
  {
    id: 'kit',
    name: 'Homebuyer Kit Master',
    audience: 'Suite definitiva para comprar vivienda · Pago único',
    priceAmountEur: 29,
    priceLabel: '29 €',
    cadenceLabel: '/ pago único',
    billingMode: 'payment',
    features: [
      'Analizador integral de viabilidad inmobiliaria e impuestos autonómicos automáticos',
      'Simulador hipotecario avanzado (fija, mixta, variable), comparador de bancos y estrés de tipos',
      'Analizador Documental IA (revisión de Nota Simple, contratos de arras y FEIN)',
      'Checklist interactivo de 9 etapas + Informe Final de Compra en PDF (10 secciones)',
    ],
  },
];

export function getStripeReadiness(): StripeIntegrationReadiness {
  return BILLING_ENDPOINTS;
}
