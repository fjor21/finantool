import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { AppRoute } from '../utils/finance';
import { STRATEGIC_PRICING_TIERS } from '../utils/billing';
import { useAuth } from '../contexts/AuthContext';
import {
  BillingApiError,
  fetchCheckoutSessionStatus,
  openStripePortal,
  startStripeCheckout,
  type CheckoutSessionStatusResponse,
  type StripeProductChoice,
} from '../lib/billingApi';
import {
  clearPendingCheckoutIntent,
  peekPendingCheckoutIntent,
  savePendingCheckoutIntent,
} from '../lib/emailVerification';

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
    useState<StripeProductChoice | null>(
      () => peekPendingCheckoutIntent()?.product ?? null
    );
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

  // Hydrate pending checkout intent if returning after email verification
  useEffect(() => {
    const stored = peekPendingCheckoutIntent();
    if (stored && !pendingProduct) {
      setPendingProduct(stored.product);
    }
  }, [emailVerified, user?.uid, pendingProduct]);

  // Clear pending product automatically if the signed-in account already owns it
  useEffect(() => {
    if (!user || !pendingProduct || entitlementsStatus !== 'loaded') return;
    if (
      (pendingProduct === 'premium' && isPremiumActive) ||
      (pendingProduct === 'kit' && hasKitPurchased)
    ) {
      clearPendingCheckoutIntent();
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
      savePendingCheckoutIntent(product);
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
        savePendingCheckoutIntent(product);
        setPendingProduct(product);
        setActionError(
          `Debes verificar tu correo electrónico (${checkoutUser.email || 'tu cuenta'}) antes de iniciar el pago. Revisa tu bandeja de entrada, confirma el enlace y podrás continuar automáticamente.`
        );
        return;
      }
    }

    setBusyAction(product);
    try {
      clearPendingCheckoutIntent();
      setPendingProduct(null);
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

    if (!user) {
      if (onRequireAuth || onOpenAuth) {
        triggerAuthModal(
          undefined,
          'Inicia sesión con tu correo verificado para acceder al portal de facturación.'
        );
      }
      return;
    }

    let portalUser = user;
    if (!emailVerified) {
      setBusyAction('portal');
      try {
        const reloaded = await refreshAuthUser();
        if (reloaded) {
          portalUser = reloaded;
        }
      } catch {
        // Keep current state if reload fails
      }
      if (!portalUser.emailVerified) {
        setBusyAction(null);
        if (onRequireAuth || onOpenAuth) {
          triggerAuthModal(
            undefined,
            'Verifica tu correo electrónico para acceder al portal de facturación.'
          );
        } else {
          setActionError(
            'Debes verificar tu correo electrónico antes de abrir el portal de facturación.'
          );
        }
        return;
      }
    }

    setBusyAction('portal');
    try {
      await openStripePortal(portalUser, billingAccount.hasBillingCustomer, {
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
          className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-5 flex items-start justify-between gap-4 text-xs sm:text-sm text-[#7A2E0E]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-[#B54708] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#0C192C]">
                Pago cancelado en Stripe
              </div>
              <p className="leading-relaxed">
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
              className="rounded-lg p-1 text-[#B54708] hover:bg-[#FEF0C7] shrink-0"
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
          className="ft-card p-5 flex items-start justify-between gap-4 text-xs sm:text-sm text-[#475467]"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-[#0C7A59] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#0C192C]">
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
              className="rounded-lg p-1 text-[#667085] hover:bg-[#F2F4F7] shrink-0"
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
            className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-[#7A2E0E]"
          >
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-[#B54708] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[#0C192C]">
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
                className="ft-btn-primary px-4 py-2 text-xs shrink-0"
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
            : 'finanzas';

        return (
          <div
            role="status"
            className="rounded-xl border border-[#BCE3D6] bg-[#ECF7F3] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-[#0B3B2C]"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-[#0C7A59] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[#0C192C]">
                  Pago completado y confirmado
                </div>
                <p className="leading-relaxed">
                  Tu acceso comercial ya está activo en tu cuenta de FinanTool.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(targetRoute)}
                  className="ft-btn-accent px-4 py-2 text-xs"
                >
                  {targetRoute === 'kit'
                    ? 'Abrir Homebuyer Kit'
                    : 'Abrir Suite Finanzas Premium'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              {onClearCheckoutReturn && (
                <button
                  type="button"
                  onClick={onClearCheckoutReturn}
                  aria-label="Cerrar aviso"
                  className="rounded-lg p-1.5 text-[#0C7A59] hover:bg-[#D5EFE6]"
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
          className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-[#7A2E0E]"
        >
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-[#B54708] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#0C192C]">
                Pago pendiente de confirmación
              </div>
              <p className="leading-relaxed">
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
              className="ft-btn-primary px-4 py-2 text-xs disabled:opacity-50"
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
                className="rounded-lg p-1.5 text-[#B54708] hover:bg-[#FEF0C7]"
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
      className={compact ? 'py-14 border-t border-[#E6ECE9]' : 'py-2'}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
        {!hideHeading && (
          <div className="max-w-2xl space-y-2.5">
            <p className="ft-kicker">
              Planes transparentes · Pago seguro con Stripe
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A] text-balance">
              Empieza gratis y amplía cuando compares varias viviendas
            </h2>
            <p className="text-sm text-[#52606D] leading-relaxed">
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
            className="ft-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs sm:text-sm text-[#475467]"
          >
            <div className="space-y-1">
              <div className="font-semibold text-[#0C192C]">
                Todavía no tienes una suscripción activa en facturación
              </div>
              <p className="leading-relaxed">
                El portal de Stripe se habilita automáticamente tras completar tu primera compra o suscripción en esta cuenta. Si quieres activar FinanTool Premium, puedes suscribirte ahora mismo.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isPremiumActive && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleCheckout('premium')}
                  className="ft-btn-accent px-4 py-2 text-xs disabled:opacity-60 whitespace-nowrap"
                >
                  Contratar Premium (7,99 €/mes)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setNoBillingCustomerNotice(false)}
                aria-label="Cerrar aviso"
                className="rounded-lg p-1.5 text-[#98A2B3] hover:bg-[#F2F4F7] hover:text-[#0C192C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C7C3] bg-[#FEF3F2] px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-[#7A271A]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-[#B42318] shrink-0 mt-0.5" />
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
            <div className="ft-card px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs sm:text-sm text-[#0C192C]">
                <p className="font-semibold">
                  {pendingProduct === 'premium'
                    ? 'Producto seleccionado: FinanTool Premium (7,99 €/mes)'
                    : 'Producto seleccionado: Kit de Compra (29 € pago único)'}
                </p>
                <p className="text-[#475467]">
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
                    className="ft-btn-accent px-4 py-2 text-xs disabled:opacity-60"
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
                      className="ft-btn-primary px-3.5 py-2 text-xs disabled:opacity-60"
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
                        className="ft-btn-secondary px-3 py-2 text-xs"
                      >
                        Abrir cuenta
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearPendingCheckoutIntent();
                    setPendingProduct(null);
                  }}
                  aria-label="Descartar selección"
                  className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F2F4F7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {STRATEGIC_PRICING_TIERS.map((tier) => {
            const isFree = tier.id === 'free';
            const isPremiumTier = tier.id === 'premium';
            const isKit = tier.id === 'kit';

            const isPlanBusy =
              (isPremiumTier && busyAction === 'premium') ||
              (isKit && busyAction === 'kit');
            const isPendingSelected =
              (isPremiumTier && pendingProduct === 'premium') ||
              (isKit && pendingProduct === 'kit');

            const TierIcon = isPremiumTier ? BadgeCheck : isKit ? FileText : Calculator;

            return (
              <article
                key={tier.id}
                className={`relative flex flex-col justify-between p-7 transition-transform duration-200 hover:-translate-y-0.5 ${
                  isPremiumTier
                    ? 'ft-navy-card'
                    : 'ft-card-elevated text-[#0F172A]'
                } ${isPendingSelected ? 'ring-2 ring-[#0D9468]' : ''}`}
              >
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p
                        className={`text-xs font-semibold ${
                          isPremiumTier
                            ? 'text-[#34D399]'
                            : isKit
                              ? 'text-[#B45309]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {tier.eyebrow}
                      </p>
                      <h3
                        className={`mt-1 font-display text-2xl font-bold tracking-[-0.02em] ${
                          isPremiumTier ? 'text-white' : 'text-[#0F172A]'
                        }`}
                      >
                        {tier.name}
                      </h3>
                    </div>
                    <span
                      className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isPremiumTier
                          ? 'bg-[#34D399]/18 border border-[#34D399]/30 text-[#34D399]'
                          : isKit
                            ? 'ft-icon-tile-amber'
                            : 'ft-icon-tile-sky'
                      }`}
                    >
                      <TierIcon className="h-5 w-5" />
                    </span>
                  </div>

                  <div>
                    <p
                      className={`text-xs sm:text-[13px] leading-relaxed ${
                        isPremiumTier ? 'text-white/75' : 'text-[#52606D]'
                      }`}
                    >
                      {tier.problemSolved}
                    </p>

                    <div className="mt-5 flex items-baseline gap-1.5 flex-wrap">
                      <span
                        className={`font-display text-4xl font-bold tabular-nums tracking-[-0.03em] ${
                          isPremiumTier ? 'text-white' : 'text-[#0F172A]'
                        }`}
                      >
                        {tier.livePriceLabel}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isPremiumTier ? 'text-white/65' : 'text-[#64748B]'
                        }`}
                      >
                        {tier.liveCadenceLabel}
                      </span>
                    </div>
                  </div>

                  <ul
                    className={`space-y-3 border-t pt-5 text-xs sm:text-[13px] leading-relaxed ${
                      isPremiumTier
                        ? 'border-white/12 text-white/85'
                        : 'border-[#EEF3F1] text-[#334155]'
                    }`}
                  >
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            isPremiumTier ? 'text-[#34D399]' : 'text-[#0D9468]'
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4 space-y-2.5">
                  {isFree && (
                    <button
                      type="button"
                      onClick={() => onNavigate && onNavigate('hipoteca')}
                      className="ft-btn-secondary w-full px-4 py-3 text-xs whitespace-nowrap"
                    >
                      Usar Gratis ahora
                    </button>
                  )}

                  {isPremiumTier && (
                    <>
                      {isPremiumActive ? (
                        <>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('finanzas')}
                              className="ft-btn-accent w-full px-4 py-3 text-xs whitespace-nowrap"
                            >
                              Abrir Suite Finanzas Premium
                            </button>
                          )}
                          {emailVerified && (billingAccount.hasBillingCustomer || isPremiumActive) && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={handleOpenPortal}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-[10px] border border-white/20 bg-white/8 hover:bg-white/14 text-white font-semibold px-4 py-2.5 text-xs disabled:opacity-50 whitespace-nowrap transition-colors"
                            >
                              {busyAction === 'portal' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CreditCard className="h-3.5 w-3.5" />
                              )}
                              Gestionar suscripción
                            </button>
                          )}
                          <p className="text-center text-[11px] font-medium text-[#34D399]">
                            {billingAccount.cancelAtPeriodEnd
                              ? 'Activa (cancelación al fin de periodo)'
                              : 'Suscripción activa en tu cuenta'}
                          </p>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleCheckout('premium')}
                            className="ft-btn-accent w-full px-4 py-3 text-xs disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            {isPlanBusy ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Abriendo Stripe...
                              </>
                            ) : (
                              'Activar Premium · 7,99 €/mes'
                            )}
                          </button>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('comparador')}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-[10px] border border-white/20 bg-white/8 hover:bg-white/14 text-white font-semibold px-4 py-2.5 text-xs whitespace-nowrap transition-colors"
                            >
                              Explorar comparador
                            </button>
                          )}
                          {user && emailVerified && billingAccount.hasBillingCustomer && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={handleOpenPortal}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-[10px] border border-white/20 bg-white/8 hover:bg-white/14 text-white font-semibold px-4 py-2 text-xs disabled:opacity-50 whitespace-nowrap transition-colors"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              Gestionar facturación anterior
                            </button>
                          )}
                          <p className="text-center text-[11px] text-white/60">
                            {!user
                              ? 'Requiere cuenta verificada · No incluye el Kit'
                              : billingAccount.subscriptionStatus === 'past_due'
                                ? 'Pago pendiente de regularizar · No incluye el Kit'
                                : 'Cancela en 1 clic · No incluye Homebuyer Kit'}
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
                              className="ft-btn-primary w-full px-4 py-3 text-xs whitespace-nowrap"
                            >
                              Abrir Homebuyer Kit
                            </button>
                          )}
                          <p className="text-center text-[11px] text-[#0D9468] font-medium">
                            Kit adquirido · Acceso permanente
                          </p>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleCheckout('kit')}
                            className="ft-btn-primary w-full px-4 py-3 text-xs disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            {isPlanBusy ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Abriendo Stripe...
                              </>
                            ) : (
                              'Comprar Kit · 29 € único'
                            )}
                          </button>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('kit')}
                              className="ft-btn-secondary w-full px-4 py-2.5 text-xs whitespace-nowrap"
                            >
                              Explorar Homebuyer Kit
                            </button>
                          )}
                          <p className="text-center text-[11px] text-[#64748B]">
                            Independiente · No requiere suscripción mensual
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
