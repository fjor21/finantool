import Stripe from 'stripe';

export type StripeProductKey = 'premium' | 'kit';

export interface StripeServerConfig {
  enabled: boolean;
  secretKey: string;
  webhookSecret: string;
  priceIdPremium: string;
  priceIdKit: string;
  appOrigin: string;
}

export interface StripeCatalogItem {
  product: StripeProductKey;
  mode: 'subscription' | 'payment';
  priceId: string;
  currency: 'eur';
  expectedAmountEur: number;
}

export class StripeConfigError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 503) {
    super(message);
    this.name = 'StripeConfigError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function isLiveStripeKey(key: string | undefined): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  return /^sk_live_/i.test(trimmed) || /^rk_live_/i.test(trimmed);
}

export function isTestStripeKey(key: string | undefined): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  return /^sk_test_/i.test(trimmed) || /^rk_test_/i.test(trimmed);
}

export function isStripeExplicitlyDisabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const normalized = (env.STRIPE_ENABLED || '').trim().toLowerCase();
  return normalized === 'false' || normalized === '0' || normalized === 'off';
}

export function resolveSafeAppOrigin(
  rawAppUrl: string | undefined = process.env.APP_URL
): string {
  const candidate = (rawAppUrl || '').trim();
  if (!candidate) {
    throw new StripeConfigError(
      'APP_URL_MISSING',
      'APP_URL no está configurada para construir las URLs de retorno de Stripe.',
      503
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new StripeConfigError(
      'APP_URL_INVALID',
      'APP_URL no es una URL válida.',
      500
    );
  }

  if (parsed.username || parsed.password) {
    throw new StripeConfigError(
      'APP_URL_INVALID',
      'APP_URL no debe contener credenciales embebidas.',
      500
    );
  }

  const isLocalhost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
    throw new StripeConfigError(
      'APP_URL_INSECURE',
      'APP_URL debe usar HTTPS en entornos remotos.',
      500
    );
  }

  return parsed.origin;
}

export function buildStripeReturnUrls(appOrigin: string): {
  checkoutSuccessUrl: string;
  checkoutCancelUrl: string;
  portalReturnUrl: string;
} {
  return {
    checkoutSuccessUrl: `${appOrigin}/#precios?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    checkoutCancelUrl: `${appOrigin}/#precios?checkout=cancel`,
    portalReturnUrl: `${appOrigin}/#precios?portal=return`,
  };
}

export function getStripeServerConfig(
  env: NodeJS.ProcessEnv = process.env
): StripeServerConfig {
  const enabled = env.STRIPE_ENABLED === 'true';
  const secretKey = (env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();
  const priceIdPremium = (env.STRIPE_PRICE_ID_PREMIUM || '').trim();
  const priceIdKit = (env.STRIPE_PRICE_ID_KIT || '').trim();

  if (isLiveStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_LIVE_KEY_REJECTED',
      'Las claves live de Stripe están bloqueadas en esta fase. Utiliza exclusivamente claves de modo TEST.',
      503
    );
  }

  if (!enabled) {
    throw new StripeConfigError(
      'STRIPE_DISABLED',
      'La pasarela Stripe está desactivada actualmente (STRIPE_ENABLED != true).',
      503
    );
  }

  if (!isTestStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_TEST_KEY_INVALID',
      'STRIPE_SECRET_KEY debe ser una clave válida de modo TEST (sk_test_...).',
      503
    );
  }

  const appOrigin = resolveSafeAppOrigin(env.APP_URL);

  return {
    enabled,
    secretKey,
    webhookSecret,
    priceIdPremium,
    priceIdKit,
    appOrigin,
  };
}

export function resolveCatalogItem(
  product: StripeProductKey,
  config: StripeServerConfig
): StripeCatalogItem {
  if (product === 'premium') {
    if (!config.priceIdPremium || !config.priceIdPremium.startsWith('price_')) {
      throw new StripeConfigError(
        'STRIPE_PRICE_PREMIUM_MISSING',
        'STRIPE_PRICE_ID_PREMIUM no está configurado correctamente.',
        503
      );
    }
    return {
      product: 'premium',
      mode: 'subscription',
      priceId: config.priceIdPremium,
      currency: 'eur',
      expectedAmountEur: 7.99,
    };
  }

  if (!config.priceIdKit || !config.priceIdKit.startsWith('price_')) {
    throw new StripeConfigError(
      'STRIPE_PRICE_KIT_MISSING',
      'STRIPE_PRICE_ID_KIT no está configurado correctamente.',
      503
    );
  }
  return {
    product: 'kit',
    mode: 'payment',
    priceId: config.priceIdKit,
    currency: 'eur',
    expectedAmountEur: 29,
  };
}

let cachedStripeClient: Stripe | null = null;
let cachedStripeKey: string | null = null;

export function getStripeClient(
  env: NodeJS.ProcessEnv = process.env
): { stripe: Stripe; config: StripeServerConfig } {
  const config = getStripeServerConfig(env);

  if (cachedStripeClient && cachedStripeKey === config.secretKey) {
    return { stripe: cachedStripeClient, config };
  }

  cachedStripeClient = new Stripe(config.secretKey);
  cachedStripeKey = config.secretKey;

  return { stripe: cachedStripeClient, config };
}

export function getStripeWebhookConfig(env: NodeJS.ProcessEnv = process.env): {
  stripe: Stripe;
  webhookSecret: string;
} {
  const secretKey = (env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();

  if (isLiveStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_LIVE_KEY_REJECTED',
      'Las claves live de Stripe están bloqueadas en esta fase. Utiliza exclusivamente claves de modo TEST.',
      503
    );
  }

  if (env.STRIPE_ENABLED !== 'true') {
    throw new StripeConfigError(
      'STRIPE_DISABLED',
      'La pasarela Stripe está desactivada actualmente (STRIPE_ENABLED != true).',
      503
    );
  }

  if (!isTestStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_TEST_KEY_INVALID',
      'STRIPE_SECRET_KEY debe ser una clave válida de modo TEST (sk_test_...).',
      503
    );
  }

  if (!webhookSecret || !webhookSecret.startsWith('whsec_')) {
    throw new StripeConfigError(
      'STRIPE_WEBHOOK_SECRET_MISSING',
      'STRIPE_WEBHOOK_SECRET no está configurado correctamente.',
      503
    );
  }

  const stripe =
    cachedStripeClient && cachedStripeKey === secretKey
      ? cachedStripeClient
      : new Stripe(secretKey);
  cachedStripeClient = stripe;
  cachedStripeKey = secretKey;

  return { stripe, webhookSecret };
}

export function resetStripeClientCacheForTests(): void {
  cachedStripeClient = null;
  cachedStripeKey = null;
}
