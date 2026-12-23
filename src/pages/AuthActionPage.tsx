import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BrandMark } from '../components/ui/FinanToolUI';
import {
  applyEmailVerificationCode,
  auth,
  resendVerificationEmail,
  translateFirebaseAuthError,
} from '../lib/firebase';
import {
  AUTH_ACTION_PATH,
  getResendCooldownRemainingSeconds,
  peekPendingCheckoutIntent,
  processEmailVerificationAction,
  type AuthActionProcessResult,
} from '../lib/emailVerification';

interface AuthActionPageProps {
  onReturnToApp?: (redirectUrl: string) => void;
}

export const AuthActionPage: React.FC<AuthActionPageProps> = ({
  onReturnToApp,
}) => {
  const { user, emailVerified, refreshAuthUser } = useAuth();
  const [processing, setProcessing] = useState(true);
  const [result, setResult] = useState<AuthActionProcessResult | null>(null);
  const [redirectSeconds, setRedirectSeconds] = useState<number>(3);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  // Prevent React StrictMode double invocation from consuming the single-use oobCode twice
  const processedOnceRef = useRef(false);

  const navigateAway = (targetUrl: string) => {
    if (onReturnToApp) {
      onReturnToApp(targetUrl);
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.assign(targetUrl);
    }
  };

  useEffect(() => {
    if (processedOnceRef.current) {
      return;
    }
    processedOnceRef.current = true;

    const capturedSearch =
      typeof window !== 'undefined' ? window.location.search : '';
    const currentOrigin =
      typeof window !== 'undefined' ? window.location.origin : null;

    // Immediately strip oobCode and query params from browser URL bar & history
    if (typeof window !== 'undefined' && window.location.search) {
      try {
        window.history.replaceState(null, '', AUTH_ACTION_PATH);
      } catch {
        // Ignore history API errors in restricted environments
      }
    }

    const pendingCheckout = peekPendingCheckoutIntent();

    void (async () => {
      try {
        const outcome = await processEmailVerificationAction(capturedSearch, {
          applyActionCodeFn: applyEmailVerificationCode,
          getCurrentUser: () => auth.currentUser,
          currentOrigin,
          pendingCheckout,
        });

        if (outcome.status === 'verified' && auth.currentUser) {
          try {
            await refreshAuthUser();
          } catch {
            // Session refresh already attempted inside processEmailVerificationAction
          }
        }

        setResult(outcome);
      } finally {
        setProcessing(false);
      }
    })();
  }, [refreshAuthUser]);

  // Auto-redirect back to FinanTool once verification succeeds
  useEffect(() => {
    if (processing || result?.status !== 'verified') return;

    setRedirectSeconds(3);
    const interval = window.setInterval(() => {
      setRedirectSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const timeout = window.setTimeout(() => {
      navigateAway(result.redirectUrl);
    }, 2600);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [processing, result]);

  // Track resend cooldown if user is signed in and wants to request a new link
  useEffect(() => {
    const key = user?.uid || user?.email;
    if (!key) {
      setCooldownSeconds(0);
      return;
    }
    const updateCooldown = () => {
      setCooldownSeconds(getResendCooldownRemainingSeconds(key));
    };
    updateCooldown();
    const interval = window.setInterval(updateCooldown, 1000);
    return () => window.clearInterval(interval);
  }, [user?.uid, user?.email, resendMessage]);

  const handleResend = async () => {
    if (resending || cooldownSeconds > 0) return;
    setResendMessage(null);
    setResendError(null);
    setResending(true);
    try {
      const sent = await resendVerificationEmail();
      setCooldownSeconds(sent.cooldownSeconds);
      setResendMessage(
        'Hemos enviado un nuevo enlace de verificación a tu correo electrónico. Revisa tu bandeja de entrada o spam.'
      );
    } catch (err) {
      setResendError(translateFirebaseAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const pendingCheckout = peekPendingCheckoutIntent();

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0C192C] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md ft-card overflow-hidden">
        <div className="border-b border-[#E4E7EC] px-6 py-5 flex items-center justify-between gap-3">
          <BrandMark size="md" showWordmark subtitle="Seguridad de cuenta" />
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECF7F3] text-[#0C7A59] shrink-0">
            <ShieldCheck className="h-4 w-4" />
          </div>
        </div>

        <div className="p-6 space-y-5">
          {processing ? (
            <div className="py-6 flex flex-col items-center text-center space-y-3">
              <Loader2 className="h-7 w-7 animate-spin text-[#0C7A59]" />
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-[#0C192C]">
                  Verificando tu correo electrónico...
                </h2>
                <p className="text-xs text-[#475467] leading-relaxed">
                  Estamos validando tu enlace seguro y actualizando el estado de tu sesión.
                </p>
              </div>
            </div>
          ) : result?.status === 'verified' ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#BCE3D6] bg-[#ECF7F3] p-4 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-[#0C7A59] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#0C192C]">
                    {result.title}
                  </h2>
                  <p className="text-xs text-[#085A41] leading-relaxed">
                    {result.message}
                  </p>
                </div>
              </div>

              {pendingCheckout && (
                <div className="ft-card-subtle p-3.5 text-xs text-[#475467] leading-relaxed">
                  Tienes un proceso pendiente para{' '}
                  <strong className="text-[#0C192C]">
                    {pendingCheckout.product === 'premium'
                      ? 'FinanTool Premium (7,99 €/mes)'
                      : 'Homebuyer Kit (29 € pago único)'}
                  </strong>
                  . Te llevamos directamente para continuar sin volver a iniciar sesión.
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => navigateAway(result.redirectUrl)}
                  className="ft-btn-accent w-full px-4 py-2.5 text-sm min-h-[44px]"
                >
                  {pendingCheckout
                    ? 'Continuar con mi contratación'
                    : 'Entrar en FinanTool ahora'}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <p className="text-center text-[11px] text-[#667085] font-mono tabular-nums">
                  Redirección automática en {redirectSeconds} s...
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                role="alert"
                className={`rounded-lg border p-4 flex items-start gap-3 ${
                  result?.status === 'expired'
                    ? 'border-[#F5D6A7] bg-[#FFFAEB]'
                    : 'border-[#F5C2C0] bg-[#FEF3F2]'
                }`}
              >
                {result?.status === 'expired' ? (
                  <Clock className="h-5 w-5 text-[#B54708] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-5 w-5 text-[#B42318] shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#0C192C]">
                    {result?.title || 'Enlace de verificación no válido'}
                  </h2>
                  <p className="text-xs text-[#475467] leading-relaxed">
                    {result?.message ||
                      'No se pudo completar la verificación del correo electrónico.'}
                  </p>
                </div>
              </div>

              {resendMessage && (
                <div
                  role="status"
                  className="rounded-lg border border-[#BCE3D6] bg-[#ECF7F3] p-3.5 flex items-start gap-2.5 text-xs text-[#085A41]"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                  <span>{resendMessage}</span>
                </div>
              )}

              {resendError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#F5C2C0] bg-[#FEF3F2] p-3.5 flex items-start gap-2.5 text-xs text-[#912018]"
                >
                  <AlertCircle className="h-4 w-4 text-[#B42318] shrink-0 mt-0.5" />
                  <span>{resendError}</span>
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                {user && !emailVerified && (
                  <button
                    type="button"
                    disabled={resending || cooldownSeconds > 0}
                    onClick={handleResend}
                    className="ft-btn-accent w-full px-4 py-2.5 text-xs min-h-[42px]"
                  >
                    {resending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Enviando nuevo enlace...
                      </>
                    ) : cooldownSeconds > 0 ? (
                      <>
                        <Clock className="h-4 w-4" />
                        Reenviar enlace en {cooldownSeconds} s
                      </>
                    ) : (
                      <>
                        <Mail className="h-4 w-4" />
                        Solicitar un nuevo correo de verificación
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigateAway('/')}
                  className="ft-btn-primary w-full px-4 py-2.5 text-xs min-h-[42px]"
                >
                  Volver a FinanTool
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
