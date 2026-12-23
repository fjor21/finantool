import { type User } from 'firebase/auth';
import { type FinanToolPersistedState } from '../hooks/useFinanToolState';
import { type SavedScenarioRecord } from '../utils/scenarios';
import {
  type PurchasePlanInputs,
  type PurchasePlanSavingsSnapshot,
} from '../utils/purchasePlanEngine';
import {
  EMPTY_FREE_ENTITLEMENTS,
  resolveUserEntitlements,
  type UserEntitlements,
} from '../utils/entitlements';

export type StripeProductChoice = 'premium' | 'kit';

export type SubscriptionStatusType =
  | 'none'
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete';

export interface BillingAccountMeta {
  subscriptionStatus: SubscriptionStatusType;
  hasBillingCustomer: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

export const EMPTY_BILLING_ACCOUNT_META: BillingAccountMeta = {
  subscriptionStatus: 'none',
  hasBillingCustomer: false,
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
};

export interface AccountEntitlementsResponse {
  entitlements: UserEntitlements;
  billing: BillingAccountMeta;
  emailVerified: boolean;
}

export interface CheckoutSessionStatusResponse {
  sessionId: string;
  product: StripeProductChoice | null;
  checkoutStatus: string | null;
  paymentStatus: string;
  webhookConfirmed: boolean;
  state: 'completed' | 'pending_webhook' | 'expired';
  account: AccountEntitlementsResponse;
}

export interface KitChecklistItemDto {
  id: string;
  title: string;
  detail: string;
}

export interface KitChecklistSectionDto {
  id: 'financial_prep' | 'mortgage_docs' | 'property_visit' | 'pre_signing';
  number: string;
  title: string;
  subtitle: string;
  items: KitChecklistItemDto[];
}

export interface KitProtectedContentResponse {
  sections: KitChecklistSectionDto[];
  practicalRules: string[];
}

export class BillingApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 500) {
    super(message);
    this.name = 'BillingApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface BillingApiDeps {
  fetchFn?: typeof fetch;
  redirectFn?: (url: string) => void;
  getIdTokenFn?: (user: User, forceRefresh?: boolean) => Promise<string>;
  allowServerRecovery?: boolean;
}

function defaultRedirect(url: string): void {
  if (typeof window !== 'undefined') {
    window.location.assign(url);
  }
}

async function defaultGetIdToken(
  user: User,
  forceRefresh = false
): Promise<string> {
  return user.getIdToken(forceRefresh);
}

function normalizeSubscriptionStatus(raw: unknown): SubscriptionStatusType {
  switch (raw) {
    case 'active':
    case 'trialing':
    case 'past_due':
    case 'canceled':
    case 'incomplete':
    case 'none':
      return raw;
    default:
      return 'none';
  }
}

export function mapServerAccountPayload(
  raw: unknown
): AccountEntitlementsResponse {
  if (!raw || typeof raw !== 'object') {
    throw new BillingApiError(
      'INVALID_SERVER_RESPONSE',
      'La respuesta del servidor sobre permisos no es válida.',
      502
    );
  }
  const obj = raw as Record<string, unknown>;
  const flags =
    obj.entitlements && typeof obj.entitlements === 'object'
      ? (obj.entitlements as Record<string, unknown>)
      : {};

  const subscriptionStatus = normalizeSubscriptionStatus(obj.subscriptionStatus);
  const isPremiumPlan =
    obj.plan === 'premium' &&
    (subscriptionStatus === 'active' || subscriptionStatus === 'trialing') &&
    Boolean(flags.propertyComparator);
  const hasPurchasedKit =
    Boolean(obj.hasPurchasedKit) && Boolean(flags.homebuyerKit);

  const entitlements = resolveUserEntitlements({
    source: 'stripe_verified',
    activePlan: isPremiumPlan ? 'premium' : 'free',
    hasPurchasedKit,
  });

  return {
    entitlements,
    billing: {
      subscriptionStatus,
      hasBillingCustomer: Boolean(obj.hasBillingCustomer),
      cancelAtPeriodEnd: Boolean(obj.cancelAtPeriodEnd),
      currentPeriodEnd:
        typeof obj.currentPeriodEnd === 'string' && obj.currentPeriodEnd.trim()
          ? obj.currentPeriodEnd.trim()
          : null,
    },
    emailVerified: Boolean(obj.emailVerified),
  };
}

function requireVerifiedAuthContext(user: User | null | undefined): User {
  if (!user) {
    throw new BillingApiError(
      'AUTH_REQUIRED',
      'Inicia sesión con tu cuenta de FinanTool para continuar.',
      401
    );
  }
  if (!user.emailVerified) {
    throw new BillingApiError(
      'EMAIL_NOT_VERIFIED',
      'Verifica tu correo electrónico antes de iniciar un pago o gestionar tu suscripción.',
      403
    );
  }
  return user;
}

async function resolveFreshVerifiedSession(
  user: User | null | undefined,
  getIdTokenFn: (user: User, forceRefresh?: boolean) => Promise<string>
): Promise<{ user: User; token: string }> {
  if (!user) {
    throw new BillingApiError(
      'AUTH_REQUIRED',
      'Inicia sesión con tu cuenta de FinanTool para continuar.',
      401
    );
  }

  // If the in-memory User object still says unverified, reload from Firebase Auth
  // before blocking so users who just verified in another tab or /auth/action proceed smoothly.
  if (!user.emailVerified && typeof user.reload === 'function') {
    try {
      await user.reload();
    } catch {
      // Keep current state if reload fails transiently; server will remain authoritative.
    }
  }

  const verifiedUser = requireVerifiedAuthContext(user);

  let token: string;
  try {
    // Always force-refresh the ID token before billing operations so the JWT carries
    // the latest email_verified claim verified by Firebase Auth.
    token = await getIdTokenFn(verifiedUser, true);
  } catch {
    throw new BillingApiError(
      'AUTH_TOKEN_ERROR',
      'No se pudo renovar tu token de sesión. Inténtalo de nuevo.',
      401
    );
  }

  return { user: verifiedUser, token };
}

async function parseErrorResponse(res: Response): Promise<BillingApiError> {
  let code = `HTTP_${res.status}`;
  let message =
    res.status === 401
      ? 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
      : res.status === 403
        ? 'No tienes permisos para completar esta acción.'
        : res.status === 404
          ? 'El servicio de facturación no está disponible en esta versión del servidor.'
          : 'No se pudo completar la operación con el servidor.';

  try {
    const data = (await res.json()) as Record<string, unknown>;
    if (typeof data.code === 'string' && data.code.trim()) {
      code = data.code.trim();
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      message = data.error.trim();
    }
  } catch {
    // Non-JSON response
  }

  return new BillingApiError(code, message, res.status);
}

function isAllowedStripeRedirectUrl(rawUrl: unknown, expectedHost: string): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === expectedHost;
  } catch {
    return false;
  }
}

export async function fetchAccountEntitlements(
  user: User | null | undefined,
  options: { forceTokenRefresh?: boolean } = {},
  deps: BillingApiDeps = {}
): Promise<AccountEntitlementsResponse> {
  if (!user) {
    return {
      entitlements: EMPTY_FREE_ENTITLEMENTS,
      billing: EMPTY_BILLING_ACCOUNT_META,
      emailVerified: false,
    };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;

  let token: string;
  try {
    token = await getIdTokenFn(user, Boolean(options.forceTokenRefresh));
  } catch {
    throw new BillingApiError(
      'AUTH_TOKEN_ERROR',
      'No se pudo validar tu credencial de sesión.',
      401
    );
  }

  let res: Response;
  try {
    res = await fetchFn('/api/account/entitlements', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'No se pudo conectar con el servidor para verificar tus permisos.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const payload = await res.json();
  return mapServerAccountPayload(payload);
}

export async function startStripeCheckout(
  user: User | null | undefined,
  product: StripeProductChoice,
  deps: BillingApiDeps = {}
): Promise<string> {
  const fetchFn = deps.fetchFn ?? fetch;
  const redirectFn = deps.redirectFn ?? defaultRedirect;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;

  const { token } = await resolveFreshVerifiedSession(user, getIdTokenFn);

  let res: Response;
  try {
    res = await fetchFn('/api/stripe/create-checkout-session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      // Security: send ONLY the catalog product identifier. Never price, amount, or customerId.
      body: JSON.stringify({ product }),
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'Error de conexión al iniciar la pasarela de pago Stripe.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const data = (await res.json()) as { url?: unknown };
  if (!isAllowedStripeRedirectUrl(data?.url, 'checkout.stripe.com')) {
    throw new BillingApiError(
      'INVALID_CHECKOUT_URL',
      'El servidor no devolvió una URL válida de Stripe Checkout.',
      502
    );
  }

  redirectFn(data.url);
  return data.url;
}

export async function openStripePortal(
  user: User | null | undefined,
  hasBillingCustomer: boolean,
  deps: BillingApiDeps = {}
): Promise<string> {
  const fetchFn = deps.fetchFn ?? fetch;
  const redirectFn = deps.redirectFn ?? defaultRedirect;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;

  const { token } = await resolveFreshVerifiedSession(user, getIdTokenFn);
  if (!hasBillingCustomer && !deps.allowServerRecovery) {
    throw new BillingApiError(
      'STRIPE_CUSTOMER_NOT_FOUND',
      'Todavía no tienes ningún pago o suscripción asociada para gestionar en el portal.',
      400
    );
  }

  let res: Response;
  try {
    res = await fetchFn('/api/stripe/create-portal-session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'Error de conexión al abrir el portal de gestión de suscripción.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const data = (await res.json()) as { url?: unknown };
  if (!isAllowedStripeRedirectUrl(data?.url, 'billing.stripe.com')) {
    throw new BillingApiError(
      'INVALID_PORTAL_URL',
      'El servidor no devolvió una URL válida del portal de facturación.',
      502
    );
  }

  redirectFn(data.url);
  return data.url;
}

export async function fetchCheckoutSessionStatus(
  user: User | null | undefined,
  sessionId: string,
  deps: BillingApiDeps = {}
): Promise<CheckoutSessionStatusResponse> {
  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;

  const cleanSessionId = sessionId.trim();
  if (!/^cs_(test|live)_[a-zA-Z0-9_]+$/.test(cleanSessionId)) {
    throw new BillingApiError(
      'INVALID_CHECKOUT_SESSION_ID',
      'Identificador de sesión de pago no válido.',
      400
    );
  }

  const { token } = await resolveFreshVerifiedSession(user, getIdTokenFn);

  let res: Response;
  try {
    res = await fetchFn(
      `/api/stripe/checkout-session-status?session_id=${encodeURIComponent(
        cleanSessionId
      )}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      }
    );
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'No se pudo comprobar el estado de confirmación del pago.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const raw = (await res.json()) as Record<string, unknown>;
  const account = mapServerAccountPayload(raw.entitlements);
  const product =
    raw.product === 'premium' || raw.product === 'kit' ? raw.product : null;
  const state =
    raw.state === 'completed' ||
    raw.state === 'pending_webhook' ||
    raw.state === 'expired'
      ? raw.state
      : 'pending_webhook';

  return {
    sessionId: String(raw.sessionId || cleanSessionId),
    product,
    checkoutStatus:
      typeof raw.checkoutStatus === 'string' ? raw.checkoutStatus : null,
    paymentStatus: String(raw.paymentStatus || 'unpaid'),
    webhookConfirmed: Boolean(raw.webhookConfirmed),
    state,
    account,
  };
}

export async function fetchProtectedKitContent(
  user: User | null | undefined,
  deps: BillingApiDeps = {}
): Promise<KitProtectedContentResponse> {
  const verifiedUser = requireVerifiedAuthContext(user);
  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;
  const token = await getIdTokenFn(verifiedUser, false);

  let res: Response;
  try {
    res = await fetchFn('/api/kit/content', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'No se pudo cargar el contenido protegido del Kit de Compra.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as KitProtectedContentResponse;
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function extractFilenameFromHeader(
  headerValue: string | null,
  fallbackName: string
): string {
  if (!headerValue) return fallbackName;
  const match = /filename="([^"]+)"/i.exec(headerValue);
  return match && match[1] ? match[1] : fallbackName;
}

export async function downloadProtectedKitFile(
  user: User | null | undefined,
  format: 'pdf' | 'csv' | 'txt',
  state: FinanToolPersistedState,
  comparedScenarios: SavedScenarioRecord[],
  deps: BillingApiDeps = {}
): Promise<void> {
  const verifiedUser = requireVerifiedAuthContext(user);
  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;
  const token = await getIdTokenFn(verifiedUser, false);

  let res: Response;
  try {
    res = await fetchFn('/api/kit/download', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ format, state, comparedScenarios }),
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'Error de red al descargar el archivo del Kit de Compra.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const blob = await res.blob();
  const datePart = new Date().toISOString().slice(0, 10);
  const fallback =
    format === 'pdf'
      ? `FinanTool-Kit-Compra-${datePart}.pdf`
      : format === 'csv'
        ? `FinanTool-Kit-Plantillas-Excel-${datePart}.csv`
        : `FinanTool-Kit-Checklists-${datePart}.txt`;
  const filename = extractFilenameFromHeader(
    res.headers.get('Content-Disposition'),
    fallback
  );
  triggerBrowserBlobDownload(blob, filename);
}

export async function downloadProtectedComparatorCsv(
  user: User | null | undefined,
  mode: 'compared' | 'all',
  records: SavedScenarioRecord[],
  deps: BillingApiDeps = {}
): Promise<void> {
  const verifiedUser = requireVerifiedAuthContext(user);
  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;
  const token = await getIdTokenFn(verifiedUser, false);

  let res: Response;
  try {
    res = await fetchFn('/api/comparator/export-csv', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode, records }),
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'Error de red al exportar los escenarios en CSV.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const blob = await res.blob();
  const datePart = new Date().toISOString().slice(0, 10);
  const fallback =
    mode === 'compared'
      ? `FinanTool-Comparador-Viviendas-${datePart}.csv`
      : `FinanTool-Historial-Escenarios-${datePart}.csv`;
  const filename = extractFilenameFromHeader(
    res.headers.get('Content-Disposition'),
    fallback
  );
  triggerBrowserBlobDownload(blob, filename);
}

export async function downloadProtectedPurchasePlanPdf(
  user: User | null | undefined,
  plan: PurchasePlanInputs,
  snapshots: PurchasePlanSavingsSnapshot[] = [],
  deps: BillingApiDeps = {}
): Promise<void> {
  const verifiedUser = requireVerifiedAuthContext(user);
  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;
  const token = await getIdTokenFn(verifiedUser, false);

  let res: Response;
  try {
    res = await fetchFn('/api/purchase-plan/report-pdf', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ plan, snapshots }),
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'Error de red al descargar el informe PDF personalizado de Mi plan de compra.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const blob = await res.blob();
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = extractFilenameFromHeader(
    res.headers.get('Content-Disposition'),
    `FinanTool-Mi-Plan-Compra-${datePart}.pdf`
  );
  triggerBrowserBlobDownload(blob, filename);
}

export type KitDocumentTypeDto =
  | 'nota_simple'
  | 'contrato_arras'
  | 'oferta_hipotecaria'
  | 'fein'
  | 'escritura_gastos'
  | 'otro';

export interface KitDocumentAnalysisDto {
  documentType: KitDocumentTypeDto;
  documentTypeLabel: string;
  documentSummary: string;
  extractedFacts: Array<{ label: string; value: string; evidence: string }>;
  keyClauses: Array<{ title: string; plainExplanation: string }>;
  reviewChecklist: string[];
  missingOrUnclear: string[];
  legalBoundaryNotice: string;
  analyzedAt: string;
}

export interface KitDocumentAnalyzeResponse {
  analysis: KitDocumentAnalysisDto;
  quota: {
    usedToday: number;
    dailyLimit: number;
    remainingToday: number;
  };
}

export async function analyzeKitDocument(
  user: User | null | undefined,
  payload: {
    consentAccepted: boolean;
    documentTypeHint?: KitDocumentTypeDto;
    fileName?: string;
    mimeType?: string;
    fileBase64?: string;
    pastedText?: string;
  },
  deps: BillingApiDeps = {}
): Promise<KitDocumentAnalyzeResponse> {
  const verifiedUser = requireVerifiedAuthContext(user);
  const fetchFn = deps.fetchFn ?? fetch;
  const getIdTokenFn = deps.getIdTokenFn ?? defaultGetIdToken;
  const token = await getIdTokenFn(verifiedUser, false);

  let res: Response;
  try {
    res = await fetchFn('/api/kit/analyze-document', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new BillingApiError(
      'NETWORK_ERROR',
      'Error de red al enviar el documento para su análisis.',
      0
    );
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as KitDocumentAnalyzeResponse;
}

