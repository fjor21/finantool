import crypto from 'node:crypto';
import { GoogleAuth, OAuth2Client } from 'google-auth-library';
import type {
  ServerGooglePlaySubscriptionRecord,
  ServerPlanId,
  ServerPlanTier,
  ServerSubscriptionStatus,
} from './firebaseAdmin.ts';

export const DEFAULT_GOOGLE_PLAY_PACKAGE_NAME = 'com.aistudio.finantool.kxrvpm';
export const GOOGLE_PLAY_PREMIUM_PRODUCT_ID = 'finantool_premium';

export type GooglePlayBasePlanId = 'monthly' | 'annual';

export interface GooglePlayCatalogPlan {
  productId: typeof GOOGLE_PLAY_PREMIUM_PRODUCT_ID;
  basePlanId: GooglePlayBasePlanId;
  billingCycle: 'monthly' | 'annual';
  displayPriceEur: number;
  currency: 'EUR';
}

export const GOOGLE_PLAY_CATALOG: Readonly<
  Record<GooglePlayBasePlanId, GooglePlayCatalogPlan>
> = {
  monthly: {
    productId: GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
    basePlanId: 'monthly',
    billingCycle: 'monthly',
    displayPriceEur: 7.99,
    currency: 'EUR',
  },
  annual: {
    productId: GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
    basePlanId: 'annual',
    billingCycle: 'annual',
    displayPriceEur: 59.99,
    currency: 'EUR',
  },
};

export interface GooglePlayServerConfig {
  enabled: boolean;
  packageName: string;
  productId: typeof GOOGLE_PLAY_PREMIUM_PRODUCT_ID;
  pubsubAudience: string;
  pubsubServiceAccountEmail: string;
  apiTimeoutMs: number;
}

export class GooglePlayConfigError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 503) {
    super(message);
    this.name = 'GooglePlayConfigError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export class GooglePlayValidationError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.name = 'GooglePlayValidationError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export class GooglePlayApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly upstreamStatus: number | null;

  constructor(
    code: string,
    message: string,
    httpStatus = 502,
    upstreamStatus: number | null = null
  ) {
    super(message);
    this.name = 'GooglePlayApiError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.upstreamStatus = upstreamStatus;
  }
}

export interface GooglePlaySubscriptionLineItem {
  productId?: string;
  expiryTime?: string;
  autoRenewingPlan?: {
    autoRenewEnabled?: boolean;
    installmentDetails?: unknown;
  };
  prepaidPlan?: {
    allowExtendAfterTime?: string;
  };
  offerDetails?: {
    offerTags?: string[];
    basePlanId?: string;
    offerId?: string;
  };
}

export interface GooglePlaySubscriptionPurchaseV2 {
  kind?: string;
  regionCode?: string;
  startTime?: string;
  subscriptionState?: string;
  latestOrderId?: string;
  linkedPurchaseToken?: string;
  acknowledgementState?: string;
  externalAccountIdentifiers?: {
    externalAccountId?: string;
    obfuscatedExternalAccountId?: string;
    obfuscatedExternalProfileId?: string;
  };
  pausedStateContext?: {
    autoResumeTime?: string;
  };
  canceledStateContext?: {
    userInitiatedCancellation?: unknown;
    systemInitiatedCancellation?: unknown;
    developerInitiatedCancellation?: unknown;
    replacementCancellation?: unknown;
  };
  testPurchaseContext?: Record<string, unknown>;
  lineItems?: GooglePlaySubscriptionLineItem[];
}

export interface GooglePlayDeveloperApiClient {
  getSubscriptionPurchaseV2: (params: {
    packageName: string;
    purchaseToken: string;
  }) => Promise<GooglePlaySubscriptionPurchaseV2>;
  acknowledgeSubscription: (params: {
    packageName: string;
    subscriptionId: string;
    purchaseToken: string;
    developerPayload?: string;
  }) => Promise<void>;
}

export interface VerifiedPubSubOidcClaims {
  email: string;
  emailVerified: boolean;
  audience: string;
  issuer: string;
  subject?: string;
}

export type VerifyPubSubOidcFn = (params: {
  idToken: string;
  expectedAudience: string;
  expectedServiceAccountEmail: string;
}) => Promise<VerifiedPubSubOidcClaims>;

export interface GooglePlayDeveloperNotification {
  version?: string;
  packageName?: string;
  eventTimeMillis?: string;
  subscriptionNotification?: {
    version?: string;
    notificationType?: number;
    purchaseToken?: string;
    subscriptionId?: string;
  };
  testNotification?: {
    version?: string;
  };
}

export interface DecodedPubSubRtdnEnvelope {
  messageId: string;
  publishTime: string | null;
  subscription: string | null;
  notification: GooglePlayDeveloperNotification;
}

export const GOOGLE_PLAY_RTDN_TYPES = {
  RECOVERED: 1,
  RENEWED: 2,
  CANCELED: 3,
  PURCHASED: 4,
  ON_HOLD: 5,
  IN_GRACE_PERIOD: 6,
  RESTARTED: 7,
  PRICE_CHANGE_CONFIRMED: 8,
  DEFERRED: 9,
  PAUSED: 10,
  PAUSE_SCHEDULE_CHANGED: 11,
  REVOKED: 12,
  EXPIRED: 13,
  PENDING_PURCHASE_CANCELED: 20,
} as const;

export function hashPurchaseToken(purchaseToken: string): string {
  return crypto.createHash('sha256').update(purchaseToken.trim()).digest('hex');
}

export function hashFirebaseUid(uid: string): string {
  return crypto.createHash('sha256').update(uid.trim(), 'utf8').digest('hex');
}

export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value.trim());
}

export function resolveGooglePlayConfig(
  env: NodeJS.ProcessEnv = process.env
): GooglePlayServerConfig {
  const rawEnabled = (env.GOOGLE_PLAY_BILLING_ENABLED || 'true').trim().toLowerCase();
  const enabled =
    rawEnabled !== 'false' && rawEnabled !== '0' && rawEnabled !== 'off';

  const packageName = (
    env.GOOGLE_PLAY_PACKAGE_NAME || DEFAULT_GOOGLE_PLAY_PACKAGE_NAME
  ).trim();
  if (!packageName) {
    throw new GooglePlayConfigError(
      'GOOGLE_PLAY_PACKAGE_MISSING',
      'GOOGLE_PLAY_PACKAGE_NAME no está configurado.',
      503
    );
  }

  let pubsubAudience = (env.GOOGLE_PLAY_PUBSUB_AUDIENCE || '').trim();
  if (!pubsubAudience && env.APP_URL) {
    try {
      const parsedAppUrl = new URL(env.APP_URL.trim());
      if (parsedAppUrl.protocol === 'https:') {
        pubsubAudience = `${parsedAppUrl.origin}/api/v1/billing/google-play/rtdn`;
      }
    } catch {
      pubsubAudience = '';
    }
  }

  const pubsubServiceAccountEmail = (
    env.GOOGLE_PLAY_PUBSUB_SA_EMAIL || ''
  )
    .trim()
    .toLowerCase();

  const rawTimeout = Number(env.GOOGLE_PLAY_API_TIMEOUT_MS);
  const apiTimeoutMs =
    Number.isInteger(rawTimeout) && rawTimeout >= 2000 && rawTimeout <= 30000
      ? rawTimeout
      : 12000;

  return {
    enabled,
    packageName,
    productId: GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
    pubsubAudience,
    pubsubServiceAccountEmail,
    apiTimeoutMs,
  };
}

export interface ValidatedGooglePlayCatalogSelection {
  productId: typeof GOOGLE_PLAY_PREMIUM_PRODUCT_ID;
  basePlanId: GooglePlayBasePlanId | null;
  catalogPlan: GooglePlayCatalogPlan | null;
}

export function validateCatalogSelection(
  rawProductId: unknown,
  rawBasePlanId?: unknown
): ValidatedGooglePlayCatalogSelection {
  const productId =
    typeof rawProductId === 'string' ? rawProductId.trim() : '';

  if (productId !== GOOGLE_PLAY_PREMIUM_PRODUCT_ID) {
    throw new GooglePlayValidationError(
      'INVALID_PRODUCT_ID',
      'El identificador de producto de Google Play no es válido.',
      400
    );
  }

  if (rawBasePlanId === undefined || rawBasePlanId === null) {
    return {
      productId: GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
      basePlanId: null,
      catalogPlan: null,
    };
  }

  if (typeof rawBasePlanId !== 'string') {
    throw new GooglePlayValidationError(
      'INVALID_BASE_PLAN_ID',
      'El identificador basePlanId debe ser "monthly", "annual" o null.',
      400
    );
  }

  const basePlanId = rawBasePlanId.trim().toLowerCase();
  if (basePlanId !== 'monthly' && basePlanId !== 'annual') {
    throw new GooglePlayValidationError(
      'INVALID_BASE_PLAN_ID',
      'El identificador basePlanId debe ser "monthly" o "annual".',
      400
    );
  }

  return {
    productId: GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
    basePlanId,
    catalogPlan: GOOGLE_PLAY_CATALOG[basePlanId],
  };
}

let cachedAuth: GoogleAuth | null = null;
let cachedOidcClient: OAuth2Client | null = null;

function getGooglePlayAuth(): GoogleAuth {
  if (!cachedAuth) {
    cachedAuth = new GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
  }
  return cachedAuth;
}

function getPubSubOidcClient(): OAuth2Client {
  if (!cachedOidcClient) {
    cachedOidcClient = new OAuth2Client();
  }
  return cachedOidcClient;
}

export function createGooglePlayApiClient(
  options: { timeoutMs?: number } = {}
): GooglePlayDeveloperApiClient {
  const timeoutMs = options.timeoutMs ?? 12000;

  async function getAccessToken(): Promise<string> {
    const auth = getGooglePlayAuth();
    const token = await auth.getAccessToken();
    if (!token) {
      throw new GooglePlayApiError(
        'GOOGLE_PLAY_AUTH_UNAVAILABLE',
        'No se pudo obtener token ADC para Google Play Developer API.',
        503
      );
    }
    return token;
  }

  return {
    async getSubscriptionPurchaseV2({ packageName, purchaseToken }) {
      const accessToken = await getAccessToken();
      const url =
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/` +
        `${encodeURIComponent(packageName)}/purchases/subscriptionsv2/tokens/` +
        `${encodeURIComponent(purchaseToken)}`;

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.name === 'TimeoutError');
        throw new GooglePlayApiError(
          isAbort ? 'GOOGLE_PLAY_API_TIMEOUT' : 'GOOGLE_PLAY_API_UNREACHABLE',
          'No se pudo consultar la suscripción con Google Play Developer API.',
          502
        );
      }

      if (!response.ok) {
        const status = response.status;
        if (status === 404 || status === 410) {
          throw new GooglePlayApiError(
            'GOOGLE_PLAY_PURCHASE_NOT_FOUND',
            'La compra indicada no existe o ya no es válida en Google Play.',
            404,
            status
          );
        }
        if (status === 400) {
          throw new GooglePlayApiError(
            'GOOGLE_PLAY_INVALID_PURCHASE_TOKEN',
            'Google Play rechazó el token de compra recibido.',
            400,
            status
          );
        }
        if (status === 401 || status === 403) {
          throw new GooglePlayApiError(
            'GOOGLE_PLAY_API_FORBIDDEN',
            'La cuenta de servicio del servidor no tiene permisos en Google Play Developer API.',
            503,
            status
          );
        }
        throw new GooglePlayApiError(
          'GOOGLE_PLAY_API_ERROR',
          'Error al consultar el estado de la suscripción en Google Play.',
          502,
          status
        );
      }

      return (await response.json()) as GooglePlaySubscriptionPurchaseV2;
    },

    async acknowledgeSubscription({
      packageName,
      subscriptionId,
      purchaseToken,
      developerPayload,
    }) {
      const accessToken = await getAccessToken();
      const url =
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/` +
        `${encodeURIComponent(packageName)}/purchases/subscriptions/` +
        `${encodeURIComponent(subscriptionId)}/tokens/` +
        `${encodeURIComponent(purchaseToken)}:acknowledge`;

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(
            developerPayload ? { developerPayload } : {}
          ),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const isAbort =
          err instanceof Error &&
          (err.name === 'AbortError' || err.name === 'TimeoutError');
        throw new GooglePlayApiError(
          isAbort ? 'GOOGLE_PLAY_ACKNOWLEDGE_TIMEOUT' : 'GOOGLE_PLAY_ACKNOWLEDGE_FAILED',
          'No se pudo reconocer (acknowledge) la compra en Google Play.',
          502
        );
      }

      if (!response.ok) {
        const status = response.status;
        if (status === 401 || status === 403) {
          throw new GooglePlayApiError(
            'GOOGLE_PLAY_API_FORBIDDEN',
            'La cuenta de servicio no tiene permiso para reconocer compras en Google Play.',
            503,
            status
          );
        }
        throw new GooglePlayApiError(
          'GOOGLE_PLAY_ACKNOWLEDGE_FAILED',
          'Google Play devolvió un error al reconocer la suscripción.',
          502,
          status
        );
      }
    },
  };
}

export async function verifyPubSubOidcToken(params: {
  idToken: string;
  expectedAudience: string;
  expectedServiceAccountEmail: string;
}): Promise<VerifiedPubSubOidcClaims> {
  const client = getPubSubOidcClient();
  const ticket = await client.verifyIdToken({
    idToken: params.idToken,
    audience: params.expectedAudience,
  });
  const payload = ticket.getPayload();
  if (!payload) {
    throw new GooglePlayValidationError(
      'RTDN_AUTH_INVALID',
      'Token OIDC de Pub/Sub vacío o inválido.',
      401
    );
  }

  const issuer = typeof payload.iss === 'string' ? payload.iss : '';
  if (issuer !== 'accounts.google.com' && issuer !== 'https://accounts.google.com') {
    throw new GooglePlayValidationError(
      'RTDN_AUTH_INVALID',
      'Emisor OIDC no autorizado para notificaciones RTDN.',
      401
    );
  }

  const audience = typeof payload.aud === 'string' ? payload.aud : '';
  if (audience !== params.expectedAudience) {
    throw new GooglePlayValidationError(
      'RTDN_AUTH_INVALID',
      'Audiencia OIDC no coincidente con el endpoint RTDN.',
      403
    );
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = Boolean(payload.email_verified);
  if (!emailVerified || !email) {
    throw new GooglePlayValidationError(
      'RTDN_AUTH_INVALID',
      'La cuenta de servicio emisora de Pub/Sub no tiene correo verificado.',
      403
    );
  }

  if (
    params.expectedServiceAccountEmail &&
    email !== params.expectedServiceAccountEmail.trim().toLowerCase()
  ) {
    throw new GooglePlayValidationError(
      'RTDN_FORBIDDEN',
      'Cuenta de servicio Pub/Sub no autorizada.',
      403
    );
  }

  return {
    email,
    emailVerified,
    audience,
    issuer,
    subject: typeof payload.sub === 'string' ? payload.sub : undefined,
  };
}

export function decodePubSubRtdnEnvelope(
  rawBody: unknown
): DecodedPubSubRtdnEnvelope {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new GooglePlayValidationError(
      'INVALID_RTDN_ENVELOPE',
      'Cuerpo de notificación Pub/Sub inválido.',
      400
    );
  }

  const body = rawBody as Record<string, unknown>;
  const rawMessage = body.message;
  if (!rawMessage || typeof rawMessage !== 'object' || Array.isArray(rawMessage)) {
    throw new GooglePlayValidationError(
      'INVALID_RTDN_ENVELOPE',
      'Falta el objeto message en la notificación Pub/Sub.',
      400
    );
  }

  const msg = rawMessage as Record<string, unknown>;
  const messageId =
    typeof msg.messageId === 'string' && msg.messageId.trim()
      ? msg.messageId.trim().slice(0, 128)
      : '';
  const encodedData = typeof msg.data === 'string' ? msg.data.trim() : '';

  if (!messageId || !encodedData) {
    throw new GooglePlayValidationError(
      'INVALID_RTDN_ENVELOPE',
      'La notificación Pub/Sub debe incluir messageId y data en Base64.',
      400
    );
  }

  let notification: GooglePlayDeveloperNotification;
  try {
    const decodedJson = Buffer.from(encodedData, 'base64').toString('utf8');
    const parsed = JSON.parse(decodedJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Not a JSON object');
    }
    notification = parsed as GooglePlayDeveloperNotification;
  } catch {
    throw new GooglePlayValidationError(
      'INVALID_RTDN_DATA',
      'No se pudo decodificar el payload Base64 de Google Play RTDN.',
      400
    );
  }

  return {
    messageId,
    publishTime:
      typeof msg.publishTime === 'string' ? msg.publishTime.trim() : null,
    subscription:
      typeof body.subscription === 'string' ? body.subscription.trim() : null,
    notification,
  };
}

export interface EvaluatedGooglePlaySubscription {
  entitled: boolean;
  plan: ServerPlanId;
  planTier: ServerPlanTier;
  dailyAiLimit: number;
  subscriptionStatus: ServerSubscriptionStatus;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  shouldAcknowledge: boolean;
  alreadyAcknowledged: boolean;
  productId: string;
  basePlanId: GooglePlayBasePlanId;
  expiryTimeMs: number;
  linkedPurchaseTokenHash: string | null;
  obfuscatedExternalAccountId: string | null;
  record: ServerGooglePlaySubscriptionRecord;
}

export function evaluateGooglePlaySubscriptionV2(params: {
  subscription: GooglePlaySubscriptionPurchaseV2;
  expectedPackageName: string;
  expectedProductId?: string;
  expectedBasePlanId?: GooglePlayBasePlanId;
  purchaseTokenHash: string;
  notificationType?: number | null;
  eventTimeMillis?: number | null;
  nowMs?: number;
}): EvaluatedGooglePlaySubscription {
  const nowMs = params.nowMs ?? Date.now();
  const sub = params.subscription;
  const rawState =
    typeof sub.subscriptionState === 'string' ? sub.subscriptionState.trim() : '';

  if (!rawState) {
    throw new GooglePlayValidationError(
      'GOOGLE_PLAY_INVALID_RESPONSE',
      'Google Play no devolvió subscriptionState.',
      502
    );
  }

  const lineItems = Array.isArray(sub.lineItems) ? sub.lineItems : [];
  if (lineItems.length === 0) {
    throw new GooglePlayValidationError(
      'GOOGLE_PLAY_MISSING_LINE_ITEMS',
      'Google Play no devolvió elementos lineItems en la suscripción.',
      422
    );
  }

  const targetProductId = params.expectedProductId || GOOGLE_PLAY_PREMIUM_PRODUCT_ID;
  const matchingItem =
    lineItems.find((item) => item?.productId === targetProductId) ?? null;

  if (!matchingItem) {
    throw new GooglePlayValidationError(
      'PRODUCT_MISMATCH',
      'La suscripción devuelta por Google Play no coincide con finantool_premium.',
      400
    );
  }

  const actualBasePlanRaw =
    typeof matchingItem.offerDetails?.basePlanId === 'string'
      ? matchingItem.offerDetails.basePlanId.trim().toLowerCase()
      : '';

  if (params.expectedBasePlanId) {
    if (actualBasePlanRaw !== params.expectedBasePlanId) {
      throw new GooglePlayValidationError(
        'BASE_PLAN_MISMATCH',
        'El basePlanId devuelto por Google Play no coincide con el plan solicitado.',
        400
      );
    }
  }

  const resolvedBasePlanId: GooglePlayBasePlanId =
    actualBasePlanRaw === 'annual'
      ? 'annual'
      : actualBasePlanRaw === 'monthly'
        ? 'monthly'
        : (() => {
            throw new GooglePlayValidationError(
              'UNSUPPORTED_BASE_PLAN',
              'La suscripción de Google Play no pertenece a los planes monthly o annual.',
              400
            );
          })();

  const rawExpiry =
    typeof matchingItem.expiryTime === 'string' ? matchingItem.expiryTime.trim() : '';
  const expiryTimeMs = Date.parse(rawExpiry);
  if (!rawExpiry || !Number.isFinite(expiryTimeMs)) {
    throw new GooglePlayValidationError(
      'INVALID_EXPIRY_TIME',
      'La suscripción de Google Play no contiene una fecha de expiración válida.',
      422
    );
  }

  const expiryIso = new Date(expiryTimeMs).toISOString();
  const startTimeIso =
    typeof sub.startTime === 'string' && Number.isFinite(Date.parse(sub.startTime))
      ? new Date(Date.parse(sub.startTime)).toISOString()
      : null;

  const autoRenewEnabled = Boolean(
    matchingItem.autoRenewingPlan?.autoRenewEnabled === true
  );
  const acknowledgementState =
    typeof sub.acknowledgementState === 'string' && sub.acknowledgementState.trim()
      ? sub.acknowledgementState.trim()
      : 'ACKNOWLEDGEMENT_STATE_UNSPECIFIED';
  const alreadyAcknowledged =
    acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
  const isAckPending =
    acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING';

  const isRevokedNotification =
    params.notificationType === GOOGLE_PLAY_RTDN_TYPES.REVOKED;

  let entitled = false;
  let subscriptionStatus: ServerSubscriptionStatus = 'none';
  let playStatus: ServerGooglePlaySubscriptionRecord['status'] = 'expired';
  let cancelAtPeriodEnd = false;
  let shouldAcknowledge = false;

  switch (rawState) {
    case 'SUBSCRIPTION_STATE_PENDING':
    case 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED': {
      entitled = false;
      subscriptionStatus = 'incomplete';
      playStatus = 'pending';
      cancelAtPeriodEnd = false;
      shouldAcknowledge = false;
      break;
    }

    case 'SUBSCRIPTION_STATE_ACTIVE': {
      if (isRevokedNotification) {
        entitled = false;
        subscriptionStatus = 'revoked';
        playStatus = 'revoked';
        cancelAtPeriodEnd = true;
      } else if (expiryTimeMs > nowMs) {
        entitled = true;
        subscriptionStatus = 'active';
        playStatus = 'active';
        cancelAtPeriodEnd = !autoRenewEnabled;
        shouldAcknowledge = isAckPending;
      } else {
        entitled = false;
        subscriptionStatus = 'expired';
        playStatus = 'expired';
        cancelAtPeriodEnd = !autoRenewEnabled;
      }
      break;
    }

    case 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD':
    case 'SUBSCRIPTION_STATE_GRACE_PERIOD': {
      if (isRevokedNotification) {
        entitled = false;
        subscriptionStatus = 'revoked';
        playStatus = 'revoked';
        cancelAtPeriodEnd = true;
      } else if (expiryTimeMs > nowMs) {
        entitled = true;
        subscriptionStatus = 'grace_period';
        playStatus = 'grace_period';
        cancelAtPeriodEnd = !autoRenewEnabled;
        shouldAcknowledge = isAckPending;
      } else {
        entitled = false;
        subscriptionStatus = 'expired';
        playStatus = 'expired';
        cancelAtPeriodEnd = !autoRenewEnabled;
      }
      break;
    }

    case 'SUBSCRIPTION_STATE_CANCELED': {
      cancelAtPeriodEnd = true;
      if (isRevokedNotification) {
        entitled = false;
        subscriptionStatus = 'revoked';
        playStatus = 'revoked';
      } else if (expiryTimeMs > nowMs) {
        // Cancellation before end of paid period preserves Premium until expiryTime.
        entitled = true;
        subscriptionStatus = 'canceled';
        playStatus = 'canceled';
        shouldAcknowledge = isAckPending;
      } else {
        entitled = false;
        subscriptionStatus = 'expired';
        playStatus = 'expired';
      }
      break;
    }

    case 'SUBSCRIPTION_STATE_PAUSED': {
      entitled = false;
      subscriptionStatus = 'paused';
      playStatus = 'paused';
      cancelAtPeriodEnd = false;
      shouldAcknowledge = false;
      break;
    }

    case 'SUBSCRIPTION_STATE_ON_HOLD': {
      entitled = false;
      subscriptionStatus = 'on_hold';
      playStatus = 'on_hold';
      cancelAtPeriodEnd = false;
      shouldAcknowledge = false;
      break;
    }

    case 'SUBSCRIPTION_STATE_EXPIRED': {
      entitled = false;
      subscriptionStatus = isRevokedNotification ? 'revoked' : 'expired';
      playStatus = isRevokedNotification ? 'revoked' : 'expired';
      cancelAtPeriodEnd = !autoRenewEnabled;
      shouldAcknowledge = false;
      break;
    }

    default: {
      entitled = false;
      subscriptionStatus = 'expired';
      playStatus = 'expired';
      cancelAtPeriodEnd = true;
      shouldAcknowledge = false;
      break;
    }
  }

  const plan: ServerPlanId = entitled ? 'premium' : 'free';
  const planTier: ServerPlanTier = entitled ? 'PREMIUM' : 'FREE';
  const dailyAiLimit = entitled ? 50 : 5;
  const nowIso = new Date(nowMs).toISOString();

  const record: ServerGooglePlaySubscriptionRecord = {
    provider: 'google_play',
    packageName: params.expectedPackageName,
    productId: targetProductId,
    basePlanId: resolvedBasePlanId,
    status: playStatus,
    googlePlayState: rawState,
    active: entitled,
    autoRenewEnabled,
    cancelAtPeriodEnd,
    acknowledgementState,
    startTime: startTimeIso,
    expiryTime: expiryIso,
    currentPeriodEnd: expiryIso,
    latestOrderId:
      typeof sub.latestOrderId === 'string' && sub.latestOrderId.trim()
        ? sub.latestOrderId.trim().slice(0, 128)
        : null,
    purchaseTokenHash: params.purchaseTokenHash,
    isTestPurchase: Boolean(sub.testPurchaseContext),
    lastVerifiedAt: nowIso,
    lastNotificationType: params.notificationType ?? null,
    lastEventTimeMillis: params.eventTimeMillis ?? null,
  };

  const rawLinkedToken =
    typeof sub.linkedPurchaseToken === 'string' ? sub.linkedPurchaseToken.trim() : '';
  const linkedPurchaseTokenHash =
    rawLinkedToken.length > 0 ? hashPurchaseToken(rawLinkedToken) : null;

  const rawObfuscatedUid =
    typeof sub.externalAccountIdentifiers?.obfuscatedExternalAccountId === 'string'
      ? sub.externalAccountIdentifiers.obfuscatedExternalAccountId.trim()
      : '';
  const obfuscatedExternalAccountId =
    rawObfuscatedUid.length > 0 ? rawObfuscatedUid : null;

  return {
    entitled,
    plan,
    planTier,
    dailyAiLimit,
    subscriptionStatus,
    cancelAtPeriodEnd,
    currentPeriodEnd: expiryIso,
    shouldAcknowledge,
    alreadyAcknowledged,
    productId: targetProductId,
    basePlanId: resolvedBasePlanId,
    expiryTimeMs,
    linkedPurchaseTokenHash,
    obfuscatedExternalAccountId,
    record,
  };
}
