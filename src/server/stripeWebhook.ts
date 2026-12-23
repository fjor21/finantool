import express, { type Request, type Response, type Router } from 'express';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type Stripe from 'stripe';
import {
  classifyFirestoreServerError,
  computeEntitlementFlags,
  getAdminDb,
  type ServerPlanId,
  type ServerStripeUserProfileFields,
  type ServerSubscriptionStatus,
} from './firebaseAdmin.ts';
import {
  StripeConfigError,
  formatSafeStripeErrorForLog,
  getStripeCustomerFieldForMode,
  getStripeWebhookConfig,
  isStripeExplicitlyDisabled,
  readModeStripeCustomerId,
  type StripeMode,
} from './stripeClient.ts';

export interface StripeWebhookApiClient {
  webhooks: {
    constructEvent: (
      payload: string | Buffer,
      header: string | string[],
      secret: string
    ) => Stripe.Event;
  };
  subscriptions?: {
    retrieve?: (id: string) => Promise<Stripe.Subscription>;
  };
}

export interface PurchaseRecordWrite {
  id: string;
  uid: string;
  type: 'kit' | 'subscription';
  status: 'paid' | 'failed' | 'refunded';
  stripeSessionId?: string | null;
  paymentIntentId?: string | null;
  stripeInvoiceId?: string | null;
  stripeSubscriptionId?: string | null;
  amountTotal?: number | null;
  currency?: string | null;
}

export interface WebhookUserSnapshot {
  uid: string;
  data: ServerStripeUserProfileFields;
}

export interface WebhookTransactionContext {
  hasProcessedEvent: (eventId: string) => Promise<boolean>;
  findUserByUid: (uid: string) => Promise<WebhookUserSnapshot | null>;
  findUserByStripeCustomerId: (
    customerId: string,
    mode: StripeMode
  ) => Promise<WebhookUserSnapshot | null>;
  findKitPurchaseByPaymentIntent: (
    uid: string,
    paymentIntentId: string
  ) => Promise<{ id: string; type?: string } | null>;
  updateUserProfile: (
    uid: string,
    patch: Partial<ServerStripeUserProfileFields>
  ) => Promise<void>;
  upsertPurchase: (uid: string, record: PurchaseRecordWrite) => Promise<void>;
  markEventProcessed: (meta: {
    eventId: string;
    type: string;
    created: number;
    uid: string | null;
    ignoredOutOfOrder?: boolean;
  }) => Promise<void>;
}

export interface StripeWebhookStore {
  runTransaction: <T>(
    fn: (ctx: WebhookTransactionContext) => Promise<T>
  ) => Promise<T>;
}

export interface StripeWebhookDeps {
  getWebhookConfig?: () => {
    stripe: StripeWebhookApiClient;
    webhookSecret: string;
    mode?: StripeMode;
  };
  store?: StripeWebhookStore;
  isStripeDisabled?: () => boolean;
}

const SUPPORTED_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
  'charge.refunded',
]);

function normalizeStripeSubscriptionStatus(
  status: string | undefined
): ServerSubscriptionStatus {
  switch (status) {
    case 'active':
    case 'trialing':
    case 'past_due':
    case 'canceled':
    case 'incomplete':
      return status;
    case 'unpaid':
      return 'past_due';
    case 'incomplete_expired':
    case 'paused':
      return 'canceled';
    default:
      return 'none';
  }
}

function getCurrentPlanFromUser(
  user: ServerStripeUserProfileFields | undefined
): ServerPlanId {
  const status = normalizeStripeSubscriptionStatus(user?.subscriptionStatus);
  const active = status === 'active' || status === 'trialing';
  return user?.plan === 'premium' && active ? 'premium' : 'free';
}

function unixSecondsToIso(seconds: number | null | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  return new Date(seconds * 1000).toISOString();
}

function extractCustomerId(
  customer: string | { id: string } | null | undefined
): string | null {
  if (typeof customer === 'string' && customer.trim().length > 0) {
    return customer.trim();
  }
  if (customer && typeof customer === 'object' && typeof customer.id === 'string') {
    return customer.id.trim();
  }
  return null;
}

function extractId(
  value: string | { id: string } | null | undefined
): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  if (value && typeof value === 'object' && typeof value.id === 'string') {
    return value.id.trim();
  }
  return null;
}

function extractSubscriptionPeriodEnd(
  sub: Stripe.Subscription | null | undefined
): string | null {
  if (!sub) return null;
  const firstItemEnd = sub.items?.data?.[0]?.current_period_end;
  if (typeof firstItemEnd === 'number') {
    return unixSecondsToIso(firstItemEnd);
  }
  const legacyTopLevelEnd = (
    sub as unknown as { current_period_end?: number | null }
  ).current_period_end;
  if (typeof legacyTopLevelEnd === 'number') {
    return unixSecondsToIso(legacyTopLevelEnd);
  }
  return null;
}

function createFirestoreWebhookStore(): StripeWebhookStore {
  return {
    async runTransaction<T>(
      fn: (ctx: WebhookTransactionContext) => Promise<T>
    ): Promise<T> {
      const db = getAdminDb();
      return db.runTransaction(async (tx) => {
        const ctx: WebhookTransactionContext = {
          async hasProcessedEvent(eventId: string) {
            const ref = db.collection('stripeEvents').doc(eventId);
            const snap = await tx.get(ref);
            return snap.exists;
          },

          async findUserByUid(uid: string) {
            const ref = db.collection('users').doc(uid);
            const snap = await tx.get(ref);
            if (!snap.exists) return null;
            return {
              uid,
              data: snap.data() as ServerStripeUserProfileFields,
            };
          },

          async findUserByStripeCustomerId(customerId: string, mode: StripeMode) {
            const modeField = getStripeCustomerFieldForMode(mode);
            const oppositeMode: StripeMode = mode === 'live' ? 'test' : 'live';
            const modeQuery = db
              .collection('users')
              .where(modeField, '==', customerId)
              .limit(1);
            const modeSnap = await tx.get(modeQuery);
            if (!modeSnap.empty) {
              const docSnap = modeSnap.docs[0];
              return {
                uid: docSnap.id,
                data: docSnap.data() as ServerStripeUserProfileFields,
              };
            }

            // Compatibilidad temporal con usuarios heredados que solo tienen stripeCustomerId
            const legacyQuery = db
              .collection('users')
              .where('stripeCustomerId', '==', customerId)
              .limit(1);
            const legacySnap = await tx.get(legacyQuery);
            if (legacySnap.empty) return null;
            const docSnap = legacySnap.docs[0];
            const data = docSnap.data() as ServerStripeUserProfileFields;
            const oppositeId = readModeStripeCustomerId(data, oppositeMode);
            const existingModeId = readModeStripeCustomerId(data, mode);
            if (oppositeId === customerId) {
              return null;
            }
            if (existingModeId && existingModeId !== customerId) {
              return null;
            }
            return {
              uid: docSnap.id,
              data,
            };
          },

          async findKitPurchaseByPaymentIntent(
            uid: string,
            paymentIntentId: string
          ) {
            const q = db
              .collection('users')
              .doc(uid)
              .collection('purchases')
              .where('paymentIntentId', '==', paymentIntentId)
              .limit(1);
            const snap = await tx.get(q);
            if (snap.empty) return null;
            const docSnap = snap.docs[0];
            const data = docSnap.data() as { type?: string };
            return { id: docSnap.id, type: data.type };
          },

          async updateUserProfile(
            uid: string,
            patch: Partial<ServerStripeUserProfileFields>
          ) {
            const ref = db.collection('users').doc(uid);
            tx.set(
              ref,
              {
                ...patch,
                uid,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          },

          async upsertPurchase(uid: string, record: PurchaseRecordWrite) {
            const ref = db
              .collection('users')
              .doc(uid)
              .collection('purchases')
              .doc(record.id);
            tx.set(
              ref,
              {
                ...record,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          },

          async markEventProcessed(meta) {
            const ref = db.collection('stripeEvents').doc(meta.eventId);
            const ttlMs = 30 * 24 * 60 * 60 * 1000;
            tx.set(ref, {
              eventId: meta.eventId,
              type: meta.type,
              created: meta.created,
              uid: meta.uid,
              ignoredOutOfOrder: Boolean(meta.ignoredOutOfOrder),
              processedAt: FieldValue.serverTimestamp(),
              expiresAt: Timestamp.fromMillis(Date.now() + ttlMs),
            });
          },
        };

        return fn(ctx);
      });
    },
  };
}

export class StripeLiveEventRejectedError extends Error {
  readonly code = 'STRIPE_LIVE_EVENT_REJECTED';
  readonly httpStatus = 403;

  constructor() {
    super(
      'Los eventos de Stripe en modo LIVE están rechazados cuando STRIPE_MODE=test.'
    );
    this.name = 'StripeLiveEventRejectedError';
  }
}

export class StripeTestEventRejectedError extends Error {
  readonly code = 'STRIPE_TEST_EVENT_REJECTED';
  readonly httpStatus = 403;

  constructor() {
    super(
      'Los eventos de Stripe en modo TEST están rechazados cuando STRIPE_MODE=live.'
    );
    this.name = 'StripeTestEventRejectedError';
  }
}

function buildModeCustomerPatch(
  customerId: string | null,
  existingData: ServerStripeUserProfileFields,
  mode: StripeMode
): Partial<ServerStripeUserProfileFields> {
  const modeField = getStripeCustomerFieldForMode(mode);
  const oppositeMode: StripeMode = mode === 'live' ? 'test' : 'live';
  const oppositeCustomerId = readModeStripeCustomerId(existingData, oppositeMode);
  const existingModeCustomerId = readModeStripeCustomerId(existingData, mode);

  if (customerId && oppositeCustomerId && customerId === oppositeCustomerId) {
    // Nunca copiar un cliente del entorno opuesto al entorno activo.
    return existingModeCustomerId ? { [modeField]: existingModeCustomerId } : {};
  }

  const nextCustomerId = customerId ?? existingModeCustomerId ?? null;
  if (!nextCustomerId) {
    return {};
  }
  return { [modeField]: nextCustomerId };
}

export async function processStripeWebhookEvent(
  event: Stripe.Event,
  store: StripeWebhookStore,
  stripe?: StripeWebhookApiClient,
  expectedMode: StripeMode = 'test'
): Promise<{
  duplicate: boolean;
  ignoredUnsupported?: boolean;
  ignoredOutOfOrder?: boolean;
  uid?: string | null;
}> {
  if (expectedMode === 'test' && event.livemode === true) {
    throw new StripeLiveEventRejectedError();
  }
  if (expectedMode === 'live' && event.livemode !== true) {
    throw new StripeTestEventRejectedError();
  }

  if (!SUPPORTED_EVENTS.has(event.type)) {
    return { duplicate: false, ignoredUnsupported: true };
  }

  // Fetch live subscription before entering Firestore transaction if needed
  let prefetchedSubscription: Stripe.Subscription | null = null;
  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    const subId = extractId(session.subscription);
    if (
      session.mode === 'subscription' &&
      subId &&
      typeof stripe?.subscriptions?.retrieve === 'function'
    ) {
      prefetchedSubscription = await stripe.subscriptions.retrieve(subId);
    }
  }

  return store.runTransaction(async (ctx) => {
    // 1. Atomic idempotency check
    if (await ctx.hasProcessedEvent(event.id)) {
      return { duplicate: true };
    }

    const resolveUser = async (
      metadataUid: unknown,
      clientRefUid: unknown,
      customerId: string | null
    ): Promise<WebhookUserSnapshot | null> => {
      const candidateUid =
        typeof metadataUid === 'string' && metadataUid.trim().length > 0
          ? metadataUid.trim()
          : typeof clientRefUid === 'string' && clientRefUid.trim().length > 0
            ? clientRefUid.trim()
            : null;

      if (candidateUid) {
        const found = await ctx.findUserByUid(candidateUid);
        if (found) return found;
        return {
          uid: candidateUid,
          data: {
            uid: candidateUid,
            plan: 'free',
            subscriptionStatus: 'none',
            hasPurchasedKit: false,
          },
        };
      }

      if (customerId) {
        return ctx.findUserByStripeCustomerId(customerId, expectedMode);
      }

      return null;
    };

    // --- Event handlers ---
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const customerId = extractCustomerId(session.customer);
      const userSnap = await resolveUser(
        session.metadata?.firebaseUid,
        session.client_reference_id,
        customerId
      );

      if (!userSnap) {
        await ctx.markEventProcessed({
          eventId: event.id,
          type: event.type,
          created: event.created,
          uid: null,
        });
        return { duplicate: false, uid: null };
      }

      const productHint = session.metadata?.product;
      const isKit =
        productHint === 'kit' ||
        (productHint !== 'premium' && session.mode === 'payment');

      if (isKit) {
        const isPaid =
          event.type === 'checkout.session.async_payment_succeeded' ||
          session.payment_status === 'paid';

        if (!isPaid) {
          await ctx.markEventProcessed({
            eventId: event.id,
            type: event.type,
            created: event.created,
            uid: userSnap.uid,
          });
          return { duplicate: false, uid: userSnap.uid };
        }

        const lastKitAt = userSnap.data.lastKitEventAt ?? 0;
        if (event.created < lastKitAt) {
          await ctx.markEventProcessed({
            eventId: event.id,
            type: event.type,
            created: event.created,
            uid: userSnap.uid,
            ignoredOutOfOrder: true,
          });
          return {
            duplicate: false,
            ignoredOutOfOrder: true,
            uid: userSnap.uid,
          };
        }

        const existingPlan = getCurrentPlanFromUser(userSnap.data);
        const paymentIntentId = extractId(session.payment_intent);

        await ctx.updateUserProfile(userSnap.uid, {
          ...buildModeCustomerPatch(customerId, userSnap.data, expectedMode),
          hasPurchasedKit: true,
          lastKitEventAt: event.created,
          // Kit NO concede Premium; mantiene el plan actual del usuario.
          entitlements: computeEntitlementFlags(existingPlan, true),
        });

        await ctx.upsertPurchase(userSnap.uid, {
          id: session.id,
          uid: userSnap.uid,
          type: 'kit',
          status: 'paid',
          stripeSessionId: session.id,
          paymentIntentId,
          amountTotal: session.amount_total ?? 2900,
          currency: session.currency ?? 'eur',
        });
      } else {
        // Subscription checkout
        const lastSubAt = userSnap.data.lastSubscriptionEventAt ?? 0;
        if (event.created < lastSubAt) {
          await ctx.markEventProcessed({
            eventId: event.id,
            type: event.type,
            created: event.created,
            uid: userSnap.uid,
            ignoredOutOfOrder: true,
          });
          return {
            duplicate: false,
            ignoredOutOfOrder: true,
            uid: userSnap.uid,
          };
        }

        const subId = extractId(session.subscription);
        const resolvedCustomerId =
          customerId ?? extractCustomerId(prefetchedSubscription?.customer);
        const existingKit = Boolean(userSnap.data.hasPurchasedKit);
        const subStatus: ServerSubscriptionStatus = prefetchedSubscription
          ? normalizeStripeSubscriptionStatus(prefetchedSubscription.status)
          : session.payment_status === 'paid'
            ? 'active'
            : 'incomplete';
        const isSubActive =
          subStatus === 'active' || subStatus === 'trialing';
        const nextPlan: ServerPlanId = isSubActive ? 'premium' : 'free';

        await ctx.updateUserProfile(userSnap.uid, {
          ...buildModeCustomerPatch(resolvedCustomerId, userSnap.data, expectedMode),
          stripeSubscriptionId:
            subId ?? userSnap.data.stripeSubscriptionId ?? null,
          subscriptionStatus: subStatus,
          plan: nextPlan,
          cancelAtPeriodEnd: Boolean(
            prefetchedSubscription?.cancel_at_period_end
          ),
          currentPeriodEnd:
            extractSubscriptionPeriodEnd(prefetchedSubscription) ??
            userSnap.data.currentPeriodEnd ??
            null,
          lastSubscriptionEventAt: event.created,
          // Premium NO incluye el Kit.
          entitlements: computeEntitlementFlags(nextPlan, existingKit),
        });
      }

      await ctx.markEventProcessed({
        eventId: event.id,
        type: event.type,
        created: event.created,
        uid: userSnap.uid,
      });
      return { duplicate: false, uid: userSnap.uid };
    }

    if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const customerId = extractCustomerId(session.customer);
      const userSnap = await resolveUser(
        session.metadata?.firebaseUid,
        session.client_reference_id,
        customerId
      );

      if (userSnap && session.mode === 'payment') {
        await ctx.upsertPurchase(userSnap.uid, {
          id: session.id,
          uid: userSnap.uid,
          type: 'kit',
          status: 'failed',
          stripeSessionId: session.id,
          paymentIntentId: extractId(session.payment_intent),
          amountTotal: session.amount_total ?? 2900,
          currency: session.currency ?? 'eur',
        });
      }

      await ctx.markEventProcessed({
        eventId: event.id,
        type: event.type,
        created: event.created,
        uid: userSnap?.uid ?? null,
      });
      return { duplicate: false, uid: userSnap?.uid ?? null };
    }

    if (
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const customerId = extractCustomerId(subscription.customer);
      const userSnap = await resolveUser(
        subscription.metadata?.firebaseUid,
        null,
        customerId
      );

      if (!userSnap) {
        await ctx.markEventProcessed({
          eventId: event.id,
          type: event.type,
          created: event.created,
          uid: null,
        });
        return { duplicate: false, uid: null };
      }

      const lastSubAt = userSnap.data.lastSubscriptionEventAt ?? 0;
      if (event.created < lastSubAt) {
        await ctx.markEventProcessed({
          eventId: event.id,
          type: event.type,
          created: event.created,
          uid: userSnap.uid,
          ignoredOutOfOrder: true,
        });
        return {
          duplicate: false,
          ignoredOutOfOrder: true,
          uid: userSnap.uid,
        };
      }

      const existingKit = Boolean(userSnap.data.hasPurchasedKit);
      const nextStatus: ServerSubscriptionStatus =
        event.type === 'customer.subscription.deleted'
          ? 'canceled'
          : normalizeStripeSubscriptionStatus(subscription.status);
      const isSubActive =
        nextStatus === 'active' || nextStatus === 'trialing';
      const nextPlan: ServerPlanId = isSubActive ? 'premium' : 'free';

      await ctx.updateUserProfile(userSnap.uid, {
        ...buildModeCustomerPatch(customerId, userSnap.data, expectedMode),
        stripeSubscriptionId: subscription.id,
        subscriptionStatus: nextStatus,
        plan: nextPlan,
        cancelAtPeriodEnd:
          event.type === 'customer.subscription.deleted'
            ? false
            : Boolean(subscription.cancel_at_period_end),
        currentPeriodEnd:
          extractSubscriptionPeriodEnd(subscription) ??
          userSnap.data.currentPeriodEnd ??
          null,
        lastSubscriptionEventAt: event.created,
        entitlements: computeEntitlementFlags(nextPlan, existingKit),
      });

      await ctx.markEventProcessed({
        eventId: event.id,
        type: event.type,
        created: event.created,
        uid: userSnap.uid,
      });
      return { duplicate: false, uid: userSnap.uid };
    }

    if (
      event.type === 'invoice.paid' ||
      event.type === 'invoice.payment_failed'
    ) {
      const invoice = event.data.object as Stripe.Invoice;
      const legacyInvoice = invoice as unknown as {
        subscription?: string | { id: string } | null;
        subscription_details?: { metadata?: Record<string, string> | null } | null;
      };
      const customerId = extractCustomerId(invoice.customer);
      const subDetails = invoice.parent?.subscription_details;
      const subscriptionId =
        extractId(subDetails?.subscription) ??
        extractId(legacyInvoice.subscription);
      const userSnap = await resolveUser(
        subDetails?.metadata?.firebaseUid ??
          legacyInvoice.subscription_details?.metadata?.firebaseUid ??
          invoice.metadata?.firebaseUid,
        null,
        customerId
      );

      if (!userSnap || !subscriptionId) {
        await ctx.markEventProcessed({
          eventId: event.id,
          type: event.type,
          created: event.created,
          uid: userSnap?.uid ?? null,
        });
        return { duplicate: false, uid: userSnap?.uid ?? null };
      }

      const lastSubAt = userSnap.data.lastSubscriptionEventAt ?? 0;
      if (event.created < lastSubAt) {
        await ctx.markEventProcessed({
          eventId: event.id,
          type: event.type,
          created: event.created,
          uid: userSnap.uid,
          ignoredOutOfOrder: true,
        });
        return {
          duplicate: false,
          ignoredOutOfOrder: true,
          uid: userSnap.uid,
        };
      }

      const existingKit = Boolean(userSnap.data.hasPurchasedKit);

      if (event.type === 'invoice.paid') {
        const lineEnd = invoice.lines?.data?.[0]?.period?.end;
        const periodEndIso = unixSecondsToIso(
          typeof lineEnd === 'number' ? lineEnd : invoice.period_end
        );

        await ctx.updateUserProfile(userSnap.uid, {
          ...buildModeCustomerPatch(customerId, userSnap.data, expectedMode),
          stripeSubscriptionId: subscriptionId,
          subscriptionStatus: 'active',
          plan: 'premium',
          currentPeriodEnd: periodEndIso ?? userSnap.data.currentPeriodEnd ?? null,
          lastSubscriptionEventAt: event.created,
          entitlements: computeEntitlementFlags('premium', existingKit),
        });

        await ctx.upsertPurchase(userSnap.uid, {
          id: invoice.id,
          uid: userSnap.uid,
          type: 'subscription',
          status: 'paid',
          stripeInvoiceId: invoice.id,
          stripeSubscriptionId: subscriptionId,
          amountTotal: invoice.amount_paid,
          currency: invoice.currency,
        });
      } else {
        await ctx.updateUserProfile(userSnap.uid, {
          ...buildModeCustomerPatch(customerId, userSnap.data, expectedMode),
          stripeSubscriptionId: subscriptionId,
          subscriptionStatus: 'past_due',
          plan: 'free',
          lastSubscriptionEventAt: event.created,
          entitlements: computeEntitlementFlags('free', existingKit),
        });
      }

      await ctx.markEventProcessed({
        eventId: event.id,
        type: event.type,
        created: event.created,
        uid: userSnap.uid,
      });
      return { duplicate: false, uid: userSnap.uid };
    }

    if (event.type === 'charge.refunded') {
      const charge = event.data.object as Stripe.Charge;
      const customerId = extractCustomerId(charge.customer);
      const paymentIntentId = extractId(charge.payment_intent);
      const userSnap = await resolveUser(
        charge.metadata?.firebaseUid,
        null,
        customerId
      );

      if (!userSnap) {
        await ctx.markEventProcessed({
          eventId: event.id,
          type: event.type,
          created: event.created,
          uid: null,
        });
        return { duplicate: false, uid: null };
      }

      const isFullRefund =
        charge.refunded === true ||
        (charge.amount > 0 && charge.amount_refunded >= charge.amount);

      const matchedKitPurchase = paymentIntentId
        ? await ctx.findKitPurchaseByPaymentIntent(userSnap.uid, paymentIntentId)
        : null;

      const isKitCharge =
        charge.metadata?.product === 'kit' ||
        matchedKitPurchase?.type === 'kit';

      if (isFullRefund && isKitCharge) {
        const lastKitAt = userSnap.data.lastKitEventAt ?? 0;
        if (event.created < lastKitAt) {
          await ctx.markEventProcessed({
            eventId: event.id,
            type: event.type,
            created: event.created,
            uid: userSnap.uid,
            ignoredOutOfOrder: true,
          });
          return {
            duplicate: false,
            ignoredOutOfOrder: true,
            uid: userSnap.uid,
          };
        }

        const existingPlan = getCurrentPlanFromUser(userSnap.data);
        await ctx.updateUserProfile(userSnap.uid, {
          ...buildModeCustomerPatch(customerId, userSnap.data, expectedMode),
          hasPurchasedKit: false,
          lastKitEventAt: event.created,
          entitlements: computeEntitlementFlags(existingPlan, false),
        });

        if (matchedKitPurchase) {
          await ctx.upsertPurchase(userSnap.uid, {
            id: matchedKitPurchase.id,
            uid: userSnap.uid,
            type: 'kit',
            status: 'refunded',
            paymentIntentId,
          });
        }
      }

      await ctx.markEventProcessed({
        eventId: event.id,
        type: event.type,
        created: event.created,
        uid: userSnap.uid,
      });
      return { duplicate: false, uid: userSnap.uid };
    }

    return { duplicate: false, ignoredUnsupported: true };
  });
}

export function createStripeWebhookRouter(
  deps: StripeWebhookDeps = {}
): Router {
  const router = express.Router();
  const resolveConfig = deps.getWebhookConfig ?? (() => getStripeWebhookConfig());
  const store = deps.store ?? createFirestoreWebhookStore();
  const checkStripeDisabled =
    deps.isStripeDisabled ??
    (deps.getWebhookConfig ? () => false : () => isStripeExplicitlyDisabled());

  router.post(
    '/',
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req: Request, res: Response): Promise<void> => {
      if (checkStripeDisabled()) {
        res.status(503).json({
          error: 'La pasarela Stripe está desactivada actualmente (STRIPE_ENABLED=false).',
          code: 'STRIPE_DISABLED',
        });
        return;
      }

      const signatureHeader = req.headers['stripe-signature'];
      if (typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
        res.status(400).json({
          error: 'Falta la cabecera stripe-signature.',
          code: 'WEBHOOK_SIGNATURE_MISSING',
        });
        return;
      }

      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({
          error: 'El cuerpo del webhook debe recibirse en formato raw.',
          code: 'WEBHOOK_RAW_BODY_REQUIRED',
        });
        return;
      }

      let stripe: StripeWebhookApiClient;
      let webhookSecret: string;
      let expectedMode: StripeMode = 'test';
      try {
        const cfg = resolveConfig();
        stripe = cfg.stripe;
        webhookSecret = cfg.webhookSecret;
        expectedMode = cfg.mode ?? 'test';
      } catch (error) {
        if (error instanceof StripeConfigError) {
          res.status(error.httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }
        res.status(503).json({
          error: 'Configuración de webhook Stripe no disponible.',
          code: 'WEBHOOK_CONFIG_ERROR',
        });
        return;
      }

      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(
          req.body,
          signatureHeader,
          webhookSecret
        );
      } catch {
        console.warn('[FinanTool Stripe Webhook] Firma de webhook rechazada.');
        res.status(400).json({
          error: 'Firma de webhook Stripe no válida.',
          code: 'WEBHOOK_SIGNATURE_INVALID',
        });
        return;
      }

      try {
        const outcome = await processStripeWebhookEvent(
          event,
          store,
          stripe,
          expectedMode
        );
        res.status(200).json({
          received: true,
          duplicate: outcome.duplicate,
        });
      } catch (error) {
        if (
          error instanceof StripeLiveEventRejectedError ||
          error instanceof StripeTestEventRejectedError
        ) {
          console.warn(
            `[FinanTool Stripe Webhook] Evento rechazado por modo incompatible (${error.code}, ${event.id}).`
          );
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
          `[FinanTool Stripe Webhook] Error procesando evento ${event.id} (${event.type}).`,
          formatSafeStripeErrorForLog(error)
        );
        res.status(500).json({
          error: 'Error procesando el evento de webhook Stripe.',
          code: 'WEBHOOK_PROCESSING_FAILED',
        });
      }
    }
  );

  return router;
}
