import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  getAdminDb,
  resolveServerEntitlementsFromUserData,
  type ServerAccountEntitlements,
} from './firebaseAdmin.ts';
import type { EvaluatedGooglePlaySubscription } from './googlePlayClient.ts';

export const GOOGLE_PLAY_EVENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export class PurchaseTokenOwnershipConflictError extends Error {
  readonly code = 'PURCHASE_TOKEN_OWNED_BY_OTHER_USER';
  readonly httpStatus = 409;

  constructor(message = 'Este token de compra ya está asociado a otra cuenta.') {
    super(message);
    this.name = 'PurchaseTokenOwnershipConflictError';
  }
}

export interface SyncVerifiedSubscriptionInput {
  uid: string;
  email: string | null;
  tokenHash: string;
  packageName: string;
  evaluation: EvaluatedGooglePlaySubscription;
  eventSource: 'verify_endpoint' | 'rtdn';
  messageId?: string | null;
  nowMs?: number;
}

export interface SyncVerifiedSubscriptionResult {
  entitlements: ServerAccountEntitlements;
  wasAlreadyProcessed?: boolean;
}

export interface GooglePlayStore {
  assertTokenOwnershipAvailable: (uid: string, tokenHash: string) => Promise<void>;
  syncVerifiedSubscription: (
    input: SyncVerifiedSubscriptionInput
  ) => Promise<SyncVerifiedSubscriptionResult>;
  getUserBillingStatus: (
    uid: string,
    nowMs?: number
  ) => Promise<ServerAccountEntitlements>;
  findUidByTokenHash: (
    tokenHash: string,
    fallbackObfuscatedUid?: string | null
  ) => Promise<string | null>;
  isRtdnEventAlreadyProcessed: (messageId: string) => Promise<boolean>;
  markRtdnEventProcessed: (params: {
    messageId: string;
    uid: string | null;
    tokenHash: string | null;
    notificationType: number | null;
    kind: 'subscription' | 'test' | 'unlinked';
    nowMs?: number;
  }) => Promise<void>;
}

interface StoredTokenOwnerDoc {
  uid?: unknown;
  lastEventTimeMillis?: unknown;
}

export function createFirestoreGooglePlayStore(
  getDb: () => Firestore = getAdminDb
): GooglePlayStore {
  return {
    async assertTokenOwnershipAvailable(uid: string, tokenHash: string): Promise<void> {
      const db = getDb();
      const tokenRef = db.collection('googlePlayTokens').doc(tokenHash);
      const tokenSnap = await tokenRef.get();
      if (!tokenSnap.exists) {
        return;
      }
      const data = tokenSnap.data() as StoredTokenOwnerDoc | undefined;
      if (typeof data?.uid === 'string' && data.uid !== uid) {
        throw new PurchaseTokenOwnershipConflictError();
      }
    },

    async syncVerifiedSubscription(
      input: SyncVerifiedSubscriptionInput
    ): Promise<SyncVerifiedSubscriptionResult> {
      const db = getDb();
      const nowMs = input.nowMs ?? Date.now();
      const userRef = db.collection('users').doc(input.uid);
      const tokenRef = db.collection('googlePlayTokens').doc(input.tokenHash);
      const eventRef = input.messageId
        ? db.collection('googlePlayEvents').doc(input.messageId)
        : null;
      const purchaseDocId = `gplay_${input.tokenHash.slice(0, 24)}`;
      const purchaseRef = userRef.collection('purchases').doc(purchaseDocId);

      return db.runTransaction(async (tx) => {
        const [userSnap, tokenSnap, eventSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(tokenRef),
          eventRef ? tx.get(eventRef) : Promise.resolve(null),
        ]);

        if (eventSnap && eventSnap.exists) {
          const existingUser = userSnap.exists
            ? (userSnap.data() as Record<string, unknown> | undefined)
            : undefined;
          return {
            entitlements: resolveServerEntitlementsFromUserData(
              input.uid,
              existingUser,
              nowMs
            ),
            wasAlreadyProcessed: true,
          };
        }

        if (tokenSnap.exists) {
          const tokenData = tokenSnap.data() as StoredTokenOwnerDoc | undefined;
          if (typeof tokenData?.uid === 'string' && tokenData.uid !== input.uid) {
            throw new PurchaseTokenOwnershipConflictError();
          }
        }

        const existingUserData = userSnap.exists
          ? (userSnap.data() as Record<string, unknown> | undefined)
          : undefined;
        const preservePurchasedKit = existingUserData?.hasPurchasedKit === true;

        const computedEntitlements = {
          propertyComparator: input.evaluation.entitled,
          csvExport: input.evaluation.entitled,
          scenarioHistory: input.evaluation.entitled,
          homebuyerKit: preservePurchasedKit,
        };

        const syncFields: Record<string, unknown> = {
          planTier: input.evaluation.planTier,
          plan: input.evaluation.plan,
          subscriptionStatus: input.evaluation.subscriptionStatus,
          currentPeriodEnd: input.evaluation.currentPeriodEnd,
          cancelAtPeriodEnd: input.evaluation.cancelAtPeriodEnd,
          entitlements: computedEntitlements,
          googlePlaySubscription: input.evaluation.record,
          updatedAt: FieldValue.serverTimestamp(),
        };

        if (!userSnap.exists) {
          const safeEmail = (input.email || '').trim().slice(0, 320);
          const safeName = (
            (safeEmail.split('@')[0] || '').trim() || 'Usuario'
          ).slice(0, 100);
          tx.set(userRef, {
            uid: input.uid,
            email: safeEmail,
            displayName: safeName,
            hasPurchasedKit: false,
            ...syncFields,
            createdAt: FieldValue.serverTimestamp(),
          });
        } else {
          // Update ONLY billing/entitlement fields; never overwrite displayName, email,
          // createdAt, aiConsent, or unrelated fields.
          tx.update(userRef, syncFields);
        }

        tx.set(
          tokenRef,
          {
            tokenHash: input.tokenHash,
            uid: input.uid,
            packageName: input.packageName,
            productId: input.evaluation.productId,
            basePlanId: input.evaluation.basePlanId,
            subscriptionState: input.evaluation.record.googlePlayState,
            status: input.evaluation.record.status,
            latestOrderId: input.evaluation.record.latestOrderId,
            expiryTime: input.evaluation.record.expiryTime,
            lastEventTimeMillis: input.evaluation.record.lastEventTimeMillis,
            updatedAt: FieldValue.serverTimestamp(),
            ...(tokenSnap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
          },
          { merge: true }
        );

        // Purchase audit record: NEVER store raw purchaseToken
        tx.set(
          purchaseRef,
          {
            id: purchaseDocId,
            uid: input.uid,
            provider: 'google_play',
            type: 'subscription',
            productId: input.evaluation.productId,
            basePlanId: input.evaluation.basePlanId,
            status: input.evaluation.record.status,
            latestOrderId: input.evaluation.record.latestOrderId,
            purchaseTokenHash: input.tokenHash,
            expiryTime: input.evaluation.record.expiryTime,
            source: input.eventSource,
            updatedAt: FieldValue.serverTimestamp(),
            createdAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        if (eventRef && input.messageId) {
          tx.set(eventRef, {
            messageId: input.messageId,
            kind: 'subscription',
            uid: input.uid,
            tokenHash: input.tokenHash,
            notificationType: input.evaluation.record.lastNotificationType,
            processedAt: FieldValue.serverTimestamp(),
            expiresAt: Timestamp.fromMillis(nowMs + GOOGLE_PLAY_EVENT_RETENTION_MS),
          });
        }

        const mergedSnapshot: Record<string, unknown> = {
          ...(existingUserData ?? {}),
          ...syncFields,
          hasPurchasedKit: preservePurchasedKit,
        };

        return {
          entitlements: resolveServerEntitlementsFromUserData(
            input.uid,
            mergedSnapshot,
            nowMs
          ),
          wasAlreadyProcessed: false,
        };
      });
    },

    async getUserBillingStatus(
      uid: string,
      nowMs: number = Date.now()
    ): Promise<ServerAccountEntitlements> {
      const db = getDb();
      const userSnap = await db.collection('users').doc(uid).get();
      const data = userSnap.exists
        ? (userSnap.data() as Record<string, unknown> | undefined)
        : undefined;
      return resolveServerEntitlementsFromUserData(uid, data, nowMs);
    },

    async findUidByTokenHash(
      tokenHash: string,
      fallbackObfuscatedUid?: string | null
    ): Promise<string | null> {
      const db = getDb();
      const tokenSnap = await db.collection('googlePlayTokens').doc(tokenHash).get();
      if (tokenSnap.exists) {
        const data = tokenSnap.data() as StoredTokenOwnerDoc | undefined;
        if (typeof data?.uid === 'string' && data.uid.trim()) {
          return data.uid.trim();
        }
      }

      const candidate =
        typeof fallbackObfuscatedUid === 'string'
          ? fallbackObfuscatedUid.trim()
          : '';
      if (candidate && /^[a-zA-Z0-9_-]{1,128}$/.test(candidate)) {
        const userSnap = await db.collection('users').doc(candidate).get();
        if (userSnap.exists) {
          return candidate;
        }
      }

      return null;
    },

    async isRtdnEventAlreadyProcessed(messageId: string): Promise<boolean> {
      const db = getDb();
      const eventSnap = await db.collection('googlePlayEvents').doc(messageId).get();
      return eventSnap.exists;
    },

    async markRtdnEventProcessed(params): Promise<void> {
      const db = getDb();
      const nowMs = params.nowMs ?? Date.now();
      await db
        .collection('googlePlayEvents')
        .doc(params.messageId)
        .set(
          {
            messageId: params.messageId,
            kind: params.kind,
            uid: params.uid,
            tokenHash: params.tokenHash,
            notificationType: params.notificationType,
            processedAt: FieldValue.serverTimestamp(),
            expiresAt: Timestamp.fromMillis(nowMs + GOOGLE_PLAY_EVENT_RETENTION_MS),
          },
          { merge: true }
        );
    },
  };
}
