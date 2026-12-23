import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cloud,
  CreditCard,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  isFirebaseConfigured,
  loginWithEmail,
  loginWithGoogle,
  logoutAccount,
  registerWithEmail,
  resendVerificationEmail,
  sendPasswordReset,
  translateFirebaseAuthError,
} from '../lib/firebase';
import { ensureUserProfileDocument } from '../lib/firestoreSync';
import { useAuth } from '../contexts/AuthContext';
import {
  BillingApiError,
  openStripePortal,
  startStripeCheckout,
  type StripeProductChoice,
} from '../lib/billingApi';
import {
  clearPendingCheckoutIntent,
  getResendCooldownRemainingSeconds,
  peekPendingCheckoutIntent,
  type VerificationUiStatus,
} from '../lib/emailVerification';
import { BrandMark } from './ui/FinanToolUI';

type AuthMode = 'login' | 'register' | 'reset';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
  contextMessage?: string | null;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  initialMode = 'login',
  contextMessage = null,
}) => {
  const {
    user,
    emailVerified,
    cloudProfile,
    entitlements,
    entitlementsStatus,
    billingAccount,
    refreshAuthUser,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [checkoutResuming, setCheckoutResuming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [verificationUiStatus, setVerificationUiStatus] =
    useState<VerificationUiStatus>('idle');
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0);
  const [pendingProduct, setPendingProduct] =
    useState<StripeProductChoice | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setErrorMsg(null);
      setSuccessMsg(null);
      const pending = peekPendingCheckoutIntent();
      setPendingProduct(pending?.product ?? null);
      if (user) {
        setVerificationUiStatus(emailVerified ? 'verified' : 'pending');
      } else {
        setVerificationUiStatus('idle');
      }
    }
  }, [open, initialMode, user?.uid, emailVerified]);

  useEffect(() => {
    if (!open || !user) return;
    if (emailVerified) {
      setVerificationUiStatus('verified');
      return;
    }
    const key = user.uid || user.email;
    const syncCooldown = () => {
      setResendCooldownSeconds(getResendCooldownRemainingSeconds(key));
    };
    syncCooldown();
    const interval = window.setInterval(syncCooldown, 1000);
    return () => window.clearInterval(interval);
  }, [open, user, emailVerified, verificationUiStatus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const resumePendingCheckout = async (
    targetUser = user,
    product = pendingProduct
  ) => {
    if (!targetUser || !product || checkoutResuming) return;
    const alreadyOwned =
      (product === 'premium' && entitlements.activePlan === 'premium') ||
      (product === 'kit' && entitlements.hasPurchasedKit);
    if (alreadyOwned) {
      clearPendingCheckoutIntent();
      setPendingProduct(null);
      onClose();
      return;
    }

    setErrorMsg(null);
    setCheckoutResuming(true);
    try {
      clearPendingCheckoutIntent();
      setPendingProduct(null);
      await startStripeCheckout(targetUser, product);
    } catch (err) {
      setErrorMsg(
        err instanceof BillingApiError
          ? err.message
          : 'No se pudo continuar hacia Stripe Checkout. Inténtalo desde Planes y Precios.'
      );
      setCheckoutResuming(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('Introduce tu correo electrónico y contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      const signedUser = await loginWithEmail(email, password);
      await ensureUserProfileDocument(signedUser);
      const reloaded = (await refreshAuthUser()) ?? signedUser;
      setPassword('');
      if (reloaded.emailVerified) {
        setVerificationUiStatus('verified');
        const pending = peekPendingCheckoutIntent();
        if (pending) {
          await resumePendingCheckout(reloaded, pending.product);
          return;
        }
        onClose();
      } else {
        setVerificationUiStatus('pending');
        setSuccessMsg(
          'Sesión iniciada. Tu correo está pendiente de verificación para activar pagos y sincronización en la nube.'
        );
      }
    } catch (err) {
      setVerificationUiStatus('error');
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!displayName.trim()) {
      setErrorMsg('Introduce tu nombre para identificar tu cuenta.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Introduce un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const createdUser = await registerWithEmail(email, password, displayName);
      await ensureUserProfileDocument(createdUser, displayName);
      setPassword('');
      setVerificationUiStatus('email_sent');
      setResendCooldownSeconds(
        getResendCooldownRemainingSeconds(createdUser.uid || createdUser.email)
      );
      setSuccessMsg(
        `Correo de verificación enviado a ${createdUser.email}. Ábrelo para confirmar tu cuenta y continuar sin cerrar sesión.`
      );
    } catch (err) {
      setVerificationUiStatus('error');
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim()) {
      setErrorMsg('Introduce el correo electrónico asociado a tu cuenta.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setSuccessMsg(
        'Si existe una cuenta con ese correo, recibirás un mensaje con instrucciones para restablecer tu contraseña.'
      );
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const googleUser = await loginWithGoogle();
      await ensureUserProfileDocument(googleUser);
      const reloaded = (await refreshAuthUser()) ?? googleUser;
      if (reloaded.emailVerified) {
        const pending = peekPendingCheckoutIntent();
        if (pending) {
          await resumePendingCheckout(reloaded, pending.product);
          return;
        }
      }
      onClose();
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (submitting || resendCooldownSeconds > 0) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await resendVerificationEmail();
      setResendCooldownSeconds(res.cooldownSeconds);
      setVerificationUiStatus('email_sent');
      setSuccessMsg(
        'Correo de verificación enviado de nuevo. Revisa tu bandeja de entrada o la carpeta de correo no deseado.'
      );
    } catch (err) {
      setVerificationUiStatus('error');
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const reloaded = await refreshAuthUser();
      if (reloaded?.emailVerified) {
        setVerificationUiStatus('verified');
        const pending = peekPendingCheckoutIntent();
        if (pending) {
          setSuccessMsg(
            'Correo verificado correctamente. Redirigiendo automáticamente para continuar con tu compra...'
          );
          await resumePendingCheckout(reloaded, pending.product);
          return;
        }
        setSuccessMsg(
          'Correo verificado correctamente. Tu sesión y tus permisos ya están actualizados.'
        );
      } else {
        setVerificationUiStatus('pending');
        setErrorMsg(
          'Tu correo todavía figura como pendiente de verificación. Abre el enlace recibido y vuelve a comprobar sin cerrar sesión.'
        );
      }
    } catch (err) {
      setVerificationUiStatus('error');
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      clearPendingCheckoutIntent();
      await logoutAccount();
      onClose();
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenBillingPortal = async () => {
    const canTryPortal =
      billingAccount.hasBillingCustomer || entitlements.activePlan === 'premium';
    if (!user || !canTryPortal || portalLoading) {
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setPortalLoading(true);
    try {
      let portalUser = user;
      if (!emailVerified) {
        const reloaded = await refreshAuthUser();
        if (reloaded) {
          portalUser = reloaded;
        }
      }
      if (!portalUser.emailVerified) {
        setVerificationUiStatus('pending');
        setErrorMsg(
          'Verifica primero tu correo electrónico antes de abrir el portal de facturación.'
        );
        setPortalLoading(false);
        return;
      }
      await openStripePortal(portalUser, billingAccount.hasBillingCustomer, {
        allowServerRecovery: true,
      });
    } catch (err) {
      if (
        err instanceof BillingApiError &&
        err.code === 'STRIPE_CUSTOMER_NOT_FOUND'
      ) {
        setSuccessMsg(
          'Aún no consta una suscripción ni historial de facturación activo en Stripe para esta cuenta. Puedes activar FinanTool Premium desde la sección Planes y Precios.'
        );
        setPortalLoading(false);
        return;
      }
      setErrorMsg(
        err instanceof BillingApiError
          ? err.message
          : 'No se pudo abrir el portal de gestión de suscripción.'
      );
      setPortalLoading(false);
    }
  };

  const verificationBadgeMeta = emailVerified
    ? {
        label: 'Verificado',
        className: 'border border-[#BCE3D6] bg-[#ECF7F3] text-[#0C7A59]',
      }
    : verificationUiStatus === 'email_sent'
      ? {
          label: 'Correo enviado',
          className: 'border border-sky-200 bg-sky-50 text-sky-900',
        }
      : verificationUiStatus === 'error'
        ? {
            label: 'Error de verificación',
            className: 'border border-[#F4C7C3] bg-[#FEF3F2] text-[#B42318]',
          }
        : {
            label: 'Pendiente de verificación',
            className: 'border border-[#F5D6A7] bg-[#FFFAEB] text-[#B54708]',
          };

  const pendingProductLabel =
    pendingProduct === 'premium'
      ? 'FinanTool Premium (7,99 €/mes)'
      : pendingProduct === 'kit'
        ? 'Homebuyer Kit (29 € pago único)'
        : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C192C]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-xl border border-[#E4E7EC] bg-white shadow-[var(--ft-shadow-modal)]">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EC] px-5 py-4 sm:px-6 sm:py-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <BrandMark size="sm" />
              <p className="ft-kicker">Cuenta FinanTool</p>
            </div>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-bold text-[#0C192C]"
            >
              {user
                ? 'Tu cuenta y sincronización'
                : mode === 'login'
                  ? 'Iniciar sesión'
                  : mode === 'register'
                    ? 'Crear cuenta gratuita'
                    : 'Recuperar contraseña'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de cuenta"
            className="rounded-lg p-1.5 text-[#98A2B3] hover:bg-[#F2F4F7] hover:text-[#0C192C] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {contextMessage && (
            <div className="rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] p-3.5 text-xs text-[#475467] leading-relaxed">
              {contextMessage}
            </div>
          )}

          {!isFirebaseConfigured && (
            <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-3.5 text-xs text-[#7A2E0E]">
              La configuración de Firebase no está disponible en este entorno. Las calculadoras siguen funcionando localmente.
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#F4C7C3] bg-[#FEF3F2] p-3.5 flex items-start gap-2.5 text-xs text-[#7A271A]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#B42318]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-xl border border-[#BCE3D6] bg-[#ECF7F3] p-3.5 flex items-start gap-2.5 text-xs text-[#0B3B2C]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#0C7A59]" />
              <span>{successMsg}</span>
            </div>
          )}

          {user ? (
            <div className="space-y-5">
              {/* Perfil actual */}
              <div className="rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0C192C] truncate">
                      {cloudProfile?.displayName ||
                        user.displayName ||
                        'Usuario FinanTool'}
                    </div>
                    <div className="text-xs text-[#667085] truncate">
                      {user.email}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold shrink-0 ${verificationBadgeMeta.className}`}
                  >
                    {emailVerified ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    {verificationBadgeMeta.label}
                  </span>
                </div>

                {!emailVerified ? (
                  <div className="border-t border-[#E4E7EC] pt-3 space-y-2.5">
                    <p className="text-xs text-[#475467] leading-relaxed">
                      {verificationUiStatus === 'email_sent'
                        ? `Hemos enviado un enlace de verificación a ${user.email}. Al pulsarlo volverás automáticamente a FinanTool; también puedes comprobarlo aquí sin cerrar sesión.`
                        : 'Para activar los pagos en Stripe y la sincronización en la nube, confirma tu correo electrónico mediante el enlace enviado a tu bandeja de entrada. No necesitas cerrar sesión.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting || checkoutResuming}
                        onClick={handleCheckVerification}
                        className="ft-btn-accent px-3 py-1.5 text-xs disabled:opacity-50"
                      >
                        {submitting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Ya verifiqué mi correo
                      </button>
                      <button
                        type="button"
                        disabled={
                          submitting ||
                          checkoutResuming ||
                          resendCooldownSeconds > 0
                        }
                        onClick={handleResendVerification}
                        className="ft-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        {resendCooldownSeconds > 0
                          ? `Reenviar (${resendCooldownSeconds}s)`
                          : 'Reenviar enlace'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-[#E4E7EC] pt-3 space-y-3">
                    <div className="flex items-start gap-2 text-xs text-[#475467]">
                      <Cloud className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                      <span>
                        Tu correo está verificado. Ya puedes contratar planes con Stripe, abrir el portal de facturación y sincronizar tus datos en la nube.
                      </span>
                    </div>
                    {pendingProductLabel && (
                      <button
                        type="button"
                        disabled={checkoutResuming}
                        onClick={() => void resumePendingCheckout()}
                        className="ft-btn-accent w-full px-3.5 py-2 text-xs disabled:opacity-60"
                      >
                        {checkoutResuming ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Abriendo Stripe Checkout...
                          </>
                        ) : (
                          <>
                            Continuar con {pendingProductLabel}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Estado de acceso comercial */}
              <div className="rounded-xl border border-[#E4E7EC] bg-white p-4 text-xs text-[#475467] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0C192C]">
                    Estado comercial verificado
                  </span>
                  {entitlementsStatus === 'loading' && (
                    <span className="text-[11px] text-[#98A2B3]">Comprobando...</span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span>Suscripción Premium (7,99 €/mes)</span>
                    <span
                      className={`font-semibold ${
                        entitlements.activePlan === 'premium'
                          ? 'text-[#0C7A59]'
                          : 'text-[#667085]'
                      }`}
                    >
                      {entitlements.activePlan === 'premium' ? 'Activa' : 'Plan Gratis'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Kit de compra de vivienda (29 € único)</span>
                    <span
                      className={`font-semibold ${
                        entitlements.hasPurchasedKit
                          ? 'text-[#0C7A59]'
                          : 'text-[#667085]'
                      }`}
                    >
                      {entitlements.hasPurchasedKit ? 'Adquirido' : 'No adquirido'}
                    </span>
                  </div>
                </div>

                {billingAccount.cancelAtPeriodEnd && entitlements.activePlan === 'premium' && (
                  <p className="text-[11px] text-[#B54708]">
                    Tu suscripción tiene cancelación programada al finalizar el periodo actual.
                  </p>
                )}

                {emailVerified &&
                  (billingAccount.hasBillingCustomer ||
                    entitlements.activePlan === 'premium') && (
                  <button
                    type="button"
                    disabled={portalLoading || submitting}
                    onClick={handleOpenBillingPortal}
                    className="ft-btn-secondary w-full px-3.5 py-2 text-xs disabled:opacity-50"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-[#0C7A59]" />
                    {portalLoading
                      ? 'Abriendo portal de Stripe...'
                      : 'Gestionar suscripción y facturación'}
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={submitting || checkoutResuming}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#E4E7EC] bg-white px-4 py-2 text-xs font-semibold text-[#B42318] hover:bg-[#FEF3F2] transition-colors disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  Cerrar sesión
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="ft-btn-primary px-4 py-2 text-xs"
                >
                  Continuar
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Selector de pestaña Iniciar sesión / Crear cuenta */}
              {mode !== 'reset' && (
                <div className="grid grid-cols-2 rounded-lg bg-[#F2F4F7] p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`rounded-md py-2 transition-colors ${
                      mode === 'login'
                        ? 'bg-white text-[#0C192C] ring-1 ring-[#E4E7EC]'
                        : 'text-[#667085] hover:text-[#0C192C]'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`rounded-md py-2 transition-colors ${
                      mode === 'register'
                        ? 'bg-white text-[#0C192C] ring-1 ring-[#E4E7EC]'
                        : 'text-[#667085] hover:text-[#0C192C]'
                    }`}
                  >
                    Crear cuenta
                  </button>
                </div>
              )}

              {mode === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-login-email"
                      className="block text-xs font-medium text-[#0C192C]"
                    >
                      Correo electrónico
                    </label>
                    <input
                      id="auth-login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.es"
                      className="w-full rounded-lg border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/15 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-login-password"
                        className="block text-xs font-medium text-[#0C192C]"
                      >
                        Contraseña
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-medium text-[#0C7A59] hover:underline"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    </div>
                    <input
                      id="auth-login-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/15 transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !isFirebaseConfigured}
                    className="ft-btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-50"
                  >
                    {submitting ? 'Accediendo...' : 'Entrar en mi cuenta'}
                  </button>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-register-name"
                      className="block text-xs font-medium text-[#0C192C]"
                    >
                      Nombre
                    </label>
                    <input
                      id="auth-register-name"
                      type="text"
                      autoComplete="name"
                      maxLength={100}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ej. Laura García"
                      className="w-full rounded-lg border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/15 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-register-email"
                      className="block text-xs font-medium text-[#0C192C]"
                    >
                      Correo electrónico
                    </label>
                    <input
                      id="auth-register-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.es"
                      className="w-full rounded-lg border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/15 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-register-password"
                      className="block text-xs font-medium text-[#0C192C]"
                    >
                      Contraseña (mínimo 6 caracteres)
                    </label>
                    <input
                      id="auth-register-password"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/15 transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !isFirebaseConfigured}
                    className="ft-btn-accent w-full px-4 py-2.5 text-sm disabled:opacity-50"
                  >
                    <UserCheck className="h-4 w-4" />
                    {submitting ? 'Creando cuenta...' : 'Crear cuenta y guardar en la nube'}
                  </button>
                  <p className="text-[11px] text-[#667085] leading-relaxed">
                    Te enviaremos un correo de verificación. Todas las calculadoras gratuitas siguen disponibles sin necesidad de registro.
                  </p>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <p className="text-xs text-[#475467] leading-relaxed">
                    Introduce tu correo electrónico y te enviaremos un enlace seguro para elegir una nueva contraseña.
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-reset-email"
                      className="block text-xs font-medium text-[#0C192C]"
                    >
                      Correo electrónico
                    </label>
                    <input
                      id="auth-reset-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.es"
                      className="w-full rounded-lg border border-[#D0D5DD] px-3.5 py-2.5 text-sm text-[#0C192C] focus:border-[#0C192C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/15 transition-colors"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="ft-btn-secondary px-4 py-2.5 text-xs"
                    >
                      Volver
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !isFirebaseConfigured}
                      className="ft-btn-primary flex-1 px-4 py-2.5 text-xs disabled:opacity-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {submitting ? 'Enviando...' : 'Enviar enlace de recuperación'}
                    </button>
                  </div>
                </form>
              )}

              {mode !== 'reset' && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-[#E4E7EC]" />
                    <span className="mx-3 text-[11px] font-medium text-[#98A2B3]">
                      o bien
                    </span>
                    <div className="flex-grow border-t border-[#E4E7EC]" />
                  </div>

                  <button
                    type="button"
                    disabled={submitting || !isFirebaseConfigured}
                    onClick={handleGoogleSignIn}
                    className="ft-btn-secondary w-full px-4 py-2.5 text-xs disabled:opacity-50"
                  >
                    <svg
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.05v3.14C3.06 21.14 7.21 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.03 14.02c-.25-.72-.39-1.49-.39-2.29s.14-1.57.39-2.29V6.3H1.05C.38 7.64 0 9.15 0 10.73s.38 3.09 1.05 4.43l3.98-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.06 2.86 1.05 7.01l3.98 3.14c.98-2.94 3.73-5.4 6.97-5.4Z"
                      />
                    </svg>
                    Continuar con Google
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
