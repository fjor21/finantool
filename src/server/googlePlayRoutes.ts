import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import {
  createAppCheckMiddleware,
  createFirebaseAuthMiddleware,
  extractBearerToken,
  requireEmailVerified,
  resolveAppCheckConfig,
  type AppCheckRuntimeConfig,
  type AuthenticatedRequest,
  type VerifyAppCheckTokenFn,
  type VerifyIdTokenFn,
} from './authMiddleware.ts';
import {
  classifyFirestoreServerError,
  verifyFirebaseAppCheckToken,
} from './firebaseAdmin.ts';
import {
  GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
  GooglePlayApiError,
  GooglePlayConfigError,
  GooglePlayValidationError,
  createGooglePlayApiClient,
  decodePubSubRtdnEnvelope,
  evaluateGooglePlaySubscriptionV2,
  hashFirebaseUid,
  hashPurchaseToken,
  resolveGooglePlayConfig,
  validateCatalogSelection,
  verifyPubSubOidcToken,
  type GooglePlayDeveloperApiClient,
  type GooglePlayServerConfig,
  type VerifyPubSubOidcFn,
} from './googlePlayClient.ts';
import {
  PurchaseTokenOwnershipConflictError,
  createFirestoreGooglePlayStore,
  type GooglePlayStore,
} from './googlePlayStore.ts';

export interface GooglePlayRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  verifyAppCheck?: VerifyAppCheckTokenFn;
  getAppCheckConfig?: () => AppCheckRuntimeConfig;
  getConfig?: () => GooglePlayServerConfig;
  getApiClient?: (timeoutMs: number) => GooglePlayDeveloperApiClient;
  verifyPubSubOidc?: VerifyPubSubOidcFn;
  store?: GooglePlayStore;
  nowFn?: () => Date;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function rejectCrossUserParams(req: AuthenticatedRequest, res: Response): boolean {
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
      error: 'Acceso denegado: no puedes consultar ni modificar pagos de otro usuario.',
      code: 'CROSS_USER_ACCESS_FORBIDDEN',
    });
    return true;
  }

  return false;
}

const FORBIDDEN_CLIENT_BILLING_CLAIMS = new Set([
  'plan',
  'planTier',
  'subscriptionStatus',
  'entitlements',
  'active',
  'entitled',
  'hasPremium',
  'hasPurchasedKit',
  'dailyLimit',
  'dailyAiLimit',
  'currentPeriodEnd',
  'expiryTime',
  'subscriptionState',
]);

export function createGooglePlayRouter(deps: GooglePlayRouterDeps = {}): Router {
  const router = express.Router();
  const getConfig = deps.getConfig ?? (() => resolveGooglePlayConfig());
  const getAppCheckConfig =
    deps.getAppCheckConfig ?? (() => resolveAppCheckConfig());
  const appCheckMiddleware = createAppCheckMiddleware(
    deps.verifyAppCheck ?? verifyFirebaseAppCheckToken,
    getAppCheckConfig
  );
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const getApiClient =
    deps.getApiClient ??
    ((timeoutMs: number) => createGooglePlayApiClient({ timeoutMs }));
  const verifyPubSubOidc = deps.verifyPubSubOidc ?? verifyPubSubOidcToken;
  const store = deps.store ?? createFirestoreGooglePlayStore();
  const nowFn = deps.nowFn ?? (() => new Date());

  router.use(express.json({ limit: '32kb' }));

  router.use(
    (err: unknown, _req: Request, res: Response, next: NextFunction): void => {
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: unknown }).type === 'entity.too.large'
      ) {
        res.status(413).json({
          error: 'La solicitud excede el tamaño máximo permitido.',
          code: 'BILLING_PAYLOAD_TOO_LARGE',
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

  // 1. Synchronous verification endpoint for Android BillingClient
  router.post(
    '/google-play/verify',
    appCheckMiddleware,
    authMiddleware,
    requireEmailVerified,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({
          error: 'Autenticación requerida.',
          code: 'AUTH_REQUIRED',
        });
        return;
      }

      if (rejectCrossUserParams(req, res)) {
        return;
      }

      let config: GooglePlayServerConfig;
      try {
        config = getConfig();
      } catch (error) {
        if (error instanceof GooglePlayConfigError) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        res.status(503).json({
          error: 'Configuración de Google Play Billing no disponible.',
          code: 'GOOGLE_PLAY_NOT_CONFIGURED',
        });
        return;
      }

      if (!config.enabled) {
        res.status(503).json({
          error: 'La verificación de pagos de Google Play está desactivada temporalmente.',
          code: 'GOOGLE_PLAY_BILLING_DISABLED',
        });
        return;
      }

      if (!isPlainObject(req.body)) {
        res.status(400).json({
          error: 'Debes enviar un objeto JSON con purchaseToken, productId y basePlanId.',
          code: 'INVALID_VERIFY_PAYLOAD',
        });
        return;
      }

      if ('uid' in req.body || 'userId' in req.body || 'targetUid' in req.body) {
        res.status(403).json({
          error: 'No está permitido especificar otro usuario en la verificación.',
          code: 'CROSS_USER_ACCESS_FORBIDDEN',
        });
        return;
      }

      const bodyKeys = Object.keys(req.body);
      if (bodyKeys.some((key) => FORBIDDEN_CLIENT_BILLING_CLAIMS.has(key))) {
        res.status(403).json({
          error: 'Los permisos y estados comerciales solo pueden resolverse desde el servidor.',
          code: 'FORBIDDEN_BILLING_FIELDS',
        });
        return;
      }

      const allowedVerifyKeys = new Set([
        'purchaseToken',
        'productId',
        'basePlanId',
        'packageName',
      ]);
      if (bodyKeys.some((key) => !allowedVerifyKeys.has(key))) {
        res.status(400).json({
          error: 'Solo se aceptan purchaseToken, productId y basePlanId.',
          code: 'INVALID_VERIFY_PAYLOAD',
        });
        return;
      }

      const rawPurchaseToken =
        typeof req.body.purchaseToken === 'string' ? req.body.purchaseToken.trim() : '';
      if (
        rawPurchaseToken.length < 16 ||
        rawPurchaseToken.length > 2048 ||
        /\s/.test(rawPurchaseToken)
      ) {
        res.status(400).json({
          error: 'El purchaseToken proporcionado no tiene un formato válido.',
          code: 'INVALID_PURCHASE_TOKEN',
        });
        return;
      }

      if (req.body.packageName !== undefined) {
        const clientPackage =
          typeof req.body.packageName === 'string' ? req.body.packageName.trim() : '';
        if (clientPackage !== config.packageName) {
          res.status(400).json({
            error: 'El packageName de la compra no corresponde a FinanTool Android.',
            code: 'PACKAGE_NAME_MISMATCH',
          });
          return;
        }
      }

      let catalogSelection;
      try {
        catalogSelection = validateCatalogSelection(
          req.body.productId,
          req.body.basePlanId
        );
      } catch (error) {
        if (error instanceof GooglePlayValidationError) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        res.status(400).json({
          error: 'Producto o plan base no válido.',
          code: 'INVALID_PRODUCT_ID',
        });
        return;
      }

      const tokenHash = hashPurchaseToken(rawPurchaseToken);
      const tokenHashPrefix = tokenHash.slice(0, 12);

      try {
        // Prevent hijacking or calling acknowledge on another user's token
        await store.assertTokenOwnershipAvailable(uid, tokenHash);

        const apiClient = getApiClient(config.apiTimeoutMs);
        const apiFetchedAtMs = nowFn().getTime();
        const purchaseV2 = await apiClient.getSubscriptionPurchaseV2({
          packageName: config.packageName,
          purchaseToken: rawPurchaseToken,
        });

        const nowMs = nowFn().getTime();
        const evaluation = evaluateGooglePlaySubscriptionV2({
          subscription: purchaseV2,
          expectedPackageName: config.packageName,
          expectedProductId: catalogSelection.productId,
          ...(catalogSelection.basePlanId
            ? { expectedBasePlanId: catalogSelection.basePlanId }
            : {}),
          purchaseTokenHash: tokenHash,
          nowMs,
        });

        // Validate obfuscatedExternalAccountId when present: must equal SHA-256(uid)
        const expectedAccountHash = hashFirebaseUid(uid);
        if (
          evaluation.obfuscatedExternalAccountId &&
          evaluation.obfuscatedExternalAccountId.toLowerCase() !== expectedAccountHash
        ) {
          console.warn(
            `[FinanTool Google Play] obfuscated_account_mismatch uid=${uid} tokenHash=${tokenHashPrefix}`
          );
          res.status(403).json({
            error: 'La compra pertenece a otro identificador de cuenta (obfuscatedAccountId).',
            code: 'OBFUSCATED_ACCOUNT_MISMATCH',
          });
          return;
        }

        // Prevent hijacking or calling acknowledge on another user's current OR linked token
        await store.assertTokenOwnershipAvailable(
          uid,
          tokenHash,
          evaluation.linkedPurchaseTokenHash
        );

        // Acknowledge ONLY when entitled AND pending acknowledgement, strictly BEFORE granting
        // Premium in Firestore (idempotent on retry; any failure aborts before sync).
        if (evaluation.shouldAcknowledge) {
          await apiClient.acknowledgeSubscription({
            packageName: config.packageName,
            subscriptionId: catalogSelection.productId,
            purchaseToken: rawPurchaseToken,
          });
          evaluation.record.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
          evaluation.alreadyAcknowledged = true;
        }

        const syncResult = await store.syncVerifiedSubscription({
          uid,
          email: req.auth?.email ?? null,
          tokenHash,
          linkedTokenHash: evaluation.linkedPurchaseTokenHash,
          packageName: config.packageName,
          evaluation,
          eventSource: 'verify_endpoint',
          apiFetchedAtMs,
          nowMs,
        });

        // Privacy & security rule: NEVER log raw purchaseToken
        console.info(
          `[FinanTool Google Play] verify uid=${uid} product=${evaluation.productId}:${evaluation.basePlanId} status=${evaluation.subscriptionStatus} tier=${syncResult.entitlements.planTier} tokenHash=${tokenHashPrefix}`
        );

        res.status(200).json({
          ok: true,
          uid,
          entitled: evaluation.entitled,
          acknowledged: evaluation.alreadyAcknowledged,
          plan: syncResult.entitlements.plan,
          planTier: syncResult.entitlements.planTier,
          dailyAiLimit: syncResult.entitlements.dailyAiLimit,
          subscriptionStatus: syncResult.entitlements.subscriptionStatus,
          cancelAtPeriodEnd: syncResult.entitlements.cancelAtPeriodEnd,
          currentPeriodEnd: syncResult.entitlements.currentPeriodEnd,
          entitlements: syncResult.entitlements.entitlements,
          googlePlaySubscription: syncResult.entitlements.googlePlaySubscription ?? evaluation.record,
          source: 'google_play_verified',
        });
      } catch (error) {
        if (error instanceof PurchaseTokenOwnershipConflictError) {
          console.warn(
            `[FinanTool Google Play] ownership_conflict uid=${uid} tokenHash=${tokenHashPrefix}`
          );
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        if (
          error instanceof GooglePlayValidationError ||
          error instanceof GooglePlayApiError ||
          error instanceof GooglePlayConfigError
        ) {
          console.warn(
            `[FinanTool Google Play] verify_rejected uid=${uid} code=${error.code} tokenHash=${tokenHashPrefix}`
          );
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }

        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }

        console.error(
          `[FinanTool Google Play] verify_failed uid=${uid} tokenHash=${tokenHashPrefix}`
        );
        res.status(500).json({
          error: 'No se pudo verificar la suscripción de Google Play.',
          code: 'GOOGLE_PLAY_VERIFY_FAILED',
        });
      }
    }
  );

  // 2. Authoritative billing status endpoint for Android
  router.get(
    '/status',
    appCheckMiddleware,
    authMiddleware,
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const uid = req.auth?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Autenticación requerida.', code: 'AUTH_REQUIRED' });
        return;
      }

      if (rejectCrossUserParams(req, res)) {
        return;
      }

      try {
        const nowMs = nowFn().getTime();
        const entitlements = await store.getUserBillingStatus(uid, nowMs);
        if (req.auth?.emailVerified) {
          try {
            await store.ensureObfuscatedAccountMapping(uid);
          } catch {
            // Non-blocking best-effort mapping refresh on status read
          }
        }
        res.status(200).json({
          ok: true,
          uid,
          emailVerified: req.auth?.emailVerified ?? false,
          plan: entitlements.plan,
          planTier: entitlements.planTier,
          dailyAiLimit: entitlements.dailyAiLimit,
          hasPremium: entitlements.plan === 'premium',
          subscriptionStatus: entitlements.subscriptionStatus,
          cancelAtPeriodEnd: entitlements.cancelAtPeriodEnd,
          currentPeriodEnd: entitlements.currentPeriodEnd,
          entitlements: entitlements.entitlements,
          googlePlaySubscription: entitlements.googlePlaySubscription ?? null,
          source: entitlements.source,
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
          error: 'No se pudo consultar el estado de suscripción.',
          code: 'BILLING_STATUS_FAILED',
        });
      }
    }
  );

  // 3. Google Cloud Pub/Sub Push endpoint for Google Play RTDN
  router.post(
    '/google-play/rtdn',
    async (req: Request, res: Response): Promise<void> => {
      let config: GooglePlayServerConfig;
      try {
        config = getConfig();
      } catch (error) {
        if (error instanceof GooglePlayConfigError) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        res.status(503).json({
          error: 'Configuración RTDN de Google Play no disponible.',
          code: 'RTDN_NOT_CONFIGURED',
        });
        return;
      }

      if (!config.enabled) {
        res.status(503).json({
          error: 'Las notificaciones RTDN de Google Play están desactivadas.',
          code: 'GOOGLE_PLAY_BILLING_DISABLED',
        });
        return;
      }

      if (!config.pubsubAudience || !config.pubsubServiceAccountEmail) {
        res.status(503).json({
          error: 'Falta configurar GOOGLE_PLAY_PUBSUB_AUDIENCE y GOOGLE_PLAY_PUBSUB_SA_EMAIL.',
          code: 'RTDN_NOT_CONFIGURED',
        });
        return;
      }

      const idToken = extractBearerToken(req.headers.authorization);
      if (!idToken) {
        res.status(401).json({
          error: 'Autenticación OIDC de Pub/Sub requerida.',
          code: 'RTDN_AUTH_MISSING',
        });
        return;
      }

      try {
        await verifyPubSubOidc({
          idToken,
          expectedAudience: config.pubsubAudience,
          expectedServiceAccountEmail: config.pubsubServiceAccountEmail,
        });
      } catch (error) {
        if (error instanceof GooglePlayValidationError) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        res.status(401).json({
          error: 'Token OIDC de Pub/Sub inválido o expirado.',
          code: 'RTDN_AUTH_INVALID',
        });
        return;
      }

      let envelope;
      try {
        envelope = decodePubSubRtdnEnvelope(req.body);
      } catch (error) {
        if (error instanceof GooglePlayValidationError) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        res.status(400).json({
          error: 'Notificación RTDN mal formada.',
          code: 'INVALID_RTDN_ENVELOPE',
        });
        return;
      }

      const nowMs = nowFn().getTime();

      try {
        const alreadyProcessed = await store.isRtdnEventAlreadyProcessed(
          envelope.messageId
        );
        if (alreadyProcessed) {
          res.status(200).json({
            ok: true,
            duplicate: true,
            messageId: envelope.messageId,
          });
          return;
        }

        const notif = envelope.notification;
        if (
          typeof notif.packageName === 'string' &&
          notif.packageName.trim() !== config.packageName
        ) {
          res.status(400).json({
            error: 'La notificación RTDN pertenece a otro packageName.',
            code: 'PACKAGE_NAME_MISMATCH',
          });
          return;
        }

        if (notif.testNotification && !notif.subscriptionNotification) {
          await store.markRtdnEventProcessed({
            messageId: envelope.messageId,
            uid: null,
            tokenHash: null,
            notificationType: null,
            kind: 'test',
            nowMs,
          });
          res.status(200).json({
            ok: true,
            duplicate: false,
            kind: 'test_notification',
            messageId: envelope.messageId,
          });
          return;
        }

        const subNotif = notif.subscriptionNotification;
        const rawPurchaseToken =
          typeof subNotif?.purchaseToken === 'string'
            ? subNotif.purchaseToken.trim()
            : '';
        const subscriptionId =
          typeof subNotif?.subscriptionId === 'string'
            ? subNotif.subscriptionId.trim()
            : '';
        const notificationType =
          typeof subNotif?.notificationType === 'number'
            ? subNotif.notificationType
            : null;
        const eventTimeMillis =
          typeof notif.eventTimeMillis === 'string' &&
          Number.isFinite(Number(notif.eventTimeMillis))
            ? Number(notif.eventTimeMillis)
            : null;

        if (!rawPurchaseToken || !subscriptionId) {
          res.status(400).json({
            error: 'La notificación RTDN de suscripción no contiene purchaseToken ni subscriptionId.',
            code: 'INVALID_RTDN_DATA',
          });
          return;
        }

        if (subscriptionId !== GOOGLE_PLAY_PREMIUM_PRODUCT_ID) {
          res.status(400).json({
            error: 'subscriptionId no soportado en RTDN.',
            code: 'INVALID_PRODUCT_ID',
          });
          return;
        }

        const tokenHash = hashPurchaseToken(rawPurchaseToken);
        const tokenHashPrefix = tokenHash.slice(0, 12);

        // ALWAYS query Google Play Developer API to confirm real subscription state
        const apiClient = getApiClient(config.apiTimeoutMs);
        const apiFetchedAtMs = nowFn().getTime();
        const purchaseV2 = await apiClient.getSubscriptionPurchaseV2({
          packageName: config.packageName,
          purchaseToken: rawPurchaseToken,
        });

        const ownerUid = await store.findUidByTokenHash(
          tokenHash,
          purchaseV2.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null
        );

        if (!ownerUid) {
          await store.markRtdnEventProcessed({
            messageId: envelope.messageId,
            uid: null,
            tokenHash,
            notificationType,
            kind: 'unlinked',
            nowMs,
          });
          console.info(
            `[FinanTool Google Play RTDN] unlinked_token messageId=${envelope.messageId} type=${notificationType} tokenHash=${tokenHashPrefix}`
          );
          res.status(200).json({
            ok: true,
            duplicate: false,
            linked: false,
            messageId: envelope.messageId,
          });
          return;
        }

        const evaluation = evaluateGooglePlaySubscriptionV2({
          subscription: purchaseV2,
          expectedPackageName: config.packageName,
          expectedProductId: GOOGLE_PLAY_PREMIUM_PRODUCT_ID,
          purchaseTokenHash: tokenHash,
          notificationType,
          eventTimeMillis,
          nowMs,
        });

        await store.assertTokenOwnershipAvailable(
          ownerUid,
          tokenHash,
          evaluation.linkedPurchaseTokenHash
        );

        // If RTDN arrives before Android calls /verify and resolves a legitimate user,
        // still acknowledge with Play BEFORE writing PREMIUM to Firestore (fail-closed).
        if (evaluation.shouldAcknowledge) {
          await apiClient.acknowledgeSubscription({
            packageName: config.packageName,
            subscriptionId: evaluation.productId,
            purchaseToken: rawPurchaseToken,
          });
          evaluation.record.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
          evaluation.alreadyAcknowledged = true;
        }

        const syncResult = await store.syncVerifiedSubscription({
          uid: ownerUid,
          email: null,
          tokenHash,
          linkedTokenHash: evaluation.linkedPurchaseTokenHash,
          packageName: config.packageName,
          evaluation,
          eventSource: 'rtdn',
          messageId: envelope.messageId,
          apiFetchedAtMs,
          nowMs,
        });

        console.info(
          `[FinanTool Google Play RTDN] processed messageId=${envelope.messageId} uid=${ownerUid} type=${notificationType} status=${evaluation.subscriptionStatus} tier=${syncResult.entitlements.planTier} tokenHash=${tokenHashPrefix}`
        );

        res.status(200).json({
          ok: true,
          duplicate: Boolean(syncResult.wasAlreadyProcessed),
          linked: true,
          messageId: envelope.messageId,
          uid: ownerUid,
          planTier: syncResult.entitlements.planTier,
          subscriptionStatus: syncResult.entitlements.subscriptionStatus,
        });
      } catch (error) {
        if (error instanceof PurchaseTokenOwnershipConflictError) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }
        if (
          error instanceof GooglePlayApiError ||
          error instanceof GooglePlayValidationError
        ) {
          res.status(error.httpStatus).json({ error: error.message, code: error.code });
          return;
        }

        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error: 'El backend no dispone de permisos suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }

        console.error(
          `[FinanTool Google Play RTDN] error messageId=${envelope.messageId}`
        );
        res.status(500).json({
          error: 'No se pudo procesar la notificación RTDN.',
          code: 'RTDN_PROCESSING_FAILED',
        });
      }
    }
  );

  return router;
}
