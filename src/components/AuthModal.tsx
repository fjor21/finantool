import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CreditCard,
  KeyRound,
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
import { BillingApiError, openStripePortal } from '../lib/billingApi';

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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [open, initialMode]);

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
      setPassword('');
      if (signedUser.emailVerified) {
        onClose();
      } else {
        setSuccessMsg(
          'Sesión iniciada. Verifica tu correo electrónico para activar la sincronización en la nube.'
        );
      }
    } catch (err) {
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
      setSuccessMsg(
        'Cuenta creada. Hemos enviado un enlace de verificación a tu correo para activar la sincronización en la nube.'
      );
    } catch (err) {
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
      onClose();
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setSuccessMsg(
        'Correo de verificación reenviado. Revisa tu bandeja de entrada o correo no deseado.'
      );
    } catch (err) {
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
        setSuccessMsg(
          'Correo verificado correctamente. Tus escenarios y checklists ya se sincronizan con la nube.'
        );
      } else {
        setErrorMsg(
          'Tu correo todavía figura como pendiente de verificación. Abre el enlace recibido y vuelve a comprobar.'
        );
      }
    } catch (err) {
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
    if (!user || !emailVerified || !canTryPortal || portalLoading) {
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setPortalLoading(true);
    try {
      await openStripePortal(user, billingAccount.hasBillingCustomer, {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 sm:py-5">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#0E7C5B]">
              Cuenta FinanTool
            </p>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-bold text-[#0B1B32]"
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
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0B1B32] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {contextMessage && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 leading-relaxed">
              {contextMessage}
            </div>
          )}

          {!isFirebaseConfigured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              La configuración de Firebase no está disponible en este entorno. Las calculadoras siguen funcionando localmente.
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-2.5 text-xs text-red-900"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-start gap-2.5 text-xs text-emerald-950"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#0E7C5B]" />
              <span>{successMsg}</span>
            </div>
          )}

          {user ? (
            <div className="space-y-5">
              {/* Perfil actual */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0B1B32] truncate">
                      {cloudProfile?.displayName ||
                        user.displayName ||
                        'Usuario FinanTool'}
                    </div>
                    <div className="text-xs text-slate-600 truncate">
                      {user.email}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold shrink-0 ${
                      emailVerified
                        ? 'bg-emerald-100 text-[#0E7C5B]'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {emailVerified ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verificada
                      </>
                    ) : (
                      'Pendiente verificar'
                    )}
                  </span>
                </div>

                {!emailVerified ? (
                  <div className="border-t border-slate-200 pt-3 space-y-2.5">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Para proteger tus datos, la sincronización en la nube se activa al verificar tu correo electrónico. Mientras tanto, todo sigue guardándose localmente en este navegador.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleCheckVerification}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7C5B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B664B] disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Ya verifiqué mi correo
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleResendVerification}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0B1B32] hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Reenviar enlace
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-slate-200 pt-3 flex items-start gap-2 text-xs text-slate-600">
                    <Cloud className="h-4 w-4 text-[#0E7C5B] shrink-0 mt-0.5" />
                    <span>
                      Tu correo está verificado. La sincronización en la nube se habilita automáticamente con Premium (escenarios) y Kit de Compra (checklists).
                    </span>
                  </div>
                )}
              </div>

              {/* Estado de acceso comercial */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0B1B32]">
                    Estado comercial verificado
                  </span>
                  {entitlementsStatus === 'loading' && (
                    <span className="text-[11px] text-slate-400">Comprobando...</span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span>Suscripción Premium (7,99 €/mes)</span>
                    <span
                      className={`font-semibold ${
                        entitlements.activePlan === 'premium'
                          ? 'text-[#0E7C5B]'
                          : 'text-slate-500'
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
                          ? 'text-[#0E7C5B]'
                          : 'text-slate-500'
                      }`}
                    >
                      {entitlements.hasPurchasedKit ? 'Adquirido' : 'No adquirido'}
                    </span>
                  </div>
                </div>

                {billingAccount.cancelAtPeriodEnd && entitlements.activePlan === 'premium' && (
                  <p className="text-[11px] text-amber-800">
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
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-100 disabled:opacity-50 transition-colors"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-[#0E7C5B]" />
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
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  Cerrar sesión
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors"
                >
                  Continuar
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Selector de pestaña Iniciar sesión / Crear cuenta */}
              {mode !== 'reset' && (
                <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`rounded-lg py-2 transition-colors ${
                      mode === 'login'
                        ? 'bg-white text-[#0B1B32] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1B32]'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`rounded-lg py-2 transition-colors ${
                      mode === 'register'
                        ? 'bg-white text-[#0B1B32] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1B32]'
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
                      className="block text-xs font-medium text-[#0B1B32]"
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
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-login-password"
                        className="block text-xs font-medium text-[#0B1B32]"
                      >
                        Contraseña
                      </label>
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-medium text-[#0E7C5B] hover:underline"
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
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !isFirebaseConfigured}
                    className="w-full rounded-lg bg-[#0B1B32] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162D4C] transition-colors disabled:opacity-50"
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
                      className="block text-xs font-medium text-[#0B1B32]"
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
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-register-email"
                      className="block text-xs font-medium text-[#0B1B32]"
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
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-register-password"
                      className="block text-xs font-medium text-[#0B1B32]"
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
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !isFirebaseConfigured}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0B664B] transition-colors disabled:opacity-50"
                  >
                    <UserCheck className="h-4 w-4" />
                    {submitting ? 'Creando cuenta...' : 'Crear cuenta y guardar en la nube'}
                  </button>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Te enviaremos un correo de verificación. Todas las calculadoras gratuitas siguen disponibles sin necesidad de registro.
                  </p>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Introduce tu correo electrónico y te enviaremos un enlace seguro para elegir una nueva contraseña.
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-reset-email"
                      className="block text-xs font-medium text-[#0B1B32]"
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
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Volver
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !isFirebaseConfigured}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] disabled:opacity-50"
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
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 text-[11px] font-medium text-slate-400">
                      o bien
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={submitting || !isFirebaseConfigured}
                    onClick={handleGoogleSignIn}
                    className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors disabled:opacity-50"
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
