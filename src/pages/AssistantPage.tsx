import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  AppRoute,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
  calculateSavingsSimulation,
  formatEUR,
} from '../utils/finance';
import { type FinanToolPersistedState } from '../hooks/useFinanToolState';
import {
  AssistantApiError,
  fetchAssistantUsage,
  sendAssistantMessage,
  updateAssistantConsent,
  type AssistantUsageDto,
} from '../lib/assistantApi';
import { PageHeader } from '../components/ui/FinanToolUI';

interface AssistantPageProps {
  state: FinanToolPersistedState;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode?: 'login' | 'register', contextMessage?: string) => void;
}

const SUGGESTED_PROMPTS = [
  '¿Qué vivienda me puedo permitir de forma prudente con mis datos actuales?',
  '¿Qué me conviene más: esperar para ahorrar más entrada o comprar ya?',
  '¿Qué riesgos ves si suben los tipos de interés un 2 %?',
  'Explícame qué gastos paga el comprador y cuáles el banco en mi caso.',
];

export const AssistantPage: React.FC<AssistantPageProps> = ({
  state,
  onNavigate,
  onOpenAuth,
}) => {
  const { user, emailVerified } = useAuth();
  const [usage, setUsage] = useState<AssistantUsageDto | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationId] = useState(() => `web_as_${Date.now()}`);
  const [messages, setMessages] = useState<
    Array<{ role: 'user' | 'assistant'; content: string; disclaimer?: string }>
  >([]);

  const mortgage = useMemo(
    () => calculateMortgageAffordability(state.mortgage),
    [state.mortgage]
  );
  const costs = useMemo(
    () => calculatePurchaseCosts(state.purchaseCosts),
    [state.purchaseCosts]
  );
  const savings = useMemo(
    () => calculateSavingsSimulation(state.savings),
    [state.savings]
  );

  // Strictly allowlisted non-PII context keys matching server/ai/assistantRoutes.ts
  const sanitizedContext = useMemo<Record<string, number | string | boolean>>(
    () => ({
      propertyPrice: Math.round(state.mortgage.propertyPrice),
      downPayment: Math.round(mortgage.requiredDownPayment),
      expenseRatePercent: Number(state.mortgage.estimatedExpenseRate.toFixed(2)),
      annualInterestRate: Number(state.mortgage.annualInterestRate.toFixed(2)),
      durationYears: Math.round(state.mortgage.durationYears),
      monthlyNetIncome: Math.round(state.mortgage.monthlyNetIncome),
      currentSavings: Math.round(state.mortgage.availableSavings),
      plannedMonthlySavings: Math.round(state.savings.monthlySavings),
      desiredFinancingPercent: Math.round(state.mortgage.financingPercentage),
      community: state.purchaseCosts.community,
      propertyType: state.purchaseCosts.propertyType,
      loanAmount: Math.round(mortgage.loanAmount),
      monthlyPayment: Math.round(mortgage.monthlyPayment),
      totalInitialCashNeeded: Math.round(mortgage.totalCashNeeded),
      effortRatioPercent: Number((mortgage.actualDtiRatio ?? 0).toFixed(1)),
      itpRatePercent: Number(state.purchaseCosts.itpRatePercent.toFixed(2)),
      ivaRatePercent: Number(state.purchaseCosts.ivaRatePercent.toFixed(2)),
      ajdRatePercent: Number(state.purchaseCosts.ajdRatePercent.toFixed(2)),
      screen: 'asistente',
      locale: 'es-ES',
    }),
    [state, mortgage]
  );

  useEffect(() => {
    if (!user || !emailVerified) {
      setUsage(null);
      return;
    }
    let cancelled = false;
    setUsageLoading(true);
    setError(null);
    void fetchAssistantUsage(user)
      .then((dto) => {
        if (!cancelled) setUsage(dto);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof AssistantApiError
            ? err.message
            : 'No se pudo comprobar tu cuota del asistente financiero.'
        );
      })
      .finally(() => {
        if (!cancelled) setUsageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, emailVerified]);

  const handleToggleConsent = async (accepted: boolean) => {
    if (!user || consentBusy) return;
    setConsentBusy(true);
    setError(null);
    try {
      const res = await updateAssistantConsent(user, accepted);
      setUsage((prev) =>
        prev
          ? {
              ...prev,
              consentAccepted: res.consentAccepted,
              consentVersion: res.consentVersion,
            }
          : prev
      );
    } catch (err) {
      setError(
        err instanceof AssistantApiError
          ? err.message
          : 'No se pudo guardar tu consentimiento.'
      );
    } finally {
      setConsentBusy(false);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!user || !emailVerified || !usage?.consentAccepted || !text || sending) {
      return;
    }
    setError(null);
    setSending(true);
    setInput('');
    const historyTurns = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    setMessages((prev) => [...prev, { role: 'user', content: text }]);

    try {
      const res = await sendAssistantMessage(user, {
        message: text,
        history: historyTurns,
        context: sanitizedContext,
        conversationId,
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply, disclaimer: res.disclaimer },
      ]);
      setUsage((prev) =>
        prev
          ? {
              ...prev,
              planTier: res.planTier,
              usedToday: res.usedToday,
              dailyLimit: res.dailyLimit,
              remainingToday: res.remainingToday,
              resetAt: res.resetAt,
            }
          : prev
      );
    } catch (err) {
      setError(
        err instanceof AssistantApiError
          ? err.message
          : 'No se pudo obtener respuesta del asistente.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-6">
      <PageHeader
        kicker="Asistente financiero contextual · Procesado en servidor"
        title="Asistente IA conectado a tus simulaciones"
        description="A diferencia de un chat genérico, cada consulta parte únicamente de tus cifras numéricas estructuradas (hipoteca, gastos y ahorro) sin enviar datos personales como DNI, IBAN o dirección."
        actions={
          <button
            type="button"
            onClick={() => onNavigate('analisis')}
            className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[40px]"
          >
            Ver preparación y estrés
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Panel lateral de contexto estructurado */}
        <aside className="lg:col-span-4 ft-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EAECF0] pb-3">
            <h2 className="font-display text-sm font-bold text-[#0C192C]">
              Contexto enviado (sin PII)
            </h2>
            <ShieldCheck className="h-4 w-4 text-[#0C7A59]" />
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Vivienda objetivo</dt>
              <dd className="font-mono font-semibold text-[#0C192C] tabular-nums">
                {formatEUR(state.mortgage.propertyPrice)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Ingresos netos</dt>
              <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                {formatEUR(state.mortgage.monthlyNetIncome)}/mes
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Ahorro actual</dt>
              <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                {formatEUR(state.mortgage.availableSavings)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Cuota estimada</dt>
              <dd className="font-mono font-medium text-[#0C7A59] tabular-nums">
                {formatEUR(mortgage.monthlyPayment, 0)}/mes
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Esfuerzo (DTI)</dt>
              <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                {mortgage.actualDtiRatio !== null
                  ? `${mortgage.actualDtiRatio.toFixed(1)}%`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Gastos estimados</dt>
              <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                {formatEUR(costs.totalPurchaseCosts)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#667085]">Ahorro mensual</dt>
              <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                {formatEUR(state.savings.monthlySavings)}/mes
              </dd>
            </div>
            {savings.monthsToTarget !== null && (
              <div className="flex justify-between gap-2">
                <dt className="text-[#667085]">Plazo hasta meta</dt>
                <dd className="font-mono font-medium text-[#0C192C] tabular-nums">
                  {savings.monthsToTarget} meses
                </dd>
              </div>
            )}
          </dl>

          {usage && (
            <div className="border-t border-[#EAECF0] pt-3 space-y-1 text-xs">
              <div className="flex justify-between text-[#475467]">
                <span>Consultas hoy</span>
                <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                  {usage.usedToday} / {usage.dailyLimit}
                </span>
              </div>
              <div className="text-[11px] text-[#667085]">
                Nivel: <span className="font-medium text-[#0C192C]">{usage.planTier}</span>
              </div>
            </div>
          )}

          <p className="text-[11px] text-[#667085] leading-relaxed border-t border-[#EAECF0] pt-3">
            No introduzcas nunca DNI, NIE, número de cuenta ni contraseñas. El asistente ofrece orientación informativa, no asesoramiento financiero regulado.
          </p>
        </aside>

        {/* Área de conversación */}
        <section className="lg:col-span-8 ft-card p-5 sm:p-6 flex flex-col min-h-[460px] space-y-4">
          {!user && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-4">
              <Bot className="h-9 w-9 text-[#0C7A59]" />
              <div className="space-y-1.5 max-w-md">
                <h2 className="font-display text-lg font-bold text-[#0C192C]">
                  Inicia sesión para consultar el asistente IA
                </h2>
                <p className="text-xs sm:text-sm text-[#475467]">
                  Por seguridad y control de cuota diaria, el asistente funciona exclusivamente con cuentas autenticadas y verificadas.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 justify-center">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login', 'Inicia sesión para usar el asistente financiero IA.')}
                  className="ft-btn-primary px-4 py-2 text-xs"
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'Crea una cuenta gratuita para acceder al asistente financiero IA.')}
                  className="ft-btn-secondary px-4 py-2 text-xs"
                >
                  Crear cuenta gratis
                </button>
              </div>
            </div>
          )}

          {user && !emailVerified && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-3">
              <AlertCircle className="h-8 w-8 text-[#B54708]" />
              <h2 className="font-display text-base font-bold text-[#0C192C]">
                Verifica tu correo electrónico
              </h2>
              <p className="text-xs sm:text-sm text-[#475467] max-w-md">
                Hemos enviado un enlace de verificación a {user.email}. Confírmalo para activar las consultas seguras con el asistente.
              </p>
            </div>
          )}

          {user && emailVerified && usageLoading && (
            <div className="flex-1 flex items-center justify-center py-10 text-xs text-[#667085] gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#0C7A59]" />
              Comprobando estado y cuota...
            </div>
          )}

          {user && emailVerified && !usageLoading && usage && !usage.aiEnabled && (
            <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-5 text-xs text-[#7A2E0E] space-y-1">
              <div className="font-semibold text-[#0C192C]">
                Asistente temporalmente en pausa
              </div>
              <p>
                El servicio de IA no está habilitado en este momento. Todas las calculadoras, el índice de preparación y el test de estrés siguen funcionando con normalidad.
              </p>
            </div>
          )}

          {user && emailVerified && !usageLoading && usage && usage.aiEnabled && !usage.consentAccepted && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 space-y-4">
              <ShieldCheck className="h-9 w-9 text-[#0C7A59]" />
              <div className="space-y-1.5 max-w-lg">
                <h2 className="font-display text-lg font-bold text-[#0C192C]">
                  Consentimiento de privacidad (RGPD)
                </h2>
                <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
                  Al activar el asistente autorizas el envío temporal de tus preguntas y los parámetros numéricos de tus calculadoras al servidor seguro para generar respuestas contextuales. No se envían datos personales identificativos.
                </p>
              </div>
              <button
                type="button"
                disabled={consentBusy}
                onClick={() => void handleToggleConsent(true)}
                className="ft-btn-accent px-5 py-2.5 text-xs disabled:opacity-50"
              >
                {consentBusy ? 'Guardando...' : 'Aceptar y activar asistente IA'}
              </button>
            </div>
          )}

          {user && emailVerified && usage?.aiEnabled && usage.consentAccepted && (
            <>
              <div className="flex-1 space-y-4 overflow-y-auto max-h-[420px] pr-1">
                {messages.length === 0 ? (
                  <div className="space-y-4 py-4">
                    <p className="text-xs sm:text-sm text-[#475467]">
                      Elige una consulta rápida basada en tus cifras actuales o escribe tu pregunta:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SUGGESTED_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={sending || usage.remainingToday <= 0}
                          onClick={() => void handleSend(prompt)}
                          className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] p-3 text-left text-xs text-[#0C192C] hover:border-[#0C7A59] hover:bg-[#ECF7F3]/50 transition-colors disabled:opacity-50"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl p-4 text-xs sm:text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#0C192C] text-white ml-6 sm:ml-12'
                          : 'bg-[#F7F8FA] text-[#0C192C] mr-4 sm:mr-10 border border-[#E4E7EC]'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                      {msg.disclaimer && (
                        <p className="mt-2 pt-2 border-t border-[#E4E7EC] text-[11px] text-[#667085]">
                          {msg.disclaimer}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#F5C2C0] bg-[#FEF3F2] px-3.5 py-2.5 text-xs text-[#B42318]"
                >
                  {error}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex gap-2 border-t border-[#EAECF0] pt-4"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending || usage.remainingToday <= 0}
                  maxLength={1000}
                  placeholder={
                    usage.remainingToday <= 0
                      ? 'Has alcanzado el límite diario de consultas'
                      : 'Pregunta sobre tu hipoteca, ahorro o riesgos...'
                  }
                  className="flex-1 rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2.5 text-xs sm:text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none disabled:bg-[#F2F4F7]"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim() || usage.remainingToday <= 0}
                  className="ft-btn-accent px-4 py-2.5 text-xs disabled:opacity-50 shrink-0"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
