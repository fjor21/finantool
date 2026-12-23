import type { User } from 'firebase/auth';

export type AssistantPlanTierDto = 'FREE' | 'HOMEBUYER_KIT' | 'PREMIUM' | 'BUNDLE';

export interface AssistantUsageDto {
  planTier: AssistantPlanTierDto;
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  resetAt: string;
  consentAccepted: boolean;
  consentVersion: string;
  aiEnabled: boolean;
}

export interface AssistantChatResponseDto {
  reply: string;
  conversationId: string;
  requestId: string;
  planTier: AssistantPlanTierDto;
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
  resetAt: string;
  disclaimer: string;
  truncated?: boolean;
}

export interface AssistantTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export class AssistantApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 500) {
    super(message);
    this.name = 'AssistantApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

async function parseAssistantError(res: Response): Promise<AssistantApiError> {
  let code = `HTTP_${res.status}`;
  let message = 'No se pudo completar la consulta con el asistente financiero.';
  try {
    const data = (await res.json()) as Record<string, unknown>;
    if (typeof data.code === 'string' && data.code.trim()) code = data.code.trim();
    if (typeof data.error === 'string' && data.error.trim()) message = data.error.trim();
  } catch {
    // Non-JSON response
  }
  return new AssistantApiError(code, message, res.status);
}

export async function fetchAssistantUsage(user: User): Promise<AssistantUsageDto> {
  const token = await user.getIdToken(false);
  const res = await fetch('/api/v1/assistant/usage', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) throw await parseAssistantError(res);
  return (await res.json()) as AssistantUsageDto;
}

export async function updateAssistantConsent(
  user: User,
  accepted: boolean
): Promise<{ consentAccepted: boolean; consentVersion: string }> {
  const token = await user.getIdToken(false);
  const res = await fetch('/api/v1/assistant/consent', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ accepted }),
  });
  if (!res.ok) throw await parseAssistantError(res);
  return (await res.json()) as { consentAccepted: boolean; consentVersion: string };
}

export async function sendAssistantMessage(
  user: User,
  params: {
    message: string;
    history: AssistantTurnInput[];
    context: Record<string, number | string | boolean>;
    conversationId: string;
  }
): Promise<AssistantChatResponseDto> {
  const token = await user.getIdToken(false);
  const requestId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const res = await fetch('/api/v1/assistant/chat', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: params.message,
      history: params.history.slice(-6),
      context: params.context,
      conversationId: params.conversationId,
      requestId,
    }),
  });
  if (!res.ok) throw await parseAssistantError(res);
  return (await res.json()) as AssistantChatResponseDto;
}
