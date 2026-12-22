import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  getAdminDb,
  isGooglePlaySubscriptionCurrentlyActive,
  resolveServerEntitlementsFromUserData,
  type ServerAccountEntitlements,
} from './firebaseAdmin.ts';
import {
  hashFirebaseUid,
  isValidSha256Hex,
  type EvaluatedGooglePlaySubscription,
} from './googlePlayClient.ts';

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
  linkedTokenHash?: string | null;
  packageName: string;
  evaluation: EvaluatedGooglePlaySubscription;
  eventSource: 'verify_endpoint' | 'rtdn';
  messageId?: string | null;
  apiFetchedAtMs?: number;
  nowMs?: number;
}

export interface SyncVerifiedSubscriptionResult {
  entitlements: ServerAccountEntitlements;
  wasAlreadyProcessed?: boolean;
  ignoredReason?:
    | 'superseded_token'
    | 'out_of_order_rtdn'
    | 'stale_api_snapshot'
    | 'stale_or_non_current_token'
    | 'duplicate_semantic_rtdn';
}

export interface GooglePlayStore {
  assertTokenOwnershipAvailable: (
    uid: string,
    tokenHash: string,
    linkedTokenHash?: string | null
  ) => Promise<void>;
  ensureObfuscatedAccountMapping: (uid: string) => Promise<string>;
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
  supersededByTokenHash?: unknown;
  linkedPurchaseTokenHash?: unknown;
  isCurrent?: unknown;
  lastEventTimeMillis?: unknown;
  lastApiFetchedAtMs?: unknown;
}

interface StoredObfuscatedAccountDoc {
  uid?: unknown;
  uidHash?: unknown;
}

function toFiniteNumberOrNull(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function createFirestoreGooglePlayStore(
  getDb: () => Firestore = getAdminDb
): GooglePlayStore {
  return {
    async assertTokenOwnershipAvailable(
      uid: string,
      tokenHash: string,
      linkedTokenHash?: string | null
    ): Promise<void> {
      const db = getDb();
      const reads = [db.collection('googlePlayTokens').doc(tokenHash).get()];
      if (linkedTokenHash && linkedTokenHash !== tokenHash) {
        reads.push(db.collection('googlePlayTokens').doc(linkedTokenHash).get());
      }

      const snaps = await Promise.all(reads);
      for (const snap of snaps) {
        if (!snap.exists) continue;
        const data = snap.data() as StoredTokenOwnerDoc | undefined;
        if (typeof data?.uid === 'string' && data.uid !== uid) {
          throw new PurchaseTokenOwnershipConflictError();
        }
      }
    },

    async ensureObfuscatedAccountMapping(uid: string): Promise<string> {
      const db = getDb();
      const uidHash = hashFirebaseUid(uid);
      await db
        .collection('googlePlayAccounts')
        .doc(uidHash)
        .set(
          {
            uid,
            uidHash,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      return uidHash;
    },

    async syncVerifiedSubscription(
      input: SyncVerifiedSubscriptionInput
    ): Promise<SyncVerifiedSubscriptionResult> {
      const db = getDb();
      const nowMs = input.nowMs ?? Date.now();
      const apiFetchedAtMs = input.apiFetchedAtMs ?? nowMs;
      const linkedTokenHash =
        input.linkedTokenHash && input.linkedTokenHash !== input.tokenHash
          ? input.linkedTokenHash
          : null;

      const userRef = db.collection('users').doc(input.uid);
      const tokenRef = db.collection('googlePlayTokens').doc(input.tokenHash);
      const linkedTokenRef = linkedTokenHash
        ? db.collection('googlePlayTokens').doc(linkedTokenHash)
        : null;
      const eventRef = input.messageId
        ? db.collection('googlePlayEvents').doc(input.messageId)
        : null;
      const accountHash = hashFirebaseUid(input.uid);
      const accountRef = db.collection('googlePlayAccounts').doc(accountHash);
      const purchaseDocId = `gplay_${input.tokenHash.slice(0, 24)}`;
      const purchaseRef = userRef.collection('purchases').doc(purchaseDocId);

      return db.runTransaction(async (tx) => {
        const [userSnap, tokenSnap, linkedTokenSnap, eventSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(tokenRef),
          linkedTokenRef ? tx.get(linkedTokenRef) : Promise.resolve(null),
          eventRef ? tx.get(eventRef) : Promise.resolve(null),
        ]);

        const existingUserData = userSnap.exists
          ? (userSnap.data() as Record<string, unknown> | undefined)
          : undefined;

        if (eventSnap && eventSnap.exists) {
          return {
            entitlements: resolveServerEntitlementsFromUserData(
              input.uid,
              existingUserData,
              nowMs
            ),
            wasAlreadyProcessed: true,
          };
        }

        const tokenData = tokenSnap.exists
          ? (tokenSnap.data() as StoredTokenOwnerDoc | undefined)
          : undefined;
        if (typeof tokenData?.uid === 'string' && tokenData.uid !== input.uid) {
          throw new PurchaseTokenOwnershipConflictError();
        }

        const linkedTokenData =
          linkedTokenSnap && linkedTokenSnap.exists
            ? (linkedTokenSnap.data() as StoredTokenOwnerDoc | undefined)
            : undefined;
        if (
          typeof linkedTokenData?.uid === 'string' &&
          linkedTokenData.uid !== input.uid
        ) {
          throw new PurchaseTokenOwnershipConflictError();
        }

        const writeEventIgnored = (
          ignoredReason: NonNullable<SyncVerifiedSubscriptionResult['ignoredReason']>
        ) => {
          if (eventRef && input.messageId) {
            tx.set(eventRef, {
              messageId: input.messageId,
              kind: 'subscription',
              uid: input.uid,
              tokenHash: input.tokenHash,
              notificationType: input.evaluation.record.lastNotificationType,
              ignoredReason,
              processedAt: FieldValue.serverTimestamp(),
              expiresAt: Timestamp.fromMillis(nowMs + GOOGLE_PLAY_EVENT_RETENTION_MS),
            });
          }
          return {
            entitlements: resolveServerEntitlementsFromUserData(
              input.uid,
              existingUserData,
              nowMs
            ),
            wasAlreadyProcessed: ignoredReason === 'duplicate_semantic_rtdn',
            ignoredReason,
          };
        };

        // 1. Superseded token guard: if this purchaseToken was already replaced by a newer
        // subscription token (e.g. monthly -> annual), NEVER let its late CANCELED / EXPIRED /
        // REVOKED events overwrite users/{uid}.
        const supersededBy =
          typeof tokenData?.supersededByTokenHash === 'string' &&
          tokenData.supersededByTokenHash.trim() &&
          tokenData.supersededByTokenHash !== input.tokenHash
            ? tokenData.supersededByTokenHash.trim()
            : null;
        if (supersededBy) {
          tx.set(
            tokenRef,
            {
              subscriptionState: input.evaluation.record.googlePlayState,
              status: input.evaluation.record.status,
              expiryTime: input.evaluation.record.expiryTime,
              lastEventTimeMillis:
                input.evaluation.record.lastEventTimeMillis ??
                toFiniteNumberOrNull(tokenData?.lastEventTimeMillis),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          return writeEventIgnored('superseded_token');
        }

        // 2. Guard against concurrent or unlinked old token events when users/{uid}
        // currently holds a DIFFERENT tokenHash.
        const existingPlaySub = isRecord(existingUserData?.googlePlaySubscription)
          ? existingUserData.googlePlaySubscription
          : null;
        const currentUserTokenHash =
          typeof existingPlaySub?.purchaseTokenHash === 'string' &&
          existingPlaySub.purchaseTokenHash.trim()
            ? existingPlaySub.purchaseTokenHash.trim()
            : null;
        const existingUserPlayActive = isGooglePlaySubscriptionCurrentlyActive(
          existingPlaySub,
          nowMs
        );

        if (currentUserTokenHash && currentUserTokenHash !== input.tokenHash) {
          const isExplicitReplacementOfCurrent =
            linkedTokenHash !== null && linkedTokenHash === currentUserTokenHash;

          if (!isExplicitReplacementOfCurrent) {
            // If current user subscription is active and incoming is non-entitled on a
            // different token, refuse to revoke the active token.
            if (existingUserPlayActive && !input.evaluation.entitled) {
              return writeEventIgnored('stale_or_non_current_token');
            }
            // If both are active without explicit linkedPurchaseToken match, keep whichever
            // has the newer expiry/API fetch timestamp.
            if (existingUserPlayActive && input.evaluation.entitled) {
              const currentExpiryMs =
                typeof existingPlaySub?.expiryTime === 'string'
                  ? Date.parse(existingPlaySub.expiryTime)
                  : NaN;
              if (
                Number.isFinite(currentExpiryMs) &&
                currentExpiryMs > input.evaluation.expiryTimeMs
              ) {
                return writeEventIgnored('stale_or_non_current_token');
              }
            }
          }
        }

        // 3. Temporal ordering & concurrency guard for the SAME tokenHash
        const storedLastEventMs = toFiniteNumberOrNull(tokenData?.lastEventTimeMillis);
        const incomingEventMs = input.evaluation.record.lastEventTimeMillis;

        if (
          input.eventSource === 'rtdn' &&
          incomingEventMs !== null &&
          storedLastEventMs !== null &&
          incomingEventMs < storedLastEventMs
        ) {
          return writeEventIgnored('out_of_order_rtdn');
        }

        const storedApiFetchedAtMs = toFiniteNumberOrNull(tokenData?.lastApiFetchedAtMs);
        if (storedApiFetchedAtMs !== null && apiFetchedAtMs < storedApiFetchedAtMs) {
          return writeEventIgnored('stale_api_snapshot');
        }

        // 4. Semantic duplicate RTDN guard (different messageId for the exact same
        // eventTimeMillis & unchanged Google Play state)
        if (
          input.eventSource === 'rtdn' &&
          incomingEventMs !== null &&
          storedLastEventMs !== null &&
          incomingEventMs === storedLastEventMs &&
          currentUserTokenHash === input.tokenHash &&
          existingPlaySub?.googlePlayState === input.evaluation.record.googlePlayState &&
          existingPlaySub?.expiryTime === input.evaluation.record.expiryTime &&
          existingPlaySub?.autoRenewEnabled === input.evaluation.record.autoRenewEnabled &&
          existingPlaySub?.acknowledgementState ===
            input.evaluation.record.acknowledgementState
        ) {
          return writeEventIgnored('duplicate_semantic_rtdn');
        }

        const preservePurchasedKit = existingUserData?.hasPurchasedKit === true;

        const computedEntitlements = {
          propertyComparator: input.evaluation.entitled,
          csvExport: input.evaluation.entitled,
          scenarioHistory: input.evaluation.entitled,
          homebuyerKit: preservePurchasedKit,
        };

        const effectiveEventTimeMillis =
          incomingEventMs ?? storedLastEventMs ?? null;
        const recordToPersist = {
          ...input.evaluation.record,
          lastEventTimeMillis: effectiveEventTimeMillis,
        };

        const syncFields: Record<string, unknown> = {
          planTier: input.evaluation.planTier,
          plan: input.evaluation.plan,
          subscriptionStatus: input.evaluation.subscriptionStatus,
          currentPeriodEnd: input.evaluation.currentPeriodEnd,
          cancelAtPeriodEnd: input.evaluation.cancelAtPeriodEnd,
          entitlements: computedEntitlements,
          googlePlaySubscription: recordToPersist,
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

        // Persist account obfuscated SHA-256 reverse index atomically
        tx.set(
          accountRef,
          {
            uid: input.uid,
            uidHash: accountHash,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        // If this subscription replaced a previous token (linkedPurchaseToken), bind and
        // mark the previous token as superseded by input.tokenHash atomically.
        if (linkedTokenRef && linkedTokenHash) {
          tx.set(
            linkedTokenRef,
            {
              tokenHash: linkedTokenHash,
              uid: input.uid,
              packageName: input.packageName,
              supersededByTokenHash: input.tokenHash,
              isCurrent: false,
              supersededAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
              ...(linkedTokenSnap && linkedTokenSnap.exists
                ? {}
                : { createdAt: FieldValue.serverTimestamp() }),
            },
            { merge: true }
          );
        }

        // If user had a different active token previously without linkedToken, mark it non-current
        if (
          currentUserTokenHash &&
          currentUserTokenHash !== input.tokenHash &&
          currentUserTokenHash !== linkedTokenHash
        ) {
          const prevCurrentRef = db
            .collection('googlePlayTokens')
            .doc(currentUserTokenHash);
          tx.set(
            prevCurrentRef,
            {
              supersededByTokenHash: input.tokenHash,
              isCurrent: false,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        tx.set(
          tokenRef,
          {
            tokenHash: input.tokenHash,
            uid: input.uid,
            packageName: input.packageName,
            productId: input.evaluation.productId,
            basePlanId: input.evaluation.basePlanId,
            linkedPurchaseTokenHash: linkedTokenHash,
            supersededByTokenHash: null,
            isCurrent: true,
            subscriptionState: input.evaluation.record.googlePlayState,
            status: input.evaluation.record.status,
            latestOrderId: input.evaluation.record.latestOrderId,
            expiryTime: input.evaluation.record.expiryTime,
            lastEventTimeMillis: effectiveEventTimeMillis,
            lastApiFetchedAtMs: apiFetchedAtMs,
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
            linkedPurchaseTokenHash: linkedTokenHash,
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
            eventTimeMillis: incomingEventMs,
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

      // Only accept fallbackObfuscatedUid as a valid SHA-256 hex digest mapped in
      // googlePlayAccounts/{uidHash}; NEVER trust a plain UID directly from external metadata.
      const candidateHash =
        typeof fallbackObfuscatedUid === 'string'
          ? fallbackObfuscatedUid.trim().toLowerCase()
          : '';
      if (isValidSha256Hex(candidateHash)) {
        const accountSnap = await db
          .collection('googlePlayAccounts')
          .doc(candidateHash)
          .get();
        if (accountSnap.exists) {
          const accountData = accountSnap.data() as
            | StoredObfuscatedAccountDoc
            | undefined;
          const mappedUid =
            typeof accountData?.uid === 'string' ? accountData.uid.trim() : '';
          if (
            mappedUid &&
            hashFirebaseUid(mappedUid) === candidateHash
          ) {
            const userSnap = await db.collection('users').doc(mappedUid).get();
            if (userSnap.exists) {
              return mappedUid;
            }
          }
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
