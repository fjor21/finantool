import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { AppRoute } from '../utils/finance';
import { BILLING_PLANS } from '../utils/billing';
import { useAuth } from '../contexts/AuthContext';
import {
  BillingApiError,
  fetchCheckoutSessionStatus,
  openStripePortal,
  startStripeCheckout,
  type CheckoutSessionStatusResponse,
  type StripeProductChoice,
} from '../lib/billingApi';

export interface CheckoutReturnState {
  checkout?: 'success' | 'cancel';
  sessionId?: string | null;
  portalReturn?: boolean;
}

interface PricingSectionProps {
  onNavigate?: (route: AppRoute) => void;
  onOpenAuth?: (mode?: 'login' | 'register', contextMessage?: string) => void;
  onRequireAuth?: (product?: StripeProductChoice) => void;
  compact?: boolean;
  hideHeading?: boolean;
  checkoutReturn?: CheckoutReturnState | null;
  onClearCheckoutReturn?: () => void;
}

type BusyAction = 'premium' | 'kit' | 'portal' | 'verify_session' | 'refresh_auth' | null;

export const PricingSection: React.FC<PricingSectionProps> = ({
  onNavigate,
  onOpenAuth,
  onRequireAuth,
  compact = false,
  hideHeading = false,
  checkoutReturn = null,
  onClearCheckoutReturn,
}) => {
  const {
    user,
    authReady,
    emailVerified,
    entitlements,
    entitlementsStatus,
    billingAccount,
    refreshAuthUser,
    refreshEntitlements,
  } = useAuth();

  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [pendingProduct, setPendingProduct] =
    useState<StripeProductChoice | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [noBillingCustomerNotice, setNoBillingCustomerNotice] = useState(false);
  const [sessionCheck, setSessionCheck] =
    useState<CheckoutSessionStatusResponse | null>(null);
  const [sessionCheckError, setSessionCheckError] = useState<string | null>(
    null
  );
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  const isPremiumActive =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKitPurchased =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  // Clear pending product automatically if the signed-in account already owns it
  useEffect(() => {
    if (!user || !pendingProduct || entitlementsStatus !== 'loaded') return;
    if (
      (pendingProduct === 'premium' && isPremiumActive) ||
      (pendingProduct === 'kit' && hasKitPurchased)
    ) {
      setPendingProduct(null);
    }
  }, [user, pendingProduct, entitlementsStatus, isPremiumActive, hasKitPurchased]);

  // Handle return from Stripe Checkout (?checkout=success&session_id=...) or Customer Portal (?portal=return)
  useEffect(() => {
    if (!authReady || !checkoutReturn) return;

    if (checkoutReturn.portalReturn) {
      if (user) {
        void refreshEntitlements(true).then(() => {
          setPortalNotice(
            'Has regresado del portal de facturación de Stripe. Hemos actualizado el estado de tu cuenta.'
          );
        });
      }
      return;
    }

    if (checkoutReturn.checkout !== 'success') {
      return;
    }

    if (!user || !user.emailVerified) {
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    let attempts = 0;

    const verifyReturn = async () => {
      attempts += 1;
      setSessionCheckError(null);
      try {
        if (checkoutReturn.sessionId) {
          const status = await fetchCheckoutSessionStatus(
            user,
            checkoutReturn.sessionId
          );
          if (cancelled) return;
          setSessionCheck(status);
          await refreshEntitlements(true);
          if (!status.webhookConfirmed && status.state === 'pending_webhook' && attempts < 4) {
            pollTimer = window.setTimeout(() => {
              void verifyReturn();
            }, 2500);
          }
        } else {
          await refreshEntitlements(true);
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof BillingApiError
            ? err.message
            : 'No pudimos comprobar todavía la confirmación del pago.';
        setSessionCheckError(msg);
        await refreshEntitlements(true);
      }
    };

    void verifyReturn();

    return () => {
      cancelled = true;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
    };
  }, [
    authReady,
    checkoutReturn?.checkout,
    checkoutReturn?.sessionId,
    checkoutReturn?.portalReturn,
    user?.uid,
    user?.emailVerified,
    refreshEntitlements,
  ]);

  const handleManualVerifyCheckout = async () => {
    if (!user || busyAction) return;
    setBusyAction('verify_session');
    setSessionCheckError(null);
    try {
      if (checkoutReturn?.sessionId) {
        const status = await fetchCheckoutSessionStatus(
          user,
          checkoutReturn.sessionId
        );
        setSessionCheck(status);
      }
      await refreshEntitlements(true);
    } catch (err) {
      setSessionCheckError(
        err instanceof BillingApiError
          ? err.message
          : 'No se pudo consultar la confirmación del pago.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const triggerAuthModal = (
    product?: StripeProductChoice,
    customMessage?: string
  ) => {
    if (onRequireAuth) {
      onRequireAuth(product);
      return;
    }
    if (onOpenAuth) {
      onOpenAuth('login', customMessage);
    }
  };

  const handleRefreshVerificationStatus = async () => {
    if (!user || busyAction) return;
    setBusyAction('refresh_auth');
    setActionError(null);
    try {
      const reloaded = await refreshAuthUser();
      if (!reloaded?.emailVerified) {
        setActionError(
          'Tu correo electrónico todavía figura como pendiente de verificación. Abre el enlace enviado a tu bandeja de entrada y vuelve a intentarlo.'
        );
      }
    } catch {
      setActionError(
        'No se pudo actualizar el estado de verificación de tu cuenta. Inténtalo de nuevo.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckout = async (product: StripeProductChoice) => {
    if (busyAction) return;
    setActionError(null);
    setNoBillingCustomerNotice(false);

    const productLabel =
      product === 'premium'
        ? 'FinanTool Premium (7,99 €/mes)'
        : 'Kit de compra de vivienda (29 € pago único)';

    if (!user) {
      setPendingProduct(product);
      if (onRequireAuth || onOpenAuth) {
        triggerAuthModal(
          product,
          `Inicia sesión o crea tu cuenta gratuita para adquirir ${productLabel}.`
        );
      } else {
        setActionError('Inicia sesión en tu cuenta para continuar con el pago.');
      }
      return;
    }

    let checkoutUser = user;
    if (!emailVerified) {
      setBusyAction(product);
      try {
        const reloaded = await refreshAuthUser();
        if (reloaded) {
          checkoutUser = reloaded;
        }
      } catch {
        // Keep current user state if reload fails
      }

      if (!checkoutUser.emailVerified) {
        setBusyAction(null);
        setPendingProduct(product);
        setActionError(
          `Debes verificar tu correo electrónico (${checkoutUser.email || 'tu cuenta'}) antes de iniciar el pago. Revisa tu bandeja de entrada, confirma el enlace y vuelve a intentarlo.`
        );
        return;
      }
    }

    setBusyAction(product);
    try {
      await startStripeCheckout(checkoutUser, product);
    } catch (err) {
      const msg =
        err instanceof BillingApiError
          ? err.message
          : 'No se pudo iniciar la sesión de pago en Stripe.';
      setActionError(msg);
      setBusyAction(null);
    }
  };

  const handleOpenPortal = async () => {
    if (busyAction) return;
    setActionError(null);
    setNoBillingCustomerNotice(false);

    if (!user || !emailVerified) {
      if (onRequireAuth || onOpenAuth) {
        triggerAuthModal(
          undefined,
          'Inicia sesión con tu correo verificado para acceder al portal de facturación.'
        );
      }
      return;
    }

    setBusyAction('portal');
    try {
      await openStripePortal(user, billingAccount.hasBillingCustomer, {
        allowServerRecovery: true,
      });
    } catch (err) {
      if (
        err instanceof BillingApiError &&
        err.code === 'STRIPE_CUSTOMER_NOT_FOUND'
      ) {
        setNoBillingCustomerNotice(true);
        setBusyAction(null);
        return;
      }
      const msg =
        err instanceof BillingApiError
          ? err.message
          : 'No se pudo abrir el portal de gestión de suscripción.';
      setActionError(msg);
      setBusyAction(null);
    }
  };

  const renderCheckoutReturnBanner = () => {
    if (!checkoutReturn) return null;

    if (checkoutReturn.checkout === 'cancel') {
      return (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex items-start justify-between gap-4 text-xs sm:text-sm text-amber-950"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#0B1B32]">
                Pago cancelado en Stripe
              </div>
              <p className="text-amber-900 leading-relaxed">
                Has cancelado la sesión de pago antes de completarla. No se ha realizado
                ningún cargo y tus permisos actuales no han cambiado.
              </p>
            </div>
          </div>
          {onClearCheckoutReturn && (
            <button
              type="button"
              onClick={onClearCheckoutReturn}
              aria-label="Cerrar aviso"
              className="rounded-lg p-1 text-amber-800 hover:bg-amber-100 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      );
    }

    if (checkoutReturn.portalReturn && portalNotice) {
      return (
        <div
          role="status"
          className="rounded-2xl border border-slate-200 bg-white p-5 flex items-start justify-between gap-4 text-xs sm:text-sm text-slate-700"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-[#0E7C5B] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#0B1B32]">
                Portal de facturación actualizado
              </div>
              <p>{portalNotice}</p>
            </div>
          </div>
          {onClearCheckoutReturn && (
            <button
              type="button"
              onClick={onClearCheckoutReturn}
              aria-label="Cerrar aviso"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      );
    }

    if (checkoutReturn.checkout === 'success') {
      if (!user) {
        return (
          <div
            role="status"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-amber-950"
          >
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[#0B1B32]">
                  Pago pendiente de verificación de sesión
                </div>
                <p>
                  Inicia sesión con tu cuenta para confirmar si Stripe ya ha validado tu compra mediante webhook.
                </p>
              </div>
            </div>
            {onOpenAuth && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] shrink-0"
              >
                Iniciar sesión
              </button>
            )}
          </div>
        );
      }

      const confirmedViaSession = sessionCheck?.webhookConfirmed === true;
      const confirmedProduct =
        sessionCheck?.product === 'premium'
          ? isPremiumActive
          : sessionCheck?.product === 'kit'
            ? hasKitPurchased
            : isPremiumActive || hasKitPurchased;
      const isConfirmed = confirmedViaSession || (!sessionCheck && confirmedProduct && entitlementsStatus === 'loaded');

      if (isConfirmed) {
        const targetRoute: AppRoute =
          sessionCheck?.product === 'kit' || (!sessionCheck?.product && hasKitPurchased && !isPremiumActive)
            ? 'kit'
            : 'comparador';

        return (
          <div
            role="status"
            className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-emerald-950"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-[#0E7C5B] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[#0B1B32]">
                  Pago completado y confirmado
                </div>
                <p className="text-emerald-900 leading-relaxed">
                  Tu acceso comercial ya está activo en tu cuenta de FinanTool.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(targetRoute)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7C5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B664B]"
                >
                  {targetRoute === 'kit' ? 'Abrir Kit de Compra' : 'Abrir Comparador'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              {onClearCheckoutReturn && (
                <button
                  type="button"
                  onClick={onClearCheckoutReturn}
                  aria-label="Cerrar aviso"
                  className="rounded-lg p-1.5 text-emerald-800 hover:bg-emerald-100"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        );
      }

      return (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-amber-950"
        >
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#0B1B32]">
                Pago pendiente de confirmación
              </div>
              <p className="text-amber-900 leading-relaxed">
                {sessionCheckError ||
                  'Estamos esperando la confirmación oficial del webhook de Stripe para activar tus permisos en el servidor. No concedemos acceso solo por la redirección.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction === 'verify_session'}
              onClick={handleManualVerifyCheckout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] disabled:opacity-50"
            >
              {busyAction === 'verify_session' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Comprobar confirmación
            </button>
            {onClearCheckoutReturn && (
              <button
                type="button"
                onClick={onClearCheckoutReturn}
                aria-label="Cerrar aviso"
                className="rounded-lg p-1.5 text-amber-800 hover:bg-amber-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <section
      id="precios"
      className={compact ? 'py-14 border-t border-slate-200' : 'py-2'}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
        {!hideHeading && (
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-medium text-[#0E7C5B]">
              Planes transparentes · Pago seguro con Stripe
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
              Empieza gratis y amplía cuando compares varias viviendas
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Todas las calculadoras, el resumen financiero unificado y el informe PDF básico son
              gratuitos y funcionan sin registro. Premium y el Kit de Compra se contratan de forma
              independiente con verificación de cuenta.
            </p>
          </div>
        )}

        {renderCheckoutReturnBanner()}

        {noBillingCustomerNotice && (
          <div
            role="status"
            className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-slate-700"
          >
            <div className="space-y-1">
              <div className="font-semibold text-[#0B1B32]">
                Todavía no tienes una suscripción activa en facturación
              </div>
              <p className="text-slate-600 leading-relaxed">
                El portal de Stripe se habilita automáticamente tras completar tu primera compra o suscripción en esta cuenta. Si quieres activar FinanTool Premium, puedes suscribirte ahora mismo.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isPremiumActive && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleCheckout('premium')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7C5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B664B] disabled:opacity-60 whitespace-nowrap"
                >
                  Contratar Premium (7,99 €/mes)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setNoBillingCustomerNotice(false)}
                aria-label="Cerrar aviso"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0B1B32]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs font-medium underline shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {pendingProduct &&
          user &&
          !((pendingProduct === 'premium' && isPremiumActive) || (pendingProduct === 'kit' && hasKitPurchased)) && (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs sm:text-sm text-[#0B1B32]">
                <p className="font-semibold">
                  {pendingProduct === 'premium'
                    ? 'Producto seleccionado: FinanTool Premium (7,99 €/mes)'
                    : 'Producto seleccionado: Kit de Compra (29 € pago único)'}
                </p>
                <p className="text-slate-600">
                  {emailVerified
                    ? 'Tu cuenta está lista y verificada. Continúa directamente al pago en Stripe.'
                    : 'Verifica primero tu correo electrónico y pulsa "Ya verifiqué mi correo" para continuar al pago.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {emailVerified ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleCheckout(pendingProduct)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E7C5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B664B] disabled:opacity-60"
                  >
                    {busyAction === pendingProduct ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Abriendo Stripe...
                      </>
                    ) : (
                      <>
                        Continuar a Stripe Checkout
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleRefreshVerificationStatus}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] disabled:opacity-60"
                    >
                      {busyAction === 'refresh_auth' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Ya verifiqué mi correo
                    </button>
                    {(onRequireAuth || onOpenAuth) && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          triggerAuthModal(
                            pendingProduct,
                            'Abre tu cuenta para reenviar o comprobar el enlace de verificación.'
                          )
                        }
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50"
                      >
                        Abrir cuenta
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPendingProduct(null)}
                  aria-label="Descartar selección"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {BILLING_PLANS.map((plan) => {
            const isPremium = plan.id === 'premium';
            const isKit = plan.id === 'kit';
            const isPlanBusy =
              (isPremium && busyAction === 'premium') ||
              (isKit && busyAction === 'kit');
            const isPendingSelected =
              (isPremium && pendingProduct === 'premium') ||
              (isKit && pendingProduct === 'kit');

            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between rounded-xl p-6 sm:p-7 ${
                  isPremium
                    ? 'bg-[#0B1B32] text-white border border-[#0B1B32]'
                    : 'border border-slate-200 bg-white text-[#0B1B32]'
                } ${isPendingSelected ? 'ring-2 ring-[#0E7C5B]' : ''}`}
              >
                <div className="space-y-5">
                  <div>
                    <p
                      className={`text-xs font-medium ${
                        isPremium ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {plan.audience}
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold">
                      {plan.name}
                    </h3>
                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="font-mono text-3xl font-semibold tabular-nums">
                        {plan.priceLabel}
                      </span>
                      <span
                        className={`text-xs ${
                          isPremium ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {plan.cadenceLabel}
                      </span>
                    </div>
                  </div>

                  <ul
                    className={`space-y-3 border-t pt-5 text-sm ${
                      isPremium
                        ? 'border-white/10 text-slate-200'
                        : 'border-slate-100 text-slate-700'
                    }`}
                  >
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            isPremium ? 'text-emerald-400' : 'text-[#0E7C5B]'
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4 space-y-2.5">
                  {plan.id === 'free' && (
                    <button
                      type="button"
                      onClick={() => onNavigate && onNavigate('hipoteca')}
                      className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      Usar plan Gratis ahora
                    </button>
                  )}

                  {isPremium && (
                    <>
                      {isPremiumActive ? (
                        <>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('comparador')}
                              className="w-full rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap"
                            >
                              Abrir comparador de viviendas
                            </button>
                          )}
                          {emailVerified && (billingAccount.hasBillingCustomer || isPremiumActive) && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={handleOpenPortal}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              {busyAction === 'portal' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CreditCard className="h-3.5 w-3.5" />
                              )}
                              Gestionar suscripción
                            </button>
                          )}
                          <p className="text-center text-xs text-emerald-300">
                            {billingAccount.cancelAtPeriodEnd
                              ? 'Suscripción activa (cancelación programada al fin de periodo)'
                              : 'Suscripción Premium activa en tu cuenta'}
                          </p>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleCheckout('premium')}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0B664B] disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                          >
                            {isPlanBusy ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Abriendo Stripe...
                              </>
                            ) : (
                              'Contratar Premium'
                            )}
                          </button>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('comparador')}
                              className="w-full rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
                            >
                              Explorar comparador
                            </button>
                          )}
                          {user && emailVerified && billingAccount.hasBillingCustomer && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={handleOpenPortal}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              Gestionar facturación anterior
                            </button>
                          )}
                          <p className="text-center text-xs text-slate-300">
                            {!user
                              ? '7,99 €/mes · Requiere cuenta verificada · No incluye el Kit'
                              : billingAccount.subscriptionStatus === 'past_due'
                                ? 'Pago pendiente de regularizar · No incluye el Kit'
                                : '7,99 €/mes · No incluye el Kit de Compra · Cancela cuando quieras'}
                          </p>
                        </>
                      )}
                    </>
                  )}

                  {isKit && (
                    <>
                      {hasKitPurchased ? (
                        <>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('kit')}
                              className="w-full rounded-lg bg-[#0B1B32] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap"
                            >
                              Abrir Kit de Compra
                            </button>
                          )}
                          <p className="text-center text-xs text-[#0E7C5B] font-medium">
                            Kit adquirido en tu cuenta · Acceso permanente
                          </p>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleCheckout('kit')}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#162D4C] disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                          >
                            {isPlanBusy ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Abriendo Stripe...
                              </>
                            ) : (
                              'Comprar Kit'
                            )}
                          </button>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('kit')}
                              className="w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
                            >
                              Explorar Kit de compra
                            </button>
                          )}
                          <p className="text-center text-xs text-slate-500">
                            29 € pago único independiente · No concede suscripción Premium
                          </p>
                        </>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
