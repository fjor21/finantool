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
  matchStripeCustomerForUser,
  normalizeEmailForStripe,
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
  customer?: string | { id: string } | null;
  client_reference_id: string | null;
  metadata?: Record<string, string> | null;
  livemode?: boolean;
}

export interface StripeCustomerRetrieveResult {
  id: string;
  deleted?: boolean;
  livemode?: boolean;
  email?: string | null;
  metadata?: Record<string, string> | null;
}

export interface StripeSubscriptionRetrieveResult {
  id: string;
  customer: string | { id: string } | null;
  status: string;
  livemode?: boolean;
  metadata?: Record<string, string> | null;
}

export interface StripeCheckoutApiClient {
  customers: {
    create: (
      params: { email?: string; metadata?: Record<string, string> },
      options?: { idempotencyKey?: string }
    ) => Promise<{ id: string }>;
    retrieve?: (id: string) => Promise<StripeCustomerRetrieveResult>;
    search?: (params: {
      query: string;
      limit?: number;
    }) => Promise<{ data: StripeCustomerRetrieveResult[] }>;
    list?: (params: {
      email?: string;
      limit?: number;
    }) => Promise<{ data: StripeCustomerRetrieveResult[] }>;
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
    retrieve?: (id: string) => Promise<StripeSubscriptionRetrieveResult>;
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
  replaceStripeCustomerId?: (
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

    async replaceStripeCustomerId(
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

function extractCustomerIdRef(
  ref: string | { id: string } | null | undefined
): string | null {
  if (typeof ref === 'string' && ref.trim().length > 0) {
    return ref.trim();
  }
  if (ref && typeof ref === 'object' && typeof ref.id === 'string' && ref.id.trim().length > 0) {
    return ref.id.trim();
  }
  return null;
}

async function persistModeCustomerId(params: {
  uid: string;
  customerId: string;
  email: string | null;
  mode: StripeMode;
  store: StripeUserStore;
  overwrite?: boolean;
}): Promise<string> {
  const { uid, customerId, email, mode, store, overwrite } = params;
  if (overwrite && typeof store.replaceStripeCustomerId === 'function') {
    return store.replaceStripeCustomerId(uid, customerId, email, mode);
  }
  return store.saveStripeCustomerIdIfMissing(uid, customerId, email, mode);
}

async function hasActiveSubscriptionForCustomer(
  stripe: StripeCheckoutApiClient,
  customerId: string
): Promise<boolean> {
  if (typeof stripe.subscriptions?.list !== 'function') {
    return false;
  }
  try {
    const subs = await stripe.subscriptions.list({
      customer: customerId,
      status: 'all',
      limit: 10,
    });
    return subs.data.some(
      (s) => s.status === 'active' || s.status === 'trialing' || s.status === 'past_due'
    );
  } catch {
    return false;
  }
}

async function recoverStripeCustomerFromApi(params: {
  uid: string;
  email: string | null;
  mode: StripeMode;
  profile: ServerStripeUserProfileFields | null;
  oppositeCustomerId: string | null;
  stripe: StripeCheckoutApiClient;
  store: StripeUserStore;
  overwriteExisting?: boolean;
}): Promise<string | null> {
  const {
    uid,
    email,
    mode,
    profile,
    oppositeCustomerId,
    stripe,
    store,
    overwriteExisting = false,
  } = params;
  const expectedLivemode = mode === 'live';

  // Tier 3: Recover via stripeSubscriptionId persisted on the user profile
  const storedSubId =
    typeof profile?.stripeSubscriptionId === 'string' &&
    profile.stripeSubscriptionId.trim().length > 0
      ? profile.stripeSubscriptionId.trim()
      : null;

  if (storedSubId && typeof stripe.subscriptions?.retrieve === 'function') {
    try {
      const sub = await stripe.subscriptions.retrieve(storedSubId);
      const subLivemodeMatches =
        typeof sub.livemode === 'boolean'
          ? sub.livemode === expectedLivemode
          : mode === 'test';
      const subCustomerId = extractCustomerIdRef(sub.customer);

      if (
        subLivemodeMatches &&
        subCustomerId &&
        subCustomerId !== oppositeCustomerId
      ) {
        const subMetaUid =
          typeof sub.metadata?.firebaseUid === 'string'
            ? sub.metadata.firebaseUid.trim()
            : '';
        let ownershipVerified = subMetaUid === uid;

        if (!ownershipVerified && !subMetaUid && typeof stripe.customers.retrieve === 'function') {
          try {
            const cus = await stripe.customers.retrieve(subCustomerId);
            ownershipVerified =
              matchStripeCustomerForUser(cus, { uid, email, mode }) !== null;
          } catch {
            ownershipVerified = false;
          }
        }

        if (ownershipVerified) {
          console.info(
            `[FinanTool Stripe] Cliente recuperado vía stripeSubscriptionId en modo ${mode} para uid=${uid}.`
          );
          return await persistModeCustomerId({
            uid,
            customerId: subCustomerId,
            email,
            mode,
            store,
            overwrite: overwriteExisting,
          });
        }
      }
    } catch (error) {
      if (!isStripeCustomerMissingError(error)) {
        const safe = formatSafeStripeErrorForLog(error);
        if (safe.code !== 'resource_missing' && safe.statusCode !== 404) {
          console.warn(
            `[FinanTool Stripe] No se pudo recuperar suscripción en modo ${mode} para uid=${uid}.`,
            safe
          );
        }
      }
    }
  }

  // Tier 4: Safe Stripe Customer lookup (metadata.firebaseUid first, then verified email)
  const candidates = new Map<
    string,
    { customer: StripeCustomerRetrieveResult; match: 'uid_match' | 'email_match' }
  >();

  // 4a. Search by metadata['firebaseUid']
  if (
    typeof stripe.customers.search === 'function' &&
    /^[a-zA-Z0-9._:@-]+$/.test(uid)
  ) {
    try {
      const searchResult = await stripe.customers.search({
        query: `metadata['firebaseUid']:'${uid}'`,
        limit: 10,
      });
      for (const customer of searchResult.data ?? []) {
        if (customer.id === oppositeCustomerId) continue;
        const match = matchStripeCustomerForUser(customer, { uid, email, mode });
        if (match) {
          candidates.set(customer.id, { customer, match });
        }
      }
    } catch (error) {
      console.warn(
        `[FinanTool Stripe] customers.search no disponible o falló en modo ${mode} para uid=${uid}.`,
        formatSafeStripeErrorForLog(error)
      );
    }
  }

  // 4b. List by verified email
  const normalizedEmail = normalizeEmailForStripe(email ?? profile?.email ?? null);
  if (normalizedEmail && typeof stripe.customers.list === 'function') {
    try {
      const listResult = await stripe.customers.list({
        email: normalizedEmail,
        limit: 10,
      });
      for (const customer of listResult.data ?? []) {
        if (customer.id === oppositeCustomerId) continue;
        const match = matchStripeCustomerForUser(customer, {
          uid,
          email: normalizedEmail,
          mode,
        });
        if (match && !candidates.has(customer.id)) {
          candidates.set(customer.id, { customer, match });
        }
      }
    } catch (error) {
      console.warn(
        `[FinanTool Stripe] customers.list por email falló en modo ${mode} para uid=${uid}.`,
        formatSafeStripeErrorForLog(error)
      );
    }
  }

  if (candidates.size === 0) {
    return null;
  }

  const candidateList = Array.from(candidates.values());

  // Rank candidates deterministically:
  // 1) uid_match with active subscription
  // 2) email_match with active subscription
  // 3) uid_match (even without active sub yet)
  // 4) single unambiguous email_match
  let bestCandidateId: string | null = null;
  let bestScore = -1;

  for (const entry of candidateList) {
    const activeSub = await hasActiveSubscriptionForCustomer(
      stripe,
      entry.customer.id
    );
    let score = 0;
    if (entry.match === 'uid_match' && activeSub) score = 4;
    else if (entry.match === 'email_match' && activeSub) score = 3;
    else if (entry.match === 'uid_match') score = 2;
    else if (entry.match === 'email_match' && candidateList.length === 1) score = 1;

    if (score > bestScore) {
      bestScore = score;
      bestCandidateId = entry.customer.id;
    }
  }

  if (!bestCandidateId || bestScore <= 0) {
    return null;
  }

  console.info(
    `[FinanTool Stripe] Cliente recuperado automáticamente en Stripe (${mode}) y sincronizado para uid=${uid}.`
  );
  return await persistModeCustomerId({
    uid,
    customerId: bestCandidateId,
    email,
    mode,
    store,
    overwrite: overwriteExisting,
  });
}

async function resolveCustomerForActiveMode(params: {
  uid: string;
  email: string | null;
  mode: StripeMode;
  profile: ServerStripeUserProfileFields | null;
  stripe: StripeCheckoutApiClient;
  store: StripeUserStore;
  ignoreStoredModeCustomerId?: boolean;
}): Promise<string | null> {
  const {
    uid,
    email,
    mode,
    profile,
    stripe,
    store,
    ignoreStoredModeCustomerId = false,
  } = params;
  const expectedLivemode = mode === 'live';
  const oppositeMode: StripeMode = mode === 'live' ? 'test' : 'live';
  const oppositeCustomerId = readModeStripeCustomerId(profile, oppositeMode);

  let modeCustomerWasStale = ignoreStoredModeCustomerId;

  // Tier 1: Active mode field (stripeCustomerIdLive / stripeCustomerIdTest)
  const modeCustomerId = !ignoreStoredModeCustomerId
    ? readModeStripeCustomerId(profile, mode)
    : null;

  if (modeCustomerId) {
    if (typeof stripe.customers.retrieve !== 'function') {
      return modeCustomerId;
    }
    try {
      const retrieved = await stripe.customers.retrieve(modeCustomerId);
      const livemodeOk =
        typeof retrieved.livemode === 'boolean'
          ? retrieved.livemode === expectedLivemode
          : true;
      if (retrieved && retrieved.deleted !== true && livemodeOk) {
        return modeCustomerId;
      }
      modeCustomerWasStale = true;
      console.warn(
        `[FinanTool Stripe] Cliente guardado en modo ${mode} está eliminado o no coincide con livemode para uid=${uid}; intentando recuperación.`
      );
    } catch (error) {
      if (isStripeCustomerMissingError(error)) {
        modeCustomerWasStale = true;
        console.warn(
          `[FinanTool Stripe] Cliente guardado en modo ${mode} no existe en Stripe para uid=${uid}; intentando recuperación.`,
          formatSafeStripeErrorForLog(error)
        );
      } else {
        throw error;
      }
    }
  }

  // Tier 2: Legacy stripeCustomerId (only if not bound to the opposite mode)
  const legacyCustomerId = readLegacyStripeCustomerId(profile);
  if (
    legacyCustomerId &&
    legacyCustomerId !== oppositeCustomerId &&
    legacyCustomerId !== modeCustomerId
  ) {
    if (mode === 'live') {
      // Nunca reutilizar automáticamente un stripeCustomerId heredado en LIVE sin verificar que existe en la cuenta LIVE.
      if (typeof stripe.customers.retrieve === 'function') {
        try {
          const retrieved = await stripe.customers.retrieve(legacyCustomerId);
          const metaUid =
            typeof retrieved?.metadata?.firebaseUid === 'string'
              ? retrieved.metadata.firebaseUid.trim()
              : '';
          const uidSafe = !metaUid || metaUid === uid;
          if (
            retrieved &&
            retrieved.deleted !== true &&
            retrieved.livemode === true &&
            uidSafe
          ) {
            return await persistModeCustomerId({
              uid,
              customerId: legacyCustomerId,
              email,
              mode: 'live',
              store,
              overwrite: modeCustomerWasStale,
            });
          }
        } catch (error) {
          if (isStripeCustomerMissingError(error)) {
            console.warn(
              `[FinanTool Stripe] Cliente heredado no existe en LIVE para uid=${uid}; continuando búsqueda segura en LIVE.`,
              formatSafeStripeErrorForLog(error)
            );
          } else {
            throw error;
          }
        }
      }
    } else {
      // En modo TEST, verificar si está disponible customers.retrieve o permitir compatibilidad segura con legado TEST.
      if (typeof stripe.customers.retrieve === 'function') {
        try {
          const retrieved = await stripe.customers.retrieve(legacyCustomerId);
          const metaUid =
            typeof retrieved?.metadata?.firebaseUid === 'string'
              ? retrieved.metadata.firebaseUid.trim()
              : '';
          const uidSafe = !metaUid || metaUid === uid;
          if (
            retrieved &&
            retrieved.deleted !== true &&
            retrieved.livemode !== true &&
            uidSafe
          ) {
            return await persistModeCustomerId({
              uid,
              customerId: legacyCustomerId,
              email,
              mode: 'test',
              store,
              overwrite: modeCustomerWasStale,
            });
          }
        } catch (error) {
          if (isStripeCustomerMissingError(error)) {
            console.warn(
              `[FinanTool Stripe] Cliente heredado no existe en TEST para uid=${uid}; continuando búsqueda segura en TEST.`,
              formatSafeStripeErrorForLog(error)
            );
          } else {
            throw error;
          }
        }
      } else {
        return legacyCustomerId;
      }
    }
  }

  // Tiers 3 & 4: Safe recovery via stripeSubscriptionId or Stripe Customer Search/List
  return recoverStripeCustomerFromApi({
    uid,
    email,
    mode,
    profile,
    oppositeCustomerId,
    stripe,
    store,
    overwriteExisting: modeCustomerWasStale,
  });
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

        let stripeCustomerId = await resolveCustomerForActiveMode({
          uid,
          email: req.auth?.email ?? null,
          mode: activeMode,
          profile,
          stripe,
          store,
        });

        const hasActiveStatusInProfile =
          profile?.subscriptionStatus === 'active' ||
          profile?.subscriptionStatus === 'trialing';
        const isOnlyOppositeModeCustomerInProfile =
          activeMode === 'live' &&
          !stripeCustomerId &&
          !readModeStripeCustomerId(profile, 'live') &&
          Boolean(readModeStripeCustomerId(profile, 'test'));

        if (
          product === 'premium' &&
          hasActiveStatusInProfile &&
          !isOnlyOppositeModeCustomerInProfile
        ) {
          res.status(409).json({
            error:
              'Ya tienes una suscripción Premium activa. Puedes gestionarla desde el portal de facturación.',
            code: 'PREMIUM_ALREADY_ACTIVE',
          });
          return;
        }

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
          const hadStaleStoredId = Boolean(
            readModeStripeCustomerId(profile, activeMode)
          );
          const idempotencySuffix = hadStaleStoredId
            ? `_v2_${Date.now().toString(36)}`
            : '';
          const createdCustomer = await stripe.customers.create(
            {
              email: req.auth?.email ?? undefined,
              metadata: {
                firebaseUid: uid,
                stripeMode: activeMode,
              },
            },
            {
              idempotencyKey: `finantool_customer_${activeMode}_${uid}${idempotencySuffix}`,
            }
          );

          stripeCustomerId = await persistModeCustomerId({
            uid,
            customerId: createdCustomer.id,
            email: req.auth?.email ?? null,
            mode: activeMode,
            store,
            overwrite: hadStaleStoredId,
          });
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
            stripeMode: activeMode,
          },
          success_url: returnUrls.checkoutSuccessUrl,
          cancel_url: returnUrls.checkoutCancelUrl,
        };

        if (catalogItem.mode === 'subscription') {
          sessionParams.subscription_data = {
            metadata: {
              firebaseUid: uid,
              product: 'premium',
              stripeMode: activeMode,
            },
          };
        } else {
          sessionParams.payment_intent_data = {
            metadata: {
              firebaseUid: uid,
              product: 'kit',
              stripeMode: activeMode,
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

        let stripeCustomerId = await resolveCustomerForActiveMode({
          uid,
          email: req.auth?.email ?? null,
          mode: activeMode,
          profile,
          stripe,
          store,
        });

        if (!stripeCustomerId) {
          res.status(400).json({
            error:
              'Aún no tienes una suscripción ni un perfil de facturación activo en Stripe para esta cuenta.',
            code: 'STRIPE_CUSTOMER_NOT_FOUND',
            action: 'subscribe_premium',
          });
          return;
        }

        try {
          const portalSession = await stripe.billingPortal.sessions.create({
            customer: stripeCustomerId,
            return_url: returnUrls.portalReturnUrl,
          });
          res.status(200).json({ url: portalSession.url });
          return;
        } catch (portalErr) {
          if (isStripeCustomerMissingError(portalErr)) {
            const recoveredCustomerId = await resolveCustomerForActiveMode({
              uid,
              email: req.auth?.email ?? null,
              mode: activeMode,
              profile,
              stripe,
              store,
              ignoreStoredModeCustomerId: true,
            });
            if (recoveredCustomerId && recoveredCustomerId !== stripeCustomerId) {
              stripeCustomerId = recoveredCustomerId;
              const retriedPortal = await stripe.billingPortal.sessions.create({
                customer: stripeCustomerId,
                return_url: returnUrls.portalReturnUrl,
              });
              res.status(200).json({ url: retriedPortal.url });
              return;
            }
          }
          throw portalErr;
        }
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
              'Aún no tienes una suscripción ni un perfil de facturación activo en Stripe para esta cuenta.',
            code: 'STRIPE_CUSTOMER_NOT_FOUND',
            action: 'subscribe_premium',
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

        const sessionCustomerId = extractCustomerIdRef(session.customer);
        if (sessionCustomerId) {
          try {
            await store.saveStripeCustomerIdIfMissing(
              uid,
              sessionCustomerId,
              req.auth?.email ?? null,
              expectedMode
            );
          } catch {
            // Best-effort customer link backfill; never blocks status check.
          }
        }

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
