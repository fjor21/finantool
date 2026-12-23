import {
  resolveServerEntitlementsFromUserData,
} from '../firebaseAdmin.ts';
import {
  DAILY_QUOTA_BY_TIER,
  type AiBillingProviderHint,
  type AssistantConsentState,
  type AssistantPlanTier,
  type AuthoritativeAssistantEntitlements,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function resolveBillingProviderHint(data: Record<string, unknown>): AiBillingProviderHint {
  const hasStripe =
    (typeof data.stripeCustomerIdLive === 'string' &&
      data.stripeCustomerIdLive.trim().length > 0) ||
    (typeof data.stripeCustomerIdTest === 'string' &&
      data.stripeCustomerIdTest.trim().length > 0) ||
    (typeof data.stripeCustomerId === 'string' &&
      data.stripeCustomerId.trim().length > 0);
  const hasPlay =
    isRecord(data.googlePlaySubscription) ||
    isRecord(data.playSubscription) ||
    isRecord(data.googlePlayKit) ||
    isRecord(data.playKit);

  if (hasStripe && hasPlay) return 'hybrid';
  if (hasPlay) return 'google_play';
  if (hasStripe) return 'stripe';
  return 'none';
}

export function resolvePlanTierFromFlags(
  hasPremium: boolean,
  hasPurchasedKit: boolean
): AssistantPlanTier {
  if (hasPremium && hasPurchasedKit) return 'BUNDLE';
  if (hasPremium) return 'PREMIUM';
  if (hasPurchasedKit) return 'HOMEBUYER_KIT';
  return 'FREE';
}

export function resolveAuthoritativeConsent(
  data: Record<string, unknown> | undefined
): AssistantConsentState {
  if (!data) {
    return { accepted: false, policyVersion: null, updatedAt: null };
  }

  const aiConsent = isRecord(data.aiConsent) ? data.aiConsent : null;
  if (aiConsent) {
    const accepted = aiConsent.accepted === true;
    const policyVersion =
      typeof aiConsent.policyVersion === 'string' && aiConsent.policyVersion.trim()
        ? aiConsent.policyVersion.trim().slice(0, 40)
        : null;
    const updatedAt = extractIsoTimestamp(aiConsent.updatedAt);
    return { accepted, policyVersion, updatedAt };
  }

  const gdprConsent = isRecord(data.gdprConsent) ? data.gdprConsent : null;
  if (gdprConsent && typeof gdprConsent.aiAssistant === 'boolean') {
    return {
      accepted: gdprConsent.aiAssistant === true,
      policyVersion:
        typeof gdprConsent.version === 'string'
          ? gdprConsent.version.trim().slice(0, 40)
          : null,
      updatedAt: extractIsoTimestamp(gdprConsent.updatedAt),
    };
  }

  if (typeof data.aiGdprConsent === 'boolean') {
    return {
      accepted: data.aiGdprConsent === true,
      policyVersion: null,
      updatedAt: null,
    };
  }

  return { accepted: false, policyVersion: null, updatedAt: null };
}

function extractIsoTimestamp(raw: unknown): string | null {
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  if (
    isRecord(raw) &&
    typeof (raw as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return ((raw as { toDate: () => Date }).toDate()).toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Resolves the authoritative plan tier, daily quota, and GDPR consent exclusively
 * from the server-side Firestore `users/{uid}` document via the single shared resolver.
 * Ignores any client-supplied plan/limit overrides or tampered Firestore numeric limits.
 */
export function resolveAuthoritativeAssistantEntitlements(
  uid: string,
  userData: Record<string, unknown> | undefined,
  nowMs: number = Date.now()
): AuthoritativeAssistantEntitlements {
  const safeData = userData ?? {};
  const serverEntitlements = resolveServerEntitlementsFromUserData(uid, safeData, nowMs);
  const hasPremium = serverEntitlements.plan === 'premium';
  const hasPurchasedKit = serverEntitlements.hasPurchasedKit;
  const planTier = resolvePlanTierFromFlags(hasPremium, hasPurchasedKit);

  return {
    uid,
    planTier,
    dailyLimit: DAILY_QUOTA_BY_TIER[planTier],
    hasPremium,
    hasPurchasedKit,
    billingProvider: resolveBillingProviderHint(safeData),
    consent: resolveAuthoritativeConsent(safeData),
  };
}
