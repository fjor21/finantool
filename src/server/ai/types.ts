export type AssistantPlanTier =
  | 'FREE'
  | 'HOMEBUYER_KIT'
  | 'PREMIUM'
  | 'BUNDLE';

export const DAILY_QUOTA_BY_TIER: Readonly<Record<AssistantPlanTier, number>> = {
  FREE: 5,
  HOMEBUYER_KIT: 15,
  PREMIUM: 50,
  BUNDLE: 75,
};

export interface AssistantUsageSnapshot {
  dateKey: string;
  planTier: AssistantPlanTier;
  dailyLimit: number;
  usedToday: number;
  reservedToday: number;
  remainingToday: number;
  resetAt: string;
}

export interface AssistantConsentState {
  accepted: boolean;
  policyVersion: string | null;
  updatedAt: string | null;
}

export interface AssistantHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantChatRequestPayload {
  message: string;
  requestId: string;
  conversationId: string | null;
  history: AssistantHistoryTurn[];
  sanitizedContext: Record<string, unknown> | null;
}

export interface AssistantChatSuccessResponse {
  ok: true;
  requestId: string;
  conversationId: string | null;
  duplicate: boolean;
  reply: string;
  truncated: boolean;
  model: string;
  planTier: AssistantPlanTier;
  usage: AssistantUsageSnapshot;
  disclaimer: string;
}

export interface AssistantUsageResponse {
  ok: true;
  uid: string;
  assistantEnabled: boolean;
  planTier: AssistantPlanTier;
  entitlements: {
    hasPremium: boolean;
    hasPurchasedKit: boolean;
  };
  consent: AssistantConsentState;
  usage: AssistantUsageSnapshot;
}

export interface AssistantConsentResponse {
  ok: true;
  uid: string;
  consent: AssistantConsentState;
}

export interface AiKillSwitchState {
  enabled: boolean;
  reason: 'active' | 'env_disabled' | 'firestore_disabled';
  message: string | null;
}

export type AiBillingProviderHint = 'none' | 'stripe' | 'google_play' | 'hybrid';

export interface AuthoritativeAssistantEntitlements {
  uid: string;
  planTier: AssistantPlanTier;
  dailyLimit: number;
  hasPremium: boolean;
  hasPurchasedKit: boolean;
  billingProvider: AiBillingProviderHint;
  consent: AssistantConsentState;
}
