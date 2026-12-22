import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { getAdminDb } from '../firebaseAdmin.ts';
import { resolveAuthoritativeAssistantEntitlements } from './assistantPlan.ts';
import type {
  AssistantConsentState,
  AssistantPlanTier,
  AssistantUsageSnapshot,
  AuthoritativeAssistantEntitlements,
} from './types.ts';

export const AI_RESERVATION_TTL_MS = 90_000;
export const AI_REQUEST_RECORD_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function getUtcDateKeyAndResetAt(now: Date = new Date()): {
  dateKey: string;
  resetAt: string;
} {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const dateKey = `${year}-${month}-${day}`;
  const nextMidnightMs = Date.UTC(year, now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0);
  return {
    dateKey,
    resetAt: new Date(nextMidnightMs).toISOString(),
  };
}

export interface ReserveQuotaInput {
  uid: string;
  requestId: string;
  requestHash: string;
  dateKey: string;
  resetAt: string;
  nowMs: number;
}

export type ReserveQuotaResult =
  | {
      kind: 'reserved';
      entitlements: AuthoritativeAssistantEntitlements;
      usage: AssistantUsageSnapshot;
    }
  | {
      kind: 'consent_required';
      entitlements: AuthoritativeAssistantEntitlements;
    }
  | {
      kind: 'quota_exceeded';
      entitlements: AuthoritativeAssistantEntitlements;
      usage: AssistantUsageSnapshot;
    }
  | {
      kind: 'duplicate_completed';
      entitlements: AuthoritativeAssistantEntitlements;
      usage: AssistantUsageSnapshot;
    }
  | {
      kind: 'in_progress';
    }
  | {
      kind: 'idempotency_conflict';
    };

export interface ConfirmQuotaInput {
  uid: string;
  requestId: string;
  dateKey: string;
  resetAt: string;
  nowMs: number;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ReleaseQuotaInput {
  uid: string;
  requestId: string;
  dateKey: string;
  resetAt: string;
  nowMs: number;
  errorCode: string;
}

export interface FirestoreKillSwitchDoc {
  enabled: boolean;
  message: string | null;
}

export interface ConsentUserIdentity {
  email?: string | null;
  displayName?: string | null;
}

export interface AiQuotaStore {
  getUsageOverview: (
    uid: string,
    dateKey: string,
    resetAt: string,
    nowMs?: number
  ) => Promise<{
    entitlements: AuthoritativeAssistantEntitlements;
    usage: AssistantUsageSnapshot;
  }>;
  setConsent: (
    uid: string,
    accepted: boolean,
    policyVersion: string,
    nowMs: number,
    userIdentity?: ConsentUserIdentity
  ) => Promise<AssistantConsentState>;
  reserveQuota: (input: ReserveQuotaInput) => Promise<ReserveQuotaResult>;
  confirmQuota: (input: ConfirmQuotaInput) => Promise<AssistantUsageSnapshot>;
  releaseQuota: (input: ReleaseQuotaInput) => Promise<AssistantUsageSnapshot>;
  readKillSwitchDoc: () => Promise<FirestoreKillSwitchDoc | null>;
}

interface StoredUsageDoc {
  usedCount?: unknown;
  reservedCount?: unknown;
}

interface StoredRequestDoc {
  status?: unknown;
  requestHash?: unknown;
  expiresAtMs?: unknown;
}

function toSafeNonNegInt(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function buildUsageSnapshot(
  dateKey: string,
  resetAt: string,
  planTier: AssistantPlanTier,
  dailyLimit: number,
  usedToday: number,
  reservedToday: number
): AssistantUsageSnapshot {
  const remainingToday = Math.max(0, dailyLimit - usedToday - reservedToday);
  return {
    dateKey,
    planTier,
    dailyLimit,
    usedToday,
    reservedToday,
    remainingToday,
    resetAt,
  };
}

export function createFirestoreAiStore(
  getDb: () => Firestore = getAdminDb
): AiQuotaStore {
  return {
    async getUsageOverview(uid, dateKey, resetAt, nowMs) {
      const db = getDb();
      const userRef = db.collection('users').doc(uid);
      const usageRef = userRef.collection('aiUsage').doc(dateKey);

      const [userSnap, usageSnap] = await Promise.all([
        userRef.get(),
        usageRef.get(),
      ]);

      const userData = userSnap.exists
        ? (userSnap.data() as Record<string, unknown> | undefined)
        : undefined;
      const entitlements = resolveAuthoritativeAssistantEntitlements(
        uid,
        userData,
        nowMs
      );
      const usageData = usageSnap.exists
        ? (usageSnap.data() as StoredUsageDoc)
        : undefined;

      const usedToday = toSafeNonNegInt(usageData?.usedCount);
      const reservedToday = toSafeNonNegInt(usageData?.reservedCount);

      return {
        entitlements,
        usage: buildUsageSnapshot(
          dateKey,
          resetAt,
          entitlements.planTier,
          entitlements.dailyLimit,
          usedToday,
          reservedToday
        ),
      };
    },

    async setConsent(uid, accepted, policyVersion, nowMs, userIdentity) {
      const db = getDb();
      const userRef = db.collection('users').doc(uid);
      const updatedIso = new Date(nowMs).toISOString();
      const consentPayload = {
        accepted,
        policyVersion,
        updatedAt: updatedIso,
        updatedAtServer: FieldValue.serverTimestamp(),
      };

      await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);

        if (!snap.exists) {
          const safeEmail = (userIdentity?.email || '').trim().slice(0, 320);
          const safeName = (
            (userIdentity?.displayName || '').trim() ||
            (safeEmail.split('@')[0] || '').trim() ||
            'Usuario'
          ).slice(0, 100);

          tx.set(userRef, {
            uid,
            email: safeEmail,
            displayName: safeName,
            plan: 'free',
            subscriptionStatus: 'none',
            hasPurchasedKit: false,
            aiConsent: consentPayload,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          // Existing user: update ONLY aiConsent and updatedAt without overwriting
          // displayName, email, createdAt, plan, entitlements, or billing fields.
          tx.update(userRef, {
            aiConsent: consentPayload,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });

      return {
        accepted,
        policyVersion,
        updatedAt: updatedIso,
      };
    },

    async reserveQuota(input) {
      const db = getDb();
      const userRef = db.collection('users').doc(input.uid);
      const usageRef = userRef.collection('aiUsage').doc(input.dateKey);
      const reqRef = userRef.collection('aiRequests').doc(input.requestId);

      return db.runTransaction(async (tx) => {
        const [userSnap, usageSnap, reqSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(usageRef),
          tx.get(reqRef),
        ]);

        const userData = userSnap.exists
          ? (userSnap.data() as Record<string, unknown> | undefined)
          : undefined;
        const entitlements = resolveAuthoritativeAssistantEntitlements(
          input.uid,
          userData,
          input.nowMs
        );

        if (!entitlements.consent.accepted) {
          return {
            kind: 'consent_required',
            entitlements,
          };
        }

        const usageData = usageSnap.exists
          ? (usageSnap.data() as StoredUsageDoc)
          : undefined;
        const usedToday = toSafeNonNegInt(usageData?.usedCount);
        let reservedToday = toSafeNonNegInt(usageData?.reservedCount);

        if (reqSnap.exists) {
          const existingReq = reqSnap.data() as StoredRequestDoc;
          const existingHash =
            typeof existingReq.requestHash === 'string'
              ? existingReq.requestHash
              : '';
          const existingStatus =
            typeof existingReq.status === 'string' ? existingReq.status : '';
          const existingExpiresAtMs = toSafeNonNegInt(existingReq.expiresAtMs);

          if (existingHash !== input.requestHash) {
            return { kind: 'idempotency_conflict' };
          }

          if (existingStatus === 'completed') {
            return {
              kind: 'duplicate_completed',
              entitlements,
              usage: buildUsageSnapshot(
                input.dateKey,
                input.resetAt,
                entitlements.planTier,
                entitlements.dailyLimit,
                usedToday,
                reservedToday
              ),
            };
          }

          if (existingStatus === 'reserved') {
            if (existingExpiresAtMs > input.nowMs) {
              return { kind: 'in_progress' };
            }
            // Expired lock from a crashed worker: reclaim reservation before retrying
            reservedToday = Math.max(0, reservedToday - 1);
          }
        }

        if (usedToday + reservedToday >= entitlements.dailyLimit) {
          return {
            kind: 'quota_exceeded',
            entitlements,
            usage: buildUsageSnapshot(
              input.dateKey,
              input.resetAt,
              entitlements.planTier,
              entitlements.dailyLimit,
              usedToday,
              reservedToday
            ),
          };
        }

        const nextReserved = reservedToday + 1;

        tx.set(
          usageRef,
          {
            uid: input.uid,
            dateKey: input.dateKey,
            planTier: entitlements.planTier,
            dailyLimit: entitlements.dailyLimit,
            usedCount: usedToday,
            reservedCount: nextReserved,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        tx.set(reqRef, {
          requestId: input.requestId,
          uid: input.uid,
          dateKey: input.dateKey,
          requestHash: input.requestHash,
          status: 'reserved',
          planTier: entitlements.planTier,
          createdAtMs: input.nowMs,
          expiresAtMs: input.nowMs + AI_RESERVATION_TTL_MS,
          expiresAt: Timestamp.fromMillis(
            input.nowMs + AI_REQUEST_RECORD_RETENTION_MS
          ),
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          kind: 'reserved',
          entitlements,
          usage: buildUsageSnapshot(
            input.dateKey,
            input.resetAt,
            entitlements.planTier,
            entitlements.dailyLimit,
            usedToday,
            nextReserved
          ),
        };
      });
    },

    async confirmQuota(input) {
      const db = getDb();
      const userRef = db.collection('users').doc(input.uid);
      const usageRef = userRef.collection('aiUsage').doc(input.dateKey);
      const reqRef = userRef.collection('aiRequests').doc(input.requestId);

      return db.runTransaction(async (tx) => {
        const [userSnap, usageSnap, reqSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(usageRef),
          tx.get(reqRef),
        ]);

        const userData = userSnap.exists
          ? (userSnap.data() as Record<string, unknown> | undefined)
          : undefined;
        const entitlements = resolveAuthoritativeAssistantEntitlements(
          input.uid,
          userData,
          input.nowMs
        );

        const usageData = usageSnap.exists
          ? (usageSnap.data() as StoredUsageDoc)
          : undefined;
        let usedToday = toSafeNonNegInt(usageData?.usedCount);
        let reservedToday = toSafeNonNegInt(usageData?.reservedCount);

        const reqData = reqSnap.exists
          ? (reqSnap.data() as StoredRequestDoc)
          : undefined;

        if (reqData?.status === 'reserved') {
          reservedToday = Math.max(0, reservedToday - 1);
          usedToday += 1;

          tx.set(
            usageRef,
            {
              uid: input.uid,
              dateKey: input.dateKey,
              planTier: entitlements.planTier,
              dailyLimit: entitlements.dailyLimit,
              usedCount: usedToday,
              reservedCount: reservedToday,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          tx.set(
            reqRef,
            {
              status: 'completed',
              completedAtMs: input.nowMs,
              model: input.model,
              ...(typeof input.inputTokens === 'number'
                ? { inputTokens: input.inputTokens }
                : {}),
              ...(typeof input.outputTokens === 'number'
                ? { outputTokens: input.outputTokens }
                : {}),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        return buildUsageSnapshot(
          input.dateKey,
          input.resetAt,
          entitlements.planTier,
          entitlements.dailyLimit,
          usedToday,
          reservedToday
        );
      });
    },

    async releaseQuota(input) {
      const db = getDb();
      const userRef = db.collection('users').doc(input.uid);
      const usageRef = userRef.collection('aiUsage').doc(input.dateKey);
      const reqRef = userRef.collection('aiRequests').doc(input.requestId);

      return db.runTransaction(async (tx) => {
        const [userSnap, usageSnap, reqSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(usageRef),
          tx.get(reqRef),
        ]);

        const userData = userSnap.exists
          ? (userSnap.data() as Record<string, unknown> | undefined)
          : undefined;
        const entitlements = resolveAuthoritativeAssistantEntitlements(
          input.uid,
          userData,
          input.nowMs
        );

        const usageData = usageSnap.exists
          ? (usageSnap.data() as StoredUsageDoc)
          : undefined;
        const usedToday = toSafeNonNegInt(usageData?.usedCount);
        let reservedToday = toSafeNonNegInt(usageData?.reservedCount);

        const reqData = reqSnap.exists
          ? (reqSnap.data() as StoredRequestDoc)
          : undefined;

        if (reqData?.status === 'reserved') {
          reservedToday = Math.max(0, reservedToday - 1);

          tx.set(
            usageRef,
            {
              uid: input.uid,
              dateKey: input.dateKey,
              planTier: entitlements.planTier,
              dailyLimit: entitlements.dailyLimit,
              usedCount: usedToday,
              reservedCount: reservedToday,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          tx.set(
            reqRef,
            {
              status: 'released',
              releasedAtMs: input.nowMs,
              errorCode: input.errorCode,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        return buildUsageSnapshot(
          input.dateKey,
          input.resetAt,
          entitlements.planTier,
          entitlements.dailyLimit,
          usedToday,
          reservedToday
        );
      });
    },

    async readKillSwitchDoc() {
      const db = getDb();
      const snap = await db.collection('systemConfig').doc('aiAssistant').get();
      if (!snap.exists) return null;
      const data = snap.data() as Record<string, unknown> | undefined;
      if (!data || typeof data.enabled !== 'boolean') return null;
      return {
        enabled: data.enabled,
        message:
          typeof data.message === 'string' && data.message.trim()
            ? data.message.trim().slice(0, 240)
            : null,
      };
    },
  };
}
