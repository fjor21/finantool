import type { ActionCodeSettings, User } from 'firebase/auth';
import type { StripeProductChoice } from './billingApi';

export const PRODUCTION_APP_URL = 'https://finantool.ai.studio';
export const AUTH_ACTION_PATH = '/auth/action';
export const EMAIL_VERIFIED_QUERY_PARAM = 'emailVerified';
export const RESEND_VERIFICATION_COOLDOWN_MS = 60_000;
export const PENDING_CHECKOUT_TTL_MS = 30 * 60_000;

const RESEND_COOLDOWN_STORAGE_PREFIX = 'finantool_verify_resend_ts_v1:';
const PENDING_CHECKOUT_STORAGE_KEY = 'finantool_pending_checkout_v1';

const inMemoryResendTimestamps = new Map<string, number>();

export type VerificationUiStatus =
  | 'idle'
  | 'email_sent'
  | 'pending'
  | 'verified'
  | 'error';

export type AuthActionResultStatus =
  | 'verified'
  | 'expired'
  | 'invalid'
  | 'error';

export interface AuthActionParams {
  mode: string | null;
  oobCode: string | null;
  continueUrl: string | null;
}

export interface AuthActionProcessResult {
  status: AuthActionResultStatus;
  title: string;
  message: string;
  redirectUrl: string;
  emailVerified: boolean;
  sessionRefreshed: boolean;
  errorCode?: string;
}

export interface PendingCheckoutIntent {
  product: StripeProductChoice;
  createdAt: number;
}

export interface BuildActionCodeOptions {
  baseUrl?: string;
  returnHash?: string;
}

export class VerificationCooldownError extends Error {
  readonly code = 'auth/verification-cooldown';
  readonly remainingSeconds: number;

  constructor(remainingSeconds: number) {
    super(
      `Ya hemos enviado un correo de verificación recientemente. Espera ${remainingSeconds} s antes de solicitar otro.`
    );
    this.name = 'VerificationCooldownError';
    this.remainingSeconds = remainingSeconds;
  }
}

export interface SendVerificationDeps {
  sendEmailVerificationFn: (
    user: User,
    actionCodeSettings: ActionCodeSettings
  ) => Promise<void>;
  nowMs?: number;
  cooldownMs?: number;
  actionCodeOptions?: BuildActionCodeOptions;
}

export interface SendVerificationResult {
  sent: true;
  cooldownSeconds: number;
  continueUrl: string;
}

export interface ReloadableAuthUser {
  uid?: string;
  email?: string | null;
  emailVerified: boolean;
  reload?: () => Promise<void>;
  getIdToken?: (forceRefresh?: boolean) => Promise<string>;
}

export interface ProcessAuthActionDeps {
  applyActionCodeFn: (oobCode: string) => Promise<void>;
  getCurrentUser?: () => ReloadableAuthUser | null;
  currentOrigin?: string | null;
  pendingCheckout?: PendingCheckoutIntent | null;
}

function normalizeCooldownKey(rawKey: string | null | undefined): string {
  const trimmed = (rawKey || '').trim().toLowerCase();
  return trimmed || 'default';
}

function readStorageNumber(storageKey: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeStorageNumber(storageKey: string, value: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(storageKey, String(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function removeStorageItem(storageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}

function sanitizeReturnHash(rawHash?: string): string {
  if (!rawHash) return '';
  const cleaned = rawHash.trim().replace(/^#/, '');
  if (!/^[a-z0-9_-]{1,40}$/i.test(cleaned)) {
    return '';
  }
  return `#${cleaned.toLowerCase()}`;
}

export function buildEmailVerificationActionCodeSettings(
  options: BuildActionCodeOptions = {}
): ActionCodeSettings {
  let origin = PRODUCTION_APP_URL;

  if (options.baseUrl) {
    try {
      const parsed = new URL(options.baseUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        origin = parsed.origin;
      }
    } catch {
      origin = PRODUCTION_APP_URL;
    }
  }

  const safeHash = sanitizeReturnHash(options.returnHash);
  const url = `${origin}/?${EMAIL_VERIFIED_QUERY_PARAM}=1${safeHash}`;

  return {
    url,
    handleCodeInApp: false,
  };
}

export function getResendCooldownRemainingSeconds(
  userKey: string | null | undefined,
  nowMs: number = Date.now(),
  cooldownMs: number = RESEND_VERIFICATION_COOLDOWN_MS
): number {
  const key = normalizeCooldownKey(userKey);
  const memTs = inMemoryResendTimestamps.get(key) ?? null;
  const storageTs = readStorageNumber(
    `${RESEND_COOLDOWN_STORAGE_PREFIX}${key}`
  );
  const lastSentAt = Math.max(memTs ?? 0, storageTs ?? 0);
  if (!lastSentAt) return 0;

  const elapsed = nowMs - lastSentAt;
  if (elapsed >= cooldownMs) {
    return 0;
  }
  return Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000));
}

export function recordVerificationEmailSent(
  userKey: string | null | undefined,
  nowMs: number = Date.now()
): void {
  const key = normalizeCooldownKey(userKey);
  inMemoryResendTimestamps.set(key, nowMs);
  writeStorageNumber(`${RESEND_COOLDOWN_STORAGE_PREFIX}${key}`, nowMs);
}

export function clearVerificationCooldown(
  userKey?: string | null
): void {
  if (!userKey) {
    for (const key of inMemoryResendTimestamps.keys()) {
      removeStorageItem(`${RESEND_COOLDOWN_STORAGE_PREFIX}${key}`);
    }
    inMemoryResendTimestamps.clear();
    return;
  }
  const key = normalizeCooldownKey(userKey);
  inMemoryResendTimestamps.delete(key);
  removeStorageItem(`${RESEND_COOLDOWN_STORAGE_PREFIX}${key}`);
}

export async function sendVerificationEmailWithCooldown(
  user: User,
  deps: SendVerificationDeps
): Promise<SendVerificationResult> {
  const nowMs = deps.nowMs ?? Date.now();
  const cooldownMs = deps.cooldownMs ?? RESEND_VERIFICATION_COOLDOWN_MS;
  const key = user.uid || user.email || 'default';

  const remainingSeconds = getResendCooldownRemainingSeconds(
    key,
    nowMs,
    cooldownMs
  );
  if (remainingSeconds > 0) {
    throw new VerificationCooldownError(remainingSeconds);
  }

  const actionCodeSettings = buildEmailVerificationActionCodeSettings(
    deps.actionCodeOptions
  );

  await deps.sendEmailVerificationFn(user, actionCodeSettings);
  recordVerificationEmailSent(key, nowMs);

  return {
    sent: true,
    cooldownSeconds: Math.ceil(cooldownMs / 1000),
    continueUrl: actionCodeSettings.url,
  };
}

export function parseAuthActionParams(search: string): AuthActionParams {
  const cleanSearch = typeof search === 'string' ? search.replace(/^\?/, '') : '';
  const params = new URLSearchParams(cleanSearch);
  const mode = params.get('mode')?.trim() || null;
  const oobCode = params.get('oobCode')?.trim() || null;
  const continueUrl = params.get('continueUrl')?.trim() || null;
  return { mode, oobCode, continueUrl };
}

export function resolveSafePostVerificationRedirect(
  rawContinueUrl: string | null | undefined,
  currentOrigin?: string | null,
  fallbackHash?: string
): string {
  const allowedOrigins = new Set<string>([PRODUCTION_APP_URL]);
  if (currentOrigin) {
    try {
      const parsedOrigin = new URL(currentOrigin);
      if (
        parsedOrigin.protocol === 'https:' ||
        parsedOrigin.protocol === 'http:'
      ) {
        allowedOrigins.add(parsedOrigin.origin);
      }
    } catch {
      // Ignore malformed currentOrigin
    }
  }

  const preferredOrigin =
    currentOrigin && allowedOrigins.has(currentOrigin)
      ? currentOrigin
      : PRODUCTION_APP_URL;

  const safeFallbackHash = sanitizeReturnHash(fallbackHash);
  const fallbackUrl = `${preferredOrigin}/?${EMAIL_VERIFIED_QUERY_PARAM}=1${safeFallbackHash}`;

  if (!rawContinueUrl) {
    return fallbackUrl;
  }

  try {
    const parsed = new URL(rawContinueUrl, preferredOrigin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallbackUrl;
    }
    if (!allowedOrigins.has(parsed.origin)) {
      return fallbackUrl;
    }

    // Never redirect back into /auth/action or carry sensitive Firebase action params
    const targetPath =
      parsed.pathname === AUTH_ACTION_PATH ? '/' : parsed.pathname || '/';
    const safeParams = new URLSearchParams(parsed.search);
    safeParams.delete('oobCode');
    safeParams.delete('apiKey');
    safeParams.delete('mode');
    safeParams.delete('continueUrl');
    safeParams.set(EMAIL_VERIFIED_QUERY_PARAM, '1');

    const resolvedHash =
      sanitizeReturnHash(parsed.hash) || safeFallbackHash;

    // If currentOrigin is a local dev/preview origin and continueUrl points to production,
    // stay on currentOrigin only when explicitly running on localhost/preview.
    const finalOrigin =
      currentOrigin &&
      allowedOrigins.has(currentOrigin) &&
      currentOrigin !== PRODUCTION_APP_URL &&
      parsed.origin === PRODUCTION_APP_URL
        ? currentOrigin
        : parsed.origin;

    return `${finalOrigin}${targetPath}?${safeParams.toString()}${resolvedHash}`;
  } catch {
    return fallbackUrl;
  }
}

export async function refreshUserVerificationSession<
  TUser extends ReloadableAuthUser,
>(
  user: TUser | null | undefined,
  getLatestUser?: () => TUser | null | undefined
): Promise<{
  user: TUser | null;
  emailVerified: boolean;
  idToken: string | null;
}> {
  if (!user) {
    return { user: null, emailVerified: false, idToken: null };
  }

  if (typeof user.reload === 'function') {
    await user.reload();
  }

  const refreshedUser = (getLatestUser ? getLatestUser() : null) ?? user;
  let idToken: string | null = null;
  if (typeof refreshedUser.getIdToken === 'function') {
    idToken = await refreshedUser.getIdToken(true);
  }

  return {
    user: refreshedUser,
    emailVerified: Boolean(refreshedUser.emailVerified),
    idToken,
  };
}

function extractAuthErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '').trim();
  }
  return '';
}

export async function processEmailVerificationAction(
  search: string,
  deps: ProcessAuthActionDeps
): Promise<AuthActionProcessResult> {
  const { mode, oobCode, continueUrl } = parseAuthActionParams(search);
  const fallbackHash = deps.pendingCheckout ? 'precios' : undefined;
  const redirectUrl = resolveSafePostVerificationRedirect(
    continueUrl,
    deps.currentOrigin,
    fallbackHash
  );

  if (mode !== 'verifyEmail' || !oobCode) {
    return {
      status: 'invalid',
      title: 'Enlace de verificación no válido',
      message:
        'El enlace de verificación está incompleto o no corresponde a una solicitud válida de confirmación de correo.',
      redirectUrl,
      emailVerified: false,
      sessionRefreshed: false,
      errorCode: mode !== 'verifyEmail' ? 'UNSUPPORTED_MODE' : 'MISSING_OOB_CODE',
    };
  }

  try {
    // Security: never log or include oobCode in messages, telemetry, or errors.
    await deps.applyActionCodeFn(oobCode);

    let sessionRefreshed = false;
    let emailVerified = true;

    const currentUser = deps.getCurrentUser ? deps.getCurrentUser() : null;
    if (currentUser) {
      const refreshed = await refreshUserVerificationSession(
        currentUser,
        deps.getCurrentUser
      );
      sessionRefreshed = true;
      emailVerified = refreshed.emailVerified;
    }

    return {
      status: 'verified',
      title: 'Correo verificado correctamente',
      message:
        'Tu dirección de correo electrónico ha sido confirmada. Te redirigimos automáticamente a FinanTool.',
      redirectUrl,
      emailVerified,
      sessionRefreshed,
    };
  } catch (error) {
    const code = extractAuthErrorCode(error);

    if (code === 'auth/expired-action-code') {
      return {
        status: 'expired',
        title: 'El enlace de verificación ha caducado',
        message:
          'Este enlace de verificación ya ha expirado por seguridad. Solicita un nuevo correo de verificación para confirmar tu cuenta.',
        redirectUrl,
        emailVerified: false,
        sessionRefreshed: false,
        errorCode: code,
      };
    }

    if (code === 'auth/invalid-action-code') {
      // Check if the currently signed-in user is already verified (e.g. double-click on email link)
      const currentUser = deps.getCurrentUser ? deps.getCurrentUser() : null;
      if (currentUser) {
        try {
          const refreshed = await refreshUserVerificationSession(
            currentUser,
            deps.getCurrentUser
          );
          if (refreshed.emailVerified) {
            return {
              status: 'verified',
              title: 'Tu correo ya está verificado',
              message:
                'Este enlace ya había sido utilizado y tu cuenta ya figura como verificada. Volviendo a FinanTool.',
              redirectUrl,
              emailVerified: true,
              sessionRefreshed: true,
            };
          }
        } catch {
          // Fall through to invalid status below
        }
      }

      return {
        status: 'invalid',
        title: 'Enlace inválido o ya utilizado',
        message:
          'El código de verificación no es válido o ya se ha usado anteriormente. Si tu correo sigue pendiente, solicita un nuevo enlace.',
        redirectUrl,
        emailVerified: false,
        sessionRefreshed: false,
        errorCode: code,
      };
    }

    if (code === 'auth/user-disabled') {
      return {
        status: 'error',
        title: 'Cuenta deshabilitada',
        message:
          'Esta cuenta ha sido deshabilitada y no puede completar la verificación.',
        redirectUrl,
        emailVerified: false,
        sessionRefreshed: false,
        errorCode: code,
      };
    }

    if (code === 'auth/user-not-found') {
      return {
        status: 'error',
        title: 'Cuenta no encontrada',
        message:
          'No hemos encontrado la cuenta asociada a este enlace de verificación.',
        redirectUrl,
        emailVerified: false,
        sessionRefreshed: false,
        errorCode: code,
      };
    }

    return {
      status: 'error',
      title: 'No se pudo verificar el correo',
      message:
        'Ocurrió un error al validar tu enlace de verificación. Inténtalo de nuevo o solicita un nuevo correo desde FinanTool.',
      redirectUrl,
      emailVerified: false,
      sessionRefreshed: false,
      errorCode: code || 'VERIFICATION_FAILED',
    };
  }
}

export function savePendingCheckoutIntent(
  product: StripeProductChoice,
  nowMs: number = Date.now()
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingCheckoutIntent = { product, createdAt: nowMs };
    window.sessionStorage.setItem(
      PENDING_CHECKOUT_STORAGE_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage errors
  }
}

export function peekPendingCheckoutIntent(
  nowMs: number = Date.now()
): PendingCheckoutIntent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCheckoutIntent>;
    if (
      (parsed.product !== 'premium' && parsed.product !== 'kit') ||
      typeof parsed.createdAt !== 'number' ||
      !Number.isFinite(parsed.createdAt)
    ) {
      window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    if (nowMs - parsed.createdAt > PENDING_CHECKOUT_TTL_MS) {
      window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    return {
      product: parsed.product,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingCheckoutIntent(): void {
  removeStorageItem(PENDING_CHECKOUT_STORAGE_KEY);
}

export function consumePendingCheckoutIntent(
  nowMs: number = Date.now()
): PendingCheckoutIntent | null {
  const intent = peekPendingCheckoutIntent(nowMs);
  clearPendingCheckoutIntent();
  return intent;
}
