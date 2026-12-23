import Stripe from 'stripe';

export type StripeProductKey = 'premium' | 'kit';
export type StripeMode = 'test' | 'live';
export type StripeCustomerField = 'stripeCustomerIdTest' | 'stripeCustomerIdLive';

export interface SafeStripeErrorLog {
  type: string | null;
  code: string | null;
  statusCode: number | null;
  requestId: string | null;
  param: string | null;
  message: string;
}

export function getStripeCustomerFieldForMode(mode: StripeMode): StripeCustomerField {
  return mode === 'live' ? 'stripeCustomerIdLive' : 'stripeCustomerIdTest';
}

export function getOppositeStripeCustomerField(mode: StripeMode): StripeCustomerField {
  return mode === 'live' ? 'stripeCustomerIdTest' : 'stripeCustomerIdLive';
}

export function normalizeStripeCustomerId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function readModeStripeCustomerId(
  profile: Record<string, unknown> | { stripeCustomerIdTest?: string | null; stripeCustomerIdLive?: string | null } | null | undefined,
  mode: StripeMode
): string | null {
  if (!profile) return null;
  const field = getStripeCustomerFieldForMode(mode);
  return normalizeStripeCustomerId((profile as Record<string, unknown>)[field]);
}

export function readLegacyStripeCustomerId(
  profile: Record<string, unknown> | { stripeCustomerId?: string | null } | null | undefined
): string | null {
  if (!profile) return null;
  return normalizeStripeCustomerId((profile as Record<string, unknown>).stripeCustomerId);
}

export function normalizeEmailForStripe(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 && trimmed.includes('@') ? trimmed : null;
}

export type StripeCustomerMatchStrength = 'uid_match' | 'email_match' | null;

export function matchStripeCustomerForUser(
  customer: {
    id?: string;
    deleted?: boolean;
    livemode?: boolean;
    email?: string | null;
    metadata?: Record<string, string> | null;
  } | null | undefined,
  params: {
    uid: string;
    email: string | null;
    mode: StripeMode;
  }
): StripeCustomerMatchStrength {
  if (!customer || typeof customer.id !== 'string' || !customer.id.trim()) {
    return null;
  }
  if (customer.deleted === true) {
    return null;
  }
  const expectedLivemode = params.mode === 'live';
  if (typeof customer.livemode === 'boolean' && customer.livemode !== expectedLivemode) {
    return null;
  }

  const metaUid =
    typeof customer.metadata?.firebaseUid === 'string'
      ? customer.metadata.firebaseUid.trim()
      : '';
  if (metaUid) {
    return metaUid === params.uid ? 'uid_match' : null;
  }

  const expectedEmail = normalizeEmailForStripe(params.email);
  const customerEmail = normalizeEmailForStripe(customer.email);
  if (expectedEmail && customerEmail && expectedEmail === customerEmail) {
    return 'email_match';
  }

  return null;
}

function redactStripeSecrets(text: string): string {
  return text
    .replace(/\b(?:sk|rk|pk)_(?:live|test)_[a-zA-Z0-9_]+\b/gi, '[REDACTED_STRIPE_KEY]')
    .replace(/\bwhsec_[a-zA-Z0-9_]+\b/gi, '[REDACTED_WEBHOOK_SECRET]')
    .replace(/Bearer\s+[a-zA-Z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}

export function formatSafeStripeErrorForLog(error: unknown): SafeStripeErrorLog {
  if (!error || typeof error !== 'object') {
    return {
      type: null,
      code: null,
      statusCode: null,
      requestId: null,
      param: null,
      message: redactStripeSecrets(String(error ?? 'Unknown error')),
    };
  }

  const record = error as Record<string, unknown>;
  const raw =
    record.raw && typeof record.raw === 'object'
      ? (record.raw as Record<string, unknown>)
      : null;

  const type =
    typeof record.type === 'string'
      ? record.type
      : typeof raw?.type === 'string'
        ? raw.type
        : null;
  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof raw?.code === 'string'
        ? raw.code
        : null;
  const statusCode =
    typeof record.statusCode === 'number'
      ? record.statusCode
      : typeof raw?.statusCode === 'number'
        ? raw.statusCode
        : null;
  const requestId =
    typeof record.requestId === 'string'
      ? record.requestId
      : typeof raw?.requestId === 'string'
        ? raw.requestId
        : null;
  const param =
    typeof record.param === 'string'
      ? record.param
      : typeof raw?.param === 'string'
        ? raw.param
        : null;
  const rawMessage =
    typeof record.message === 'string'
      ? record.message
      : typeof raw?.message === 'string'
        ? raw.message
        : 'Stripe API error';

  return {
    type,
    code,
    statusCode,
    requestId,
    param,
    message: redactStripeSecrets(rawMessage),
  };
}

export function isStripeCustomerMissingError(error: unknown): boolean {
  const safe = formatSafeStripeErrorForLog(error);
  if (safe.code === 'resource_missing' && (!safe.param || safe.param === 'customer' || safe.param === 'id')) {
    return true;
  }
  if (safe.statusCode === 404 && /no such customer/i.test(safe.message)) {
    return true;
  }
  return /no such customer/i.test(safe.message);
}

export interface StripeServerConfig {
  enabled: boolean;
  mode: StripeMode;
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

export function resolveStripeMode(
  env: NodeJS.ProcessEnv = process.env
): StripeMode {
  const normalized = (env.STRIPE_MODE || 'test').trim().toLowerCase();
  if (normalized === 'live') {
    return 'live';
  }
  if (normalized === 'test' || normalized === '') {
    return 'test';
  }
  throw new StripeConfigError(
    'STRIPE_MODE_INVALID',
    'STRIPE_MODE debe ser "test" o "live".',
    503
  );
}

export function isStripeExplicitlyDisabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const normalized = (env.STRIPE_ENABLED || '').trim().toLowerCase();
  return normalized === 'false' || normalized === '0' || normalized === 'off';
}

export function resolveSafeAppOrigin(
  rawAppUrl: string | undefined = process.env.APP_URL,
  options: { requireHttps?: boolean } = {}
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
  if (options.requireHttps) {
    if (parsed.protocol !== 'https:' || isLocalhost) {
      throw new StripeConfigError(
        'APP_URL_INSECURE',
        'APP_URL debe usar un dominio público con HTTPS cuando STRIPE_MODE=live.',
        500
      );
    }
  } else if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && isLocalhost)
  ) {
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

function assertStripeSecretKeyMatchesMode(
  mode: StripeMode,
  secretKey: string
): void {
  if (mode === 'test') {
    if (isLiveStripeKey(secretKey)) {
      throw new StripeConfigError(
        'STRIPE_LIVE_KEY_REJECTED',
        'Las claves LIVE de Stripe están bloqueadas cuando STRIPE_MODE=test. Configura STRIPE_MODE=live para pagos reales.',
        503
      );
    }
    if (!isTestStripeKey(secretKey)) {
      throw new StripeConfigError(
        'STRIPE_TEST_KEY_INVALID',
        'STRIPE_SECRET_KEY debe ser una clave válida de modo TEST (sk_test_... o rk_test_...).',
        503
      );
    }
    return;
  }

  if (isTestStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_TEST_KEY_REJECTED',
      'Las claves TEST de Stripe están bloqueadas cuando STRIPE_MODE=live. Utiliza una clave LIVE (sk_live_... o rk_live_...).',
      503
    );
  }
  if (!isLiveStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_LIVE_KEY_INVALID',
      'STRIPE_SECRET_KEY debe ser una clave válida de modo LIVE (sk_live_... o rk_live_...).',
      503
    );
  }
}

export function getStripeServerConfig(
  env: NodeJS.ProcessEnv = process.env
): StripeServerConfig {
  const mode = resolveStripeMode(env);
  const enabled = env.STRIPE_ENABLED === 'true';
  const secretKey = (env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();
  const priceIdPremium = (env.STRIPE_PRICE_ID_PREMIUM || '').trim();
  const priceIdKit = (env.STRIPE_PRICE_ID_KIT || '').trim();

  if (mode === 'test' && isLiveStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_LIVE_KEY_REJECTED',
      'Las claves LIVE de Stripe están bloqueadas cuando STRIPE_MODE=test. Configura STRIPE_MODE=live para pagos reales.',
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

  assertStripeSecretKeyMatchesMode(mode, secretKey);

  const appOrigin = resolveSafeAppOrigin(env.APP_URL, {
    requireHttps: mode === 'live',
  });

  return {
    enabled,
    mode,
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
  mode: StripeMode;
} {
  const mode = resolveStripeMode(env);
  const secretKey = (env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();

  if (mode === 'test' && isLiveStripeKey(secretKey)) {
    throw new StripeConfigError(
      'STRIPE_LIVE_KEY_REJECTED',
      'Las claves LIVE de Stripe están bloqueadas cuando STRIPE_MODE=test. Configura STRIPE_MODE=live para pagos reales.',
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

  assertStripeSecretKeyMatchesMode(mode, secretKey);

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

  return { stripe, webhookSecret, mode };
}

export function resetStripeClientCacheForTests(): void {
  cachedStripeClient = null;
  cachedStripeKey = null;
}
