import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import {
  createAppCheckMiddleware,
  createFirebaseAuthMiddleware,
  requireEmailVerified,
  type AuthenticatedRequest,
  type VerifyAppCheckTokenFn,
  type VerifyIdTokenFn,
} from '../authMiddleware.ts';
import {
  classifyFirestoreServerError,
  verifyFirebaseAppCheckToken,
} from '../firebaseAdmin.ts';
import {
  AiConfigError,
  AiUpstreamError,
  FINANTOOL_ASSISTANT_DISCLAIMER,
  callGeminiAssistant,
  enforceOutputTextLimit,
  resolveAiServerConfig,
  type AiServerConfig,
  type CallGeminiFn,
} from './aiConfig.ts';
import {
  createFirestoreAiStore,
  getUtcDateKeyAndResetAt,
  type AiQuotaStore,
} from './aiStore.ts';
import { SlidingWindowRateLimiter } from './rateLimiter.ts';
import type {
  AiKillSwitchState,
  AssistantChatRequestPayload,
  AssistantChatSuccessResponse,
  AssistantConsentResponse,
  AssistantHistoryTurn,
  AssistantUsageResponse,
} from './types.ts';

export type { VerifyAppCheckTokenFn } from '../authMiddleware.ts';

export interface AssistantRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  verifyAppCheck?: VerifyAppCheckTokenFn;
  store?: AiQuotaStore;
  callGemini?: CallGeminiFn;
  getConfig?: () => AiServerConfig;
  rateLimiter?: SlidingWindowRateLimiter;
  nowFn?: () => Date;
  killSwitchCacheTtlMs?: number;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const CONVERSATION_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

// Explicit allowlist of non-PII financial simulator keys allowed in context.
// Strips personal identifiers (email, dni, iban, phone, address, tokens, etc.).
const ALLOWED_CONTEXT_KEYS = new Set([
  'propertyPrice',
  'downPaymentAvailable',
  'downPayment',
  'expenseRatePercent',
  'annualInterestRate',
  'durationYears',
  'monthlyNetIncome',
  'monthlyNetHouseholdIncome',
  'monthlyHabitualExpenses',
  'currentSavings',
  'plannedMonthlySavings',
  'annualSavingsYieldPercent',
  'desiredFinancingPercent',
  'community',
  'propertyType',
  'buyersCount',
  'targetPurchaseDate',
  'itpRatePercent',
  'ivaRatePercent',
  'ajdRatePercent',
  'notaryFee',
  'registryFee',
  'agencyFee',
  'appraisalFee',
  'otherFees',
  'loanAmount',
  'monthlyPayment',
  'totalInitialCashNeeded',
  'effortRatioPercent',
  'netWorth',
  'liquidCash',
  'investments',
  'realEstateAssets',
  'totalDebt',
  'monthlyFixedExpenses',
  'monthlyVariableExpenses',
  'monthlyDebtPayments',
  'monthlySavingsCapacity',
  'savingsRatePercent',
  'emergencyFundMonths',
  'debtToIncomePercent',
  'activeGoalTitle',
  'activeGoalTargetEur',
  'activeGoalRequiredMonthlyEur',
  'fireTargetNumber',
  'yearsToFire',
  'decisionSummary',
  'screen',
  'locale',
]);

interface CachedReplyEntry {
  requestHash: string;
  response: AssistantChatSuccessResponse;
  expiresAtMs: number;
}

class InMemoryIdempotentReplyCache {
  private readonly entries = new Map<string, CachedReplyEntry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 15 * 60 * 1000, maxEntries = 1000) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(
    uid: string,
    requestId: string,
    requestHash: string,
    nowMs: number
  ): AssistantChatSuccessResponse | null {
    const key = `${uid}:${requestId}`;
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= nowMs) {
      this.entries.delete(key);
      return null;
    }
    if (entry.requestHash !== requestHash) {
      return null;
    }
    return entry.response;
  }

  set(
    uid: string,
    requestId: string,
    requestHash: string,
    response: AssistantChatSuccessResponse,
    nowMs: number
  ): void {
    const key = `${uid}:${requestId}`;
    if (this.entries.size >= this.maxEntries) {
      for (const [k, v] of this.entries.entries()) {
        if (v.expiresAtMs <= nowMs || this.entries.size >= this.maxEntries) {
          this.entries.delete(k);
        }
        if (this.entries.size < this.maxEntries * 0.8) break;
      }
    }
    this.entries.set(key, {
      requestHash,
      response,
      expiresAtMs: nowMs + this.ttlMs,
    });
  }
}

export interface RequestValidationError {
  code: string;
  message: string;
  httpStatus: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeContextObject(
  rawContext: unknown,
  config: AiServerConfig
): { value: Record<string, unknown> | null; error?: RequestValidationError } {
  if (rawContext === undefined || rawContext === null) {
    return { value: null };
  }
  if (!isPlainObject(rawContext)) {
    return {
      value: null,
      error: {
        code: 'AI_INVALID_CONTEXT',
        message: 'El campo context debe ser un objeto JSON válido.',
        httpStatus: 400,
      },
    };
  }

  const rawKeys = Object.keys(rawContext);
  if (rawKeys.length > config.limits.maxContextKeys) {
    return {
      value: null,
      error: {
        code: 'AI_CONTEXT_TOO_LARGE',
        message: `El contexto supera el límite máximo de ${config.limits.maxContextKeys} campos.`,
        httpStatus: 400,
      },
    };
  }

  const rawSerialized = JSON.stringify(rawContext);
  if (rawSerialized.length > config.limits.maxContextChars) {
    return {
      value: null,
      error: {
        code: 'AI_CONTEXT_TOO_LARGE',
        message: `El contexto supera el tamaño máximo permitido de ${config.limits.maxContextChars} caracteres.`,
        httpStatus: 400,
      },
    };
  }

  const sanitized: Record<string, unknown> = {};
  for (const key of rawKeys) {
    if (!ALLOWED_CONTEXT_KEYS.has(key)) {
      continue;
    }
    const val = rawContext[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      sanitized[key] = val;
    } else if (typeof val === 'boolean') {
      sanitized[key] = val;
    } else if (typeof val === 'string') {
      sanitized[key] = val.trim().slice(0, 120);
    }
  }

  return {
    value: Object.keys(sanitized).length > 0 ? sanitized : null,
  };
}

export function validateAndSanitizeChatRequest(
  req: Request,
  config: AiServerConfig
): { payload?: AssistantChatRequestPayload; error?: RequestValidationError } {
  if (!isPlainObject(req.body)) {
    return {
      error: {
        code: 'AI_INVALID_REQUEST',
        message: 'El cuerpo de la petición debe ser un objeto JSON válido.',
        httpStatus: 400,
      },
    };
  }

  const body = req.body;

  // Reject explicit cross-user access attempts immediately
  if (
    ('uid' in body && body.uid !== undefined) ||
    ('userId' in body && body.userId !== undefined) ||
    ('targetUid' in body && body.targetUid !== undefined)
  ) {
    return {
      error: {
        code: 'UNTRUSTED_UID_PARAMETER',
        message:
          'No está permitido especificar otro usuario; la identidad se resuelve exclusivamente desde el token verificado.',
        httpStatus: 403,
      },
    };
  }

  if (typeof body.message !== 'string') {
    return {
      error: {
        code: 'AI_MESSAGE_REQUIRED',
        message: 'El campo message es obligatorio y debe ser texto.',
        httpStatus: 400,
      },
    };
  }

  const message = body.message.trim();
  if (message.length === 0) {
    return {
      error: {
        code: 'AI_MESSAGE_EMPTY',
        message: 'El mensaje no puede estar vacío.',
        httpStatus: 400,
      },
    };
  }

  if (message.length > config.limits.maxMessageChars) {
    return {
      error: {
        code: 'AI_MESSAGE_TOO_LONG',
        message: `El mensaje supera el máximo permitido de ${config.limits.maxMessageChars} caracteres.`,
        httpStatus: 400,
      },
    };
  }

  const headerIdem =
    typeof req.headers['idempotency-key'] === 'string'
      ? req.headers['idempotency-key'].trim()
      : typeof req.headers['x-request-id'] === 'string'
        ? req.headers['x-request-id'].trim()
        : '';
  const bodyRequestId =
    typeof body.requestId === 'string' ? body.requestId.trim() : '';

  if (headerIdem && bodyRequestId && headerIdem !== bodyRequestId) {
    return {
      error: {
        code: 'INVALID_REQUEST_ID',
        message: 'El requestId del cuerpo y la cabecera Idempotency-Key no coinciden.',
        httpStatus: 400,
      },
    };
  }

  const rawRequestId = bodyRequestId || headerIdem;
  if (rawRequestId && !VALID_ID_REGEX.test(rawRequestId)) {
    return {
      error: {
        code: 'INVALID_REQUEST_ID',
        message:
          'El identificador requestId / Idempotency-Key debe tener entre 8 y 128 caracteres alfanuméricos, guiones o guiones bajos.',
        httpStatus: 400,
      },
    };
  }

  const requestId = rawRequestId || `srv_${crypto.randomUUID()}`;

  let conversationId: string | null = null;
  if (body.conversationId !== undefined && body.conversationId !== null) {
    if (
      typeof body.conversationId !== 'string' ||
      !CONVERSATION_ID_REGEX.test(body.conversationId.trim())
    ) {
      return {
        error: {
          code: 'INVALID_CONVERSATION_ID',
          message: 'El identificador conversationId no es válido.',
          httpStatus: 400,
        },
      };
    }
    conversationId = body.conversationId.trim();
  }

  const history: AssistantHistoryTurn[] = [];
  if (body.history !== undefined && body.history !== null) {
    if (!Array.isArray(body.history)) {
      return {
        error: {
          code: 'AI_INVALID_HISTORY',
          message: 'El campo history debe ser un array de turnos.',
          httpStatus: 400,
        },
      };
    }
    if (body.history.length > config.limits.maxHistoryItems) {
      return {
        error: {
          code: 'AI_CONTEXT_TOO_LARGE',
          message: `El historial supera el máximo de ${config.limits.maxHistoryItems} mensajes.`,
          httpStatus: 400,
        },
      };
    }

    let totalHistoryChars = 0;
    for (const item of body.history) {
      if (!isPlainObject(item)) {
        return {
          error: {
            code: 'AI_INVALID_HISTORY',
            message: 'Cada turno del historial debe tener role y content.',
            httpStatus: 400,
          },
        };
      }
      const role = item.role;
      const content = typeof item.content === 'string' ? item.content.trim() : '';
      if ((role !== 'user' && role !== 'assistant') || !content) {
        return {
          error: {
            code: 'AI_INVALID_HISTORY',
            message: 'Los turnos del historial deben usar role user/assistant y texto no vacío.',
            httpStatus: 400,
          },
        };
      }
      if (content.length > config.limits.maxMessageChars) {
        return {
          error: {
            code: 'AI_CONTEXT_TOO_LARGE',
            message: 'Un mensaje del historial supera la longitud máxima permitida.',
            httpStatus: 400,
          },
        };
      }
      totalHistoryChars += content.length;
      if (totalHistoryChars > config.limits.maxHistoryChars) {
        return {
          error: {
            code: 'AI_CONTEXT_TOO_LARGE',
            message: `El historial acumulado supera el límite de ${config.limits.maxHistoryChars} caracteres.`,
            httpStatus: 400,
          },
        };
      }
      history.push({ role, content });
    }
  }

  const contextCheck = sanitizeContextObject(body.context, config);
  if (contextCheck.error) {
    return { error: contextCheck.error };
  }

  return {
    payload: {
      message,
      requestId,
      conversationId,
      history,
      sanitizedContext: contextCheck.value,
    },
  };
}

function computePayloadHash(payload: AssistantChatRequestPayload): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        message: payload.message,
        conversationId: payload.conversationId,
        history: payload.history,
        sanitizedContext: payload.sanitizedContext,
      })
    )
    .digest('hex');
}

export function createAssistantRouter(deps: AssistantRouterDeps = {}): Router {
  const router = express.Router();
  const getConfig = deps.getConfig ?? (() => resolveAiServerConfig());
  const verifyAppCheckFn = deps.verifyAppCheck ?? verifyFirebaseAppCheckToken;
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const appCheckMiddleware = createAppCheckMiddleware(verifyAppCheckFn, getConfig);
  const store = deps.store ?? createFirestoreAiStore();
  const callGemini = deps.callGemini ?? callGeminiAssistant;
  const nowFn = deps.nowFn ?? (() => new Date());
  const rateLimiter =
    deps.rateLimiter ??
    new SlidingWindowRateLimiter(
      {
        windowMs: 60_000,
        maxRequestsPerUser: 10,
        maxRequestsPerIp: 30,
      },
      () => nowFn().getTime()
    );
  const replyCache = new InMemoryIdempotentReplyCache();

  const killSwitchTtlMs = deps.killSwitchCacheTtlMs ?? 15_000;
  let cachedFsKillSwitch: {
    value: { enabled: boolean; message: string | null } | null;
    expiresAtMs: number;
  } | null = null;

  async function resolveKillSwitchState(): Promise<AiKillSwitchState> {
    const config = getConfig();
    if (!config.envEnabled) {
      return {
        enabled: false,
        reason: 'env_disabled',
        message: 'El asistente de IA está desactivado temporalmente por configuración del servidor.',
      };
    }

    const nowMs = nowFn().getTime();
    if (!cachedFsKillSwitch || cachedFsKillSwitch.expiresAtMs <= nowMs) {
      try {
        const docState = await store.readKillSwitchDoc();
        cachedFsKillSwitch = {
          value: docState,
          expiresAtMs: nowMs + killSwitchTtlMs,
        };
      } catch {
        cachedFsKillSwitch = {
          value: null,
          expiresAtMs: nowMs + Math.min(killSwitchTtlMs, 5_000),
        };
      }
    }

    if (cachedFsKillSwitch.value && cachedFsKillSwitch.value.enabled === false) {
      return {
        enabled: false,
        reason: 'firestore_disabled',
        message:
          cachedFsKillSwitch.value.message ||
          'El asistente de IA está desactivado temporalmente.',
      };
    }

    return {
      enabled: true,
      reason: 'active',
      message: null,
    };
  }

  function rejectCrossUserQueryParams(
    req: AuthenticatedRequest,
    res: Response
  ): boolean {
    const authUid = req.auth?.uid;
    const queryUid =
      typeof req.query.uid === 'string'
        ? req.query.uid.trim()
        : typeof req.query.userId === 'string'
          ? req.query.userId.trim()
          : '';
    const headerUid =
      typeof req.headers['x-user-id'] === 'string'
        ? req.headers['x-user-id'].trim()
        : '';

    if ((queryUid && queryUid !== authUid) || (headerUid && headerUid !== authUid)) {
      res.status(403).json({
        error: 'Acceso denegado: no puedes consultar ni operar sobre datos de otro usuario.',
        code: 'CROSS_USER_ACCESS_FORBIDDEN',
      });
      return true;
    }
    return false;
  }

  router.use(express.json({ limit: '32kb' }));

  // Handle oversized / malformed JSON safely without echoing body contents
  router.use(
    (err: unknown, _req: Request, res: Response, next: NextFunction): void => {
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: unknown }).type === 'entity.too.large'
      ) {
        res.status(413).json({
          error: 'La petición supera el tamaño máximo permitido.',
          code: 'AI_PAYLOAD_TOO_LARGE',
        });
        return;
      }
      if (err instanceof SyntaxError) {
        res.status(400).json({
          error: 'El cuerpo JSON de la solicitud no es válido.',
          code: 'INVALID_JSON',
        });
        return;
      }
      next(err);
    }
  );

  router.get(
    '/usage',
    appCheckMiddleware,
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      if (rejectCrossUserQueryParams(req, res)) {
        return;
      }

      try {
        const now = nowFn();
        const { dateKey, resetAt } = getUtcDateKeyAndResetAt(now);
        const [killSwitch, overview] = await Promise.all([
          resolveKillSwitchState(),
          store.getUsageOverview(uid, dateKey, resetAt, now.getTime()),
        ]);

        const payload: AssistantUsageResponse = {
          ok: true,
          uid,
          assistantEnabled: killSwitch.enabled,
          planTier: overview.entitlements.planTier,
          entitlements: {
            hasPremium: overview.entitlements.hasPremium,
            hasPurchasedKit: overview.entitlements.hasPurchasedKit,
          },
          consent: overview.entitlements.consent,
          usage: overview.usage,
        };

        res.status(200).json(payload);
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo consultar la cuota del asistente.',
          code: 'AI_USAGE_ERROR',
        });
      }
    }
  );

  router.post(
    '/consent',
    appCheckMiddleware,
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      if (rejectCrossUserQueryParams(req, res)) {
        return;
      }

      if (!isPlainObject(req.body) || typeof req.body.accepted !== 'boolean') {
        res.status(400).json({
          error: 'Debes enviar { "accepted": true | false }.',
          code: 'INVALID_CONSENT_PAYLOAD',
        });
        return;
      }

      if ('uid' in req.body || 'userId' in req.body || 'targetUid' in req.body) {
        res.status(403).json({
          error: 'No está permitido modificar el consentimiento de otro usuario.',
          code: 'CROSS_USER_ACCESS_FORBIDDEN',
        });
        return;
      }

      const forbiddenCommercialOrProfileKeys = [
        'plan',
        'entitlements',
        'subscriptionStatus',
        'hasPurchasedKit',
        'stripeCustomerId',
        'stripeSubscriptionId',
        'googlePlaySubscription',
        'googlePlayKit',
        'playSubscription',
        'playKit',
        'dailyLimit',
        'cancelAtPeriodEnd',
        'currentPeriodEnd',
        'createdAt',
        'updatedAt',
        'email',
        'displayName',
      ];
      if (forbiddenCommercialOrProfileKeys.some((k) => k in req.body)) {
        res.status(403).json({
          error:
            'No está permitido modificar el perfil ni los permisos comerciales desde el endpoint de consentimiento.',
          code: 'FORBIDDEN_CONSENT_FIELDS',
        });
        return;
      }

      const allowedConsentKeys = new Set(['accepted', 'policyVersion']);
      if (Object.keys(req.body).some((k) => !allowedConsentKeys.has(k))) {
        res.status(400).json({
          error: 'Solo se aceptan los campos accepted y policyVersion.',
          code: 'INVALID_CONSENT_PAYLOAD',
        });
        return;
      }

      const policyVersion =
        typeof req.body.policyVersion === 'string' && req.body.policyVersion.trim()
          ? req.body.policyVersion.trim().slice(0, 40)
          : 'v1';

      try {
        const consent = await store.setConsent(
          uid,
          req.body.accepted,
          policyVersion,
          nowFn().getTime(),
          { email: req.auth?.email ?? null }
        );

        const responseBody: AssistantConsentResponse = {
          ok: true,
          uid,
          consent,
        };
        res.status(200).json(responseBody);
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo actualizar el consentimiento RGPD.',
          code: 'AI_CONSENT_UPDATE_FAILED',
        });
      }
    }
  );

  router.post(
    '/chat',
    appCheckMiddleware,
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      if (rejectCrossUserQueryParams(req, res)) {
        return;
      }

      const config = getConfig();

      // 1. Kill switch check (before rate limit / reservation / Gemini)
      const killSwitch = await resolveKillSwitchState();
      if (!killSwitch.enabled) {
        res.status(503).json({
          error: killSwitch.message || 'El asistente de IA está desactivado temporalmente.',
          code: 'AI_DISABLED',
        });
        return;
      }

      // 2. Per-user & per-IP rate limiting
      const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
      const rlDecision = rateLimiter.checkAndRecord(uid, clientIp);
      if (!rlDecision.allowed) {
        res.setHeader('Retry-After', String(rlDecision.retryAfterSeconds));
        res.status(429).json({
          error: 'Has realizado demasiadas solicitudes seguidas. Espera unos segundos.',
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: rlDecision.retryAfterSeconds,
        });
        return;
      }

      // 3. Validate & sanitize payload (before reservation)
      const validation = validateAndSanitizeChatRequest(req, config);
      if (validation.error || !validation.payload) {
        const err = validation.error!;
        res.status(err.httpStatus).json({
          error: err.message,
          code: err.code,
        });
        return;
      }

      const payload = validation.payload;
      const requestHash = computePayloadHash(payload);
      const now = nowFn();
      const nowMs = now.getTime();
      const { dateKey, resetAt } = getUtcDateKeyAndResetAt(now);

      // 4. Transactional idempotency + GDPR consent + authoritative quota reservation
      let reserveOutcome;
      try {
        reserveOutcome = await store.reserveQuota({
          uid,
          requestId: payload.requestId,
          requestHash,
          dateKey,
          resetAt,
          nowMs,
        });
      } catch (error) {
        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }
        res.status(500).json({
          error: 'No se pudo reservar la cuota diaria del asistente.',
          code: 'AI_QUOTA_RESERVATION_FAILED',
        });
        return;
      }

      if (reserveOutcome.kind === 'consent_required') {
        res.status(403).json({
          error:
            'Debes aceptar el consentimiento RGPD para el tratamiento con IA antes de usar el asistente.',
          code: 'GDPR_CONSENT_REQUIRED',
        });
        return;
      }

      if (reserveOutcome.kind === 'idempotency_conflict') {
        res.status(409).json({
          error:
            'El identificador requestId ya se ha utilizado con una consulta distinta.',
          code: 'IDEMPOTENCY_CONFLICT',
        });
        return;
      }

      if (reserveOutcome.kind === 'in_progress') {
        res.status(409).json({
          error:
            'Esta solicitud ya está siendo procesada. Espera a que finalice.',
          code: 'REQUEST_IN_PROGRESS',
        });
        return;
      }

      if (reserveOutcome.kind === 'duplicate_completed') {
        const cached = replyCache.get(uid, payload.requestId, requestHash, nowMs);
        if (cached) {
          res.status(200).json({
            ...cached,
            duplicate: true,
            usage: reserveOutcome.usage,
          });
          return;
        }

        res.status(409).json({
          error:
            'Esta solicitud duplicada ya fue procesada anteriormente y no ha consumido cuota adicional.',
          code: 'DUPLICATE_REQUEST_ALREADY_PROCESSED',
          duplicate: true,
          usage: reserveOutcome.usage,
        });
        return;
      }

      if (reserveOutcome.kind === 'quota_exceeded') {
        res.status(429).json({
          error: `Has alcanzado tu límite diario de ${reserveOutcome.usage.dailyLimit} consultas (${reserveOutcome.usage.planTier}).`,
          code: 'AI_QUOTA_EXCEEDED',
          usage: reserveOutcome.usage,
        });
        return;
      }

      // 5. Call Gemini server-side; release reservation on ANY failure before consumption
      try {
        const geminiResult = await callGemini({
          message: payload.message,
          history: payload.history,
          sanitizedContext: payload.sanitizedContext,
          model: config.model,
          maxOutputTokens: config.limits.maxOutputTokens,
          timeoutMs: config.limits.geminiTimeoutMs,
        });

        const bounded = enforceOutputTextLimit(
          geminiResult.text,
          config.limits.maxOutputChars
        );

        const finalUsage = await store.confirmQuota({
          uid,
          requestId: payload.requestId,
          dateKey,
          resetAt,
          nowMs: nowFn().getTime(),
          model: geminiResult.model,
          inputTokens: geminiResult.inputTokens,
          outputTokens: geminiResult.outputTokens,
        });

        const responsePayload: AssistantChatSuccessResponse = {
          ok: true,
          requestId: payload.requestId,
          conversationId: payload.conversationId,
          duplicate: false,
          reply: bounded.reply,
          truncated: bounded.truncated,
          model: geminiResult.model,
          planTier: finalUsage.planTier,
          usage: finalUsage,
          disclaimer: FINANTOOL_ASSISTANT_DISCLAIMER,
        };

        replyCache.set(
          uid,
          payload.requestId,
          requestHash,
          responsePayload,
          nowFn().getTime()
        );

        // Privacy rule: log only non-sensitive metadata (never prompts, financials, or tokens)
        console.info(
          `[FinanTool AI] ok uid=${uid} req=${payload.requestId} tier=${finalUsage.planTier} used=${finalUsage.usedToday}/${finalUsage.dailyLimit}`
        );

        res.status(200).json(responsePayload);
      } catch (error) {
        const errorCode =
          error instanceof AiConfigError || error instanceof AiUpstreamError
            ? error.code
            : 'GEMINI_UPSTREAM_ERROR';

        try {
          await store.releaseQuota({
            uid,
            requestId: payload.requestId,
            dateKey,
            resetAt,
            nowMs: nowFn().getTime(),
            errorCode,
          });
        } catch {
          console.warn(
            `[FinanTool AI] release_failed uid=${uid} req=${payload.requestId}`
          );
        }

        // Privacy rule: log only safe operational identifiers and error code
        console.warn(
          `[FinanTool AI] released uid=${uid} req=${payload.requestId} code=${errorCode}`
        );

        if (error instanceof AiConfigError || error instanceof AiUpstreamError) {
          res.status(error.httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }

        res.status(502).json({
          error: 'No se pudo completar la consulta con el asistente.',
          code: 'GEMINI_UPSTREAM_ERROR',
        });
      }
    }
  );

  return router;
}
