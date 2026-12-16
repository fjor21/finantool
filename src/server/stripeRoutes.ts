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
  type ServerStripeUserProfileFields,
} from './firebaseAdmin.ts';
import {
  StripeConfigError,
  buildStripeReturnUrls,
  getStripeClient,
  resolveCatalogItem,
  type StripeProductKey,
  type StripeServerConfig,
} from './stripeClient.ts';

export interface StripeCheckoutApiClient {
  customers: {
    create: (
      params: { email?: string; metadata?: Record<string, string> },
      options?: { idempotencyKey?: string }
    ) => Promise<{ id: string }>;
  };
  checkout: {
    sessions: {
      create: (params: Record<string, unknown>) => Promise<{ id: string; url: string | null }>;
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
    email: string | null
  ) => Promise<string>;
}

export interface StripeRouterDeps {
  verifyToken?: VerifyIdTokenFn;
  getStripe?: () => { stripe: StripeCheckoutApiClient; config: StripeServerConfig };
  store?: StripeUserStore;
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
      email: string | null
    ): Promise<string> {
      const db = getAdminDb();
      const userRef = db.collection('users').doc(uid);

      return db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        const existingData = snap.exists
          ? (snap.data() as ServerStripeUserProfileFields)
          : undefined;
        const existingCustomerId =
          typeof existingData?.stripeCustomerId === 'string' &&
          existingData.stripeCustomerId.trim().length > 0
            ? existingData.stripeCustomerId.trim()
            : null;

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
            stripeCustomerId: candidateCustomerId,
            plan: 'free',
            subscriptionStatus: 'none',
            hasPurchasedKit: false,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          tx.update(userRef, {
            stripeCustomerId: candidateCustomerId,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        return candidateCustomerId;
      });
    },
  };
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

        let stripeCustomerId =
          typeof profile?.stripeCustomerId === 'string' &&
          profile.stripeCustomerId.trim().length > 0
            ? profile.stripeCustomerId.trim()
            : null;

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
          const hasLiveSub = existingSubs.data.some(
            (sub) => sub.status === 'active' || sub.status === 'trialing'
          );
          if (hasLiveSub) {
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
              },
            },
            {
              idempotencyKey: `finantool_customer_${uid}`,
            }
          );

          stripeCustomerId = await store.saveStripeCustomerIdIfMissing(
            uid,
            createdCustomer.id,
            req.auth?.email ?? null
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
          `[FinanTool Stripe] Error creando Checkout para uid=${uid}.`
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
        if ('customerId' in bodyRecord || 'stripeCustomerId' in bodyRecord) {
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
        const returnUrls = buildStripeReturnUrls(config.appOrigin);
        const profile = await store.getUserProfile(uid);

        const stripeCustomerId =
          typeof profile?.stripeCustomerId === 'string' &&
          profile.stripeCustomerId.trim().length > 0
            ? profile.stripeCustomerId.trim()
            : null;

        if (!stripeCustomerId) {
          res.status(400).json({
            error:
              'Tu cuenta aún no tiene un cliente de facturación asociado en Stripe.',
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

        console.error(
          `[FinanTool Stripe] Error creando Customer Portal para uid=${uid}.`
        );
        res.status(502).json({
          error: 'No se pudo abrir el portal de gestión de suscripción.',
          code: 'STRIPE_PORTAL_ERROR',
        });
      }
    }
  );

  return router;
}
