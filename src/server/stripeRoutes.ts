import express, { type Response, type Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import {
  createFirebaseAuthMiddleware,
  requireEmailVerified,
  type AuthenticatedRequest,
  type VerifyIdTokenFn,
} from './authMiddleware.ts';
import {
  classifyFirestoreServerError,
  getAdminDb,
  readUserEntitlementsFromFirestore,
  resolveServerEntitlementsFromUserData,
  type ServerAccountEntitlements,
  type ServerStripeUserProfileFields,
} from './firebaseAdmin.ts';
import {
  StripeConfigError,
  buildStripeReturnUrls,
  formatSafeStripeErrorForLog,
  getStripeClient,
  getStripeCustomerFieldForMode,
  isStripeCustomerMissingError,
  isStripeExplicitlyDisabled,
  readLegacyStripeCustomerId,
  readModeStripeCustomerId,
  resolveCatalogItem,
  type StripeMode,
  type StripeProductKey,
  type StripeServerConfig,
} from './stripeClient.ts';

export interface StripeCheckoutSessionRetrieveResult {
  id: string;
  status: string | null;
  payment_status: string;
  mode: string | null;
  client_reference_id: string | null;
  metadata?: Record<string, string> | null;
  livemode?: boolean;
}

export interface StripeCustomerRetrieveResult {
  id: string;
  deleted?: boolean;
  livemode?: boolean;
}

export interface StripeCheckoutApiClient {
  customers: {
    create: (
      params: { email?: string; metadata?: Record<string, string> },
      options?: { idempotencyKey?: string }
    ) => Promise<{ id: string }>;
    retrieve?: (id: string) => Promise<StripeCustomerRetrieveResult>;
  };
  checkout: {
    sessions: {
      create: (params: Record<string, unknown>) => Promise<{ id: string; url: string | null }>;
      retrieve?: (id: string) => Promise<StripeCheckoutSessionRetrieveResult>;
    };
  };
  billingPortal: {
    sessions: {
      create: (params: { customer: string; return_url: string }) => Promise<{ url: string }>;
    };
  };
  subscriptions?: {
    list?: (params: {
      customer: string;
      status?: string;
      limit?: number;
    }) => Promise<{ data: Array<{ id: string; status: string }> }>;
  };
}

export interface StripeUserStore {
  getUserProfile: (uid: string) => Promise<ServerStripeUserProfileFields | null>;
  saveStripeCustomerIdIfMissing: (
    uid: string,
    stripeCustomerId: string,
    email: string | null,
    mode: StripeMode
  ) => Promise<string>;
}

export interface StripeRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  getStripe?: () => { stripe: StripeCheckoutApiClient; config: StripeServerConfig };
  store?: StripeUserStore;
  readEntitlements?: (uid: string) => Promise<ServerAccountEntitlements>;
  isStripeDisabled?: () => boolean;
}

function createFirestoreStripeUserStore(): StripeUserStore {
  return {
    async getUserProfile(uid: string): Promise<ServerStripeUserProfileFields | null> {
      const db = getAdminDb();
      const snap = await db.collection('users').doc(uid).get();
      if (!snap.exists) return null;
      return snap.data() as ServerStripeUserProfileFields;
    },

    async saveStripeCustomerIdIfMissing(
      uid: string,
      candidateCustomerId: string,
      email: string | null,
      mode: StripeMode
    ): Promise<string> {
      const db = getAdminDb();
      const userRef = db.collection('users').doc(uid);
      const customerField = getStripeCustomerFieldForMode(mode);

      return db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        const existingData = snap.exists
          ? (snap.data() as ServerStripeUserProfileFields)
          : undefined;
        const existingCustomerId = readModeStripeCustomerId(existingData, mode);

        if (existingCustomerId) {
          return existingCustomerId;
        }

        if (!snap.exists) {
          const safeEmail = (email || '').trim().slice(0, 320);
          const safeName = (safeEmail.split('@')[0] || 'Usuario').slice(0, 100);
          tx.set(userRef, {
            uid,
            email: safeEmail,
            displayName: safeName,
            [customerField]: candidateCustomerId,
            plan: 'free',
            subscriptionStatus: 'none',
            hasPurchasedKit: false,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.update(userRef, {
            [customerField]: candidateCustomerId,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        return candidateCustomerId;
      });
    },
  };
}

async function resolveCustomerForActiveMode(params: {
  uid: string;
  email: string | null;
  mode: StripeMode;
  profile: ServerStripeUserProfileFields | null;
  stripe: StripeCheckoutApiClient;
  store: StripeUserStore;
}): Promise<string | null> {
  const { uid, email, mode, profile, stripe, store } = params;
  const modeCustomerId = readModeStripeCustomerId(profile, mode);
  if (modeCustomerId) {
    return modeCustomerId;
  }

  const legacyCustomerId = readLegacyStripeCustomerId(profile);
  if (!legacyCustomerId) {
    return null;
  }

  const oppositeMode: StripeMode = mode === 'live' ? 'test' : 'live';
  const oppositeCustomerId = readModeStripeCustomerId(profile, oppositeMode);
  if (oppositeCustomerId && oppositeCustomerId === legacyCustomerId) {
    return null;
  }

  if (mode === 'live') {
    // Nunca reutilizar automáticamente un stripeCustomerId heredado en LIVE sin verificar que existe en la cuenta LIVE.
    if (typeof stripe.customers.retrieve !== 'function') {
      return null;
    }
    try {
      const retrieved = await stripe.customers.retrieve(legacyCustomerId);
      if (retrieved && retrieved.deleted !== true && retrieved.livemode === true) {
        return await store.saveStripeCustomerIdIfMissing(
          uid,
          legacyCustomerId,
          email,
          'live'
        );
      }
      return null;
    } catch (error) {
      if (isStripeCustomerMissingError(error)) {
        console.warn(
          `[FinanTool Stripe] Cliente heredado no existe en LIVE para uid=${uid}; se tratará como inexistente en LIVE.`,
          formatSafeStripeErrorForLog(error)
        );
        return null;
      }
      throw error;
    }
  }

  // En modo TEST, verificar si está disponible customers.retrieve o permitir compatibilidad segura con legado TEST.
  if (typeof stripe.customers.retrieve === 'function') {
    try {
      const retrieved = await stripe.customers.retrieve(legacyCustomerId);
      if (retrieved && retrieved.deleted !== true && retrieved.livemode !== true) {
        return await store.saveStripeCustomerIdIfMissing(
          uid,
          legacyCustomerId,
          email,
          'test'
        );
      }
      return null;
    } catch (error) {
      if (isStripeCustomerMissingError(error)) {
        console.warn(
          `[FinanTool Stripe] Cliente heredado no existe en TEST para uid=${uid}; se tratará como inexistente en TEST.`,
          formatSafeStripeErrorForLog(error)
        );
        return null;
      }
      throw error;
    }
  }

  return legacyCustomerId;
}

function parseCheckoutProduct(body: unknown): StripeProductKey | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1 || keys[0] !== 'product') {
    return null;
  }
  if (record.product === 'premium' || record.product === 'kit') {
    return record.product;
  }
  return null;
}

export function createStripeRouter(deps: StripeRouterDeps = {}): Router {
  const router = express.Router();
  const authMiddleware = createFirebaseAuthMiddleware(deps.verifyToken);
  const resolveStripe =
    deps.getStripe ??
    (() =>
      getStripeClient() as unknown as {
        stripe: StripeCheckoutApiClient;
        config: StripeServerConfig;
      });
  const store = deps.store ?? createFirestoreStripeUserStore();
  const readEntitlementsForMode = (uid: string, mode?: StripeMode) => {
    if (deps.readEntitlements) {
      return deps.readEntitlements(uid);
    }
    if (deps.store) {
      return store
        .getUserProfile(uid)
        .then((profile) =>
          resolveServerEntitlementsFromUserData(
            uid,
            profile as Record<string, unknown> | undefined,
            Date.now(),
            mode
          )
        );
    }
    return readUserEntitlementsFromFirestore(uid);
  };

  const checkStripeDisabled =
    deps.isStripeDisabled ??
    (deps.getStripe ? () => false : () => isStripeExplicitlyDisabled());

  router.use((_req, res, next) => {
    if (checkStripeDisabled()) {
      res.status(503).json({
        error: 'La pasarela Stripe está desactivada actualmente (STRIPE_ENABLED=false).',
        code: 'STRIPE_DISABLED',
      });
      return;
    }
    next();
  });

  router.use(express.json({ limit: '16kb' }));

  router.post(
    '/create-checkout-session',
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

      const product = parseCheckoutProduct(req.body);
      if (!product) {
        res.status(400).json({
          error:
            'Solicitud no válida. Envía únicamente { "product": "premium" } o { "product": "kit" }.',
          code: 'INVALID_PRODUCT',
        });
        return;
      }

      try {
        const { stripe, config } = resolveStripe();
        const activeMode: StripeMode = config.mode ?? 'test';
        const catalogItem = resolveCatalogItem(product, config);
        const returnUrls = buildStripeReturnUrls(config.appOrigin);

        const profile = await store.getUserProfile(uid);

        if (product === 'kit' && profile?.hasPurchasedKit === true) {
          res.status(409).json({
            error: 'Ya has adquirido el Kit de compra de vivienda anteriormente.',
            code: 'KIT_ALREADY_PURCHASED',
          });
          return;
        }

        if (
          product === 'premium' &&
          (profile?.subscriptionStatus === 'active' ||
            profile?.subscriptionStatus === 'trialing')
        ) {
          res.status(409).json({
            error:
              'Ya tienes una suscripción Premium activa. Puedes gestionarla desde el portal de facturación.',
            code: 'PREMIUM_ALREADY_ACTIVE',
          });
          return;
        }

        let stripeCustomerId = await resolveCustomerForActiveMode({
          uid,
          email: req.auth?.email ?? null,
          mode: activeMode,
          profile,
          stripe,
          store,
        });

        if (
          product === 'premium' &&
          stripeCustomerId &&
          typeof stripe.subscriptions?.list === 'function'
        ) {
          const existingSubs = await stripe.subscriptions.list({
            customer: stripeCustomerId,
            status: 'all',
            limit: 10,
          });
          const hasActiveSub = existingSubs.data.some(
            (sub) => sub.status === 'active' || sub.status === 'trialing'
          );
          if (hasActiveSub) {
            res.status(409).json({
              error:
                'Ya existe una suscripción Premium activa asociada a tu cuenta.',
              code: 'PREMIUM_ALREADY_ACTIVE',
            });
            return;
          }
        }

        if (!stripeCustomerId) {
          const createdCustomer = await stripe.customers.create(
            {
              email: req.auth?.email ?? undefined,
              metadata: {
                firebaseUid: uid,
                stripeMode: activeMode,
              },
            },
            {
              idempotencyKey: `finantool_customer_${activeMode}_${uid}`,
            }
          );

          stripeCustomerId = await store.saveStripeCustomerIdIfMissing(
            uid,
            createdCustomer.id,
            req.auth?.email ?? null,
            activeMode
          );
        }

        const sessionParams: Record<string, unknown> = {
          mode: catalogItem.mode,
          customer: stripeCustomerId,
          client_reference_id: uid,
          locale: 'es',
          line_items: [
            {
              price: catalogItem.priceId,
              quantity: 1,
            },
          ],
          metadata: {
            firebaseUid: uid,
            product: catalogItem.product,
          },
          success_url: returnUrls.checkoutSuccessUrl,
          cancel_url: returnUrls.checkoutCancelUrl,
        };

        if (catalogItem.mode === 'subscription') {
          sessionParams.subscription_data = {
            metadata: {
              firebaseUid: uid,
              product: 'premium',
            },
          };
        } else {
          sessionParams.payment_intent_data = {
            metadata: {
              firebaseUid: uid,
              product: 'kit',
            },
          };
        }

        const session = await stripe.checkout.sessions.create(sessionParams);
        if (!session.url) {
          res.status(502).json({
            error: 'Stripe no devolvió una URL válida para iniciar el pago.',
            code: 'CHECKOUT_URL_MISSING',
          });
          return;
        }

        res.status(200).json({ url: session.url });
      } catch (error) {
        if (error instanceof StripeConfigError) {
          res.status(error.httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }

        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error:
              'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }

        console.error(
          `[FinanTool Stripe] Error creando Checkout para uid=${uid}.`,
          formatSafeStripeErrorForLog(error)
        );
        res.status(502).json({
          error: 'No se pudo iniciar la sesión de pago en Stripe.',
          code: 'STRIPE_CHECKOUT_ERROR',
        });
      }
    }
  );

  router.post(
    '/create-portal-session',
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

      if (req.body && typeof req.body === 'object') {
        const bodyRecord = req.body as Record<string, unknown>;
        if (
          'customerId' in bodyRecord ||
          'stripeCustomerId' in bodyRecord ||
          'stripeCustomerIdTest' in bodyRecord ||
          'stripeCustomerIdLive' in bodyRecord
        ) {
          res.status(400).json({
            error:
              'No se acepta customerId del cliente. El identificador se resuelve exclusivamente en el servidor.',
            code: 'UNTRUSTED_CUSTOMER_ID',
          });
          return;
        }
      }

      try {
        const { stripe, config } = resolveStripe();
        const activeMode: StripeMode = config.mode ?? 'test';
        const returnUrls = buildStripeReturnUrls(config.appOrigin);
        const profile = await store.getUserProfile(uid);

        const stripeCustomerId = await resolveCustomerForActiveMode({
          uid,
          email: req.auth?.email ?? null,
          mode: activeMode,
          profile,
          stripe,
          store,
        });

        if (!stripeCustomerId) {
          const envLabel = activeMode === 'live' ? 'producción' : 'pruebas';
          res.status(400).json({
            error: `Tu cuenta aún no tiene un cliente de facturación asociado en Stripe (${envLabel}).`,
            code: 'STRIPE_CUSTOMER_NOT_FOUND',
          });
          return;
        }

        const portalSession = await stripe.billingPortal.sessions.create({
          customer: stripeCustomerId,
          return_url: returnUrls.portalReturnUrl,
        });

        res.status(200).json({ url: portalSession.url });
      } catch (error) {
        if (error instanceof StripeConfigError) {
          res.status(error.httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }

        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error:
              'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }

        const safeError = formatSafeStripeErrorForLog(error);
        console.error(
          `[FinanTool Stripe] Error creando Customer Portal para uid=${uid}.`,
          safeError
        );

        if (isStripeCustomerMissingError(error)) {
          res.status(400).json({
            error:
              'No se encontró un cliente de facturación válido en el entorno activo de Stripe.',
            code: 'STRIPE_CUSTOMER_NOT_FOUND',
          });
          return;
        }

        res.status(502).json({
          error: 'No se pudo abrir el portal de gestión de suscripción.',
          code: 'STRIPE_PORTAL_ERROR',
        });
      }
    }
  );

  router.get(
    '/checkout-session-status',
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

      const rawSessionId =
        typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';

      if (!/^cs_(test|live)_[a-zA-Z0-9_]+$/.test(rawSessionId)) {
        res.status(400).json({
          error: 'El parámetro session_id no es un identificador de sesión de pago válido.',
          code: 'INVALID_CHECKOUT_SESSION_ID',
        });
        return;
      }

      try {
        const { stripe, config } = resolveStripe();
        const expectedMode: StripeMode = config.mode ?? 'test';

        if (expectedMode === 'test' && /^cs_live_/i.test(rawSessionId)) {
          res.status(403).json({
            error: 'Las sesiones LIVE de Stripe están bloqueadas cuando STRIPE_MODE=test.',
            code: 'STRIPE_LIVE_EVENT_REJECTED',
          });
          return;
        }
        if (expectedMode === 'live' && /^cs_test_/i.test(rawSessionId)) {
          res.status(403).json({
            error: 'Las sesiones TEST de Stripe están bloqueadas cuando STRIPE_MODE=live.',
            code: 'STRIPE_TEST_EVENT_REJECTED',
          });
          return;
        }

        if (typeof stripe.checkout.sessions.retrieve !== 'function') {
          res.status(503).json({
            error: 'La consulta de sesión de Stripe no está disponible en este entorno.',
            code: 'STRIPE_RETRIEVE_UNAVAILABLE',
          });
          return;
        }

        const session = await stripe.checkout.sessions.retrieve(rawSessionId);
        if (expectedMode === 'test' && session.livemode === true) {
          res.status(403).json({
            error: 'Las sesiones LIVE de Stripe están bloqueadas cuando STRIPE_MODE=test.',
            code: 'STRIPE_LIVE_EVENT_REJECTED',
          });
          return;
        }
        if (expectedMode === 'live' && session.livemode !== true) {
          res.status(403).json({
            error: 'Las sesiones TEST de Stripe están bloqueadas cuando STRIPE_MODE=live.',
            code: 'STRIPE_TEST_EVENT_REJECTED',
          });
          return;
        }

        const sessionOwner =
          session.client_reference_id || session.metadata?.firebaseUid || null;
        if (sessionOwner !== uid) {
          res.status(403).json({
            error: 'La sesión de pago no pertenece a la cuenta autenticada.',
            code: 'CHECKOUT_SESSION_FORBIDDEN',
          });
          return;
        }

        const rawProduct = session.metadata?.product;
        const product: StripeProductKey | null =
          rawProduct === 'premium' || rawProduct === 'kit'
            ? rawProduct
            : session.mode === 'subscription'
              ? 'premium'
              : session.mode === 'payment'
                ? 'kit'
                : null;

        // Read-only: entitlements MUST ONLY come from Firestore as written by webhook.
        const entitlements = await readEntitlementsForMode(uid, expectedMode);
        const webhookConfirmed =
          product === 'premium'
            ? entitlements.plan === 'premium'
            : product === 'kit'
              ? entitlements.hasPurchasedKit === true
              : false;

        const state: 'completed' | 'pending_webhook' | 'expired' =
          webhookConfirmed
            ? 'completed'
            : session.status === 'expired'
              ? 'expired'
              : 'pending_webhook';

        res.status(200).json({
          sessionId: session.id,
          product,
          checkoutStatus: session.status,
          paymentStatus: session.payment_status,
          webhookConfirmed,
          state,
          entitlements,
        });
      } catch (error) {
        if (error instanceof StripeConfigError) {
          res.status(error.httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }

        const fsErr = classifyFirestoreServerError(error);
        if (fsErr.isPermissionOrAdcError) {
          res.status(503).json({
            error:
              'El backend no dispone de permisos IAM suficientes sobre Firestore.',
            code: fsErr.code,
          });
          return;
        }

        console.error(
          `[FinanTool Stripe] Error consultando checkout-session-status para uid=${uid}.`,
          formatSafeStripeErrorForLog(error)
        );
        res.status(502).json({
          error: 'No se pudo consultar el estado de la sesión de pago.',
          code: 'STRIPE_SESSION_STATUS_ERROR',
        });
      }
    }
  );

  return router;
}
