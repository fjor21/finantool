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
    name: 'FinanTool Premium',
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

export interface StrategicTierDefinition {
  id: 'free' | 'premium' | 'kit';
  stripeProduct: 'free' | 'premium' | 'kit';
  eyebrow: string;
  name: string;
  problemSolved: string;
  livePriceLabel: string;
  liveCadenceLabel: string;
  highlighted?: boolean;
  features: string[];
}

export const STRATEGIC_PRICING_TIERS: StrategicTierDefinition[] = [
  {
    id: 'free',
    stripeProduct: 'free',
    eyebrow: 'Inicio · Sin registro',
    name: 'Gratis',
    problemSolved: 'Calcula qué vivienda puedes permitirte y qué liquidez necesitas hoy.',
    livePriceLabel: '0 €',
    liveCadenceLabel: '/ siempre',
    features: [
      'Calculadoras conectadas de hipoteca, ITP/IVA por CC.AA. y ahorro sin límite de importe',
      'Índice de preparación (0–100) y resumen ejecutivo en tiempo real',
      'Simulación de 1 escenario activo e informe PDF básico sin marca',
      'Guardado automático local en tu navegador',
    ],
  },
  {
    id: 'premium',
    stripeProduct: 'premium',
    eyebrow: 'Recomendado · Suscripción',
    name: 'FinanTool Premium',
    problemSolved: 'Organiza tu ahorro mensual en la nube, compara pisos y proyecta a 20 años.',
    livePriceLabel: '7,99 €',
    liveCadenceLabel: '/ mes',
    highlighted: true,
    features: [
      'Mi plan de compra en la nube con seguimiento mensual real y alertas de desfase',
      'Comparador avanzado de hasta 5 viviendas en paralelo + exportación CSV',
      'Suite Finanzas Personales: patrimonio neto, presupuestos CSV y proyección FIRE a 20 años',
      'Asistente Financiero IA conectado a tus cifras reales (50 consultas/día) e informes ejecutivos',
    ],
  },
  {
    id: 'kit',
    stripeProduct: 'kit',
    eyebrow: 'Operación real · Pago único',
    name: 'Homebuyer Kit',
    problemSolved: 'Controla la compraventa real antes de firmar arras, FEIN e hipoteca.',
    livePriceLabel: '29 €',
    liveCadenceLabel: '/ pago único independiente',
    features: [
      'Checklist guiado de 9 etapas desde reserva hasta escritura y post-firma',
      'Analizador Documental IA para revisar Nota Simple, contratos de arras y FEIN',
      'Simulador hipotecario (fija, mixta, variable), ofertas bancarias y estrés (+1/+2/+3 %)',
      'Informe Final de Compra en PDF ejecutivo de 10 secciones · Acceso permanente',
    ],
  },
];

