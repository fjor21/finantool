import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { AppRoute } from '../utils/finance';
import { useAuth } from '../contexts/AuthContext';
import { BillingApiError, startStripeCheckout } from '../lib/billingApi';

interface FeaturePaywallProps {
  feature: 'comparator' | 'kit';
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode?: 'login' | 'register', contextMessage?: string) => void;
}

const FEATURE_COPY = {
  comparator: {
    kicker: 'FinanTool Premium · 7,99 €/mes',
    product: 'premium' as const,
    title: 'Comparador de hasta 5 viviendas, historial y exportación CSV',
    description:
      'Contrasta hasta 5 inmuebles en paralelo, guarda tu historial con fechas, sincroniza tus escenarios en la nube y expórtalos a Excel.',
    ctaAuthenticated: 'Suscribirme a Premium · 7,99 €/mes',
    authContext:
      'Inicia sesión o crea tu cuenta gratuita para activar FinanTool Premium (7,99 €/mes).',
    highlights: [
      'Comparador paralelo de hasta 5 viviendas y escenarios hipotecarios',
      'Historial de escenarios guardado con sincronización en la nube',
      'Exportación CSV compatible con Microsoft Excel en español',
      'Suscripción mensual cancelable en cualquier momento desde tu cuenta',
    ],
    independenceNote:
      'Premium es independiente y no incluye el Kit de Compra de Vivienda (29 € pago único).',
  },
  kit: {
    kicker: 'Kit de Compra de Vivienda · 29 € pago único',
    product: 'kit' as const,
    title: 'Checklists operativos, plantillas financieras y plan de ahorro',
    description:
      'Accede de forma permanente a los 7 módulos del Kit (finanzas, documentación, visitas, arras, presupuesto y plan de ahorro) con descarga en PDF, CSV y texto.',
    ctaAuthenticated: 'Comprar Kit · 29 € pago único',
    authContext:
      'Inicia sesión o crea tu cuenta gratuita para adquirir el Kit de Compra (29 € pago único).',
    highlights: [
      '4 checklists interactivos con sincronización en la nube tras tu compra',
      'Plantillas pre-rellenadas de comparación, presupuesto integral y plan de ahorro',
      'Descarga ilimitada del paquete en PDF, Excel (CSV) y texto plano (.txt)',
      'Pago único sin suscripción ni cuotas recurrentes',
    ],
    independenceNote:
      'El Kit de Compra es un producto independiente: no requiere Premium y tampoco concede suscripción Premium.',
  },
};

export const FeaturePaywall: React.FC<FeaturePaywallProps> = ({
  feature,
  onNavigate,
  onOpenAuth,
}) => {
  const {
    user,
    authReady,
    emailVerified,
    entitlementsStatus,
    entitlementsError,
    refreshEntitlements,
  } = useAuth();

  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const copy = FEATURE_COPY[feature];

  const handleStartCheckout = async () => {
    if (busy) return;
    setErrorMessage(null);

    if (!user) {
      onOpenAuth('login', copy.authContext);
      return;
    }
    if (!emailVerified) {
      onOpenAuth(
        'login',
        'Verifica tu correo electrónico antes de iniciar el pago en Stripe.'
      );
      return;
    }

    setBusy(true);
    try {
      await startStripeCheckout(user, copy.product);
    } catch (error) {
      const msg =
        error instanceof BillingApiError
          ? error.message
          : 'No se pudo iniciar la sesión de pago en Stripe.';
      setErrorMessage(msg);
      setBusy(false);
    }
  };

  if (!authReady || (user && entitlementsStatus === 'loading')) {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-[#0E7C5B] shrink-0" />
          <span>Comprobando permisos verificados de tu cuenta...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-12 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#0E7C5B]">{copy.kicker}</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
              {copy.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {copy.description}
            </p>
          </div>
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-[#0B1B32] shrink-0">
            <Lock className="h-5 w-5" />
          </div>
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-slate-700">
          {copy.highlights.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <Check className="h-4 w-4 text-[#0E7C5B] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
          {copy.independenceNote}
        </p>

        {user && entitlementsStatus === 'error' && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
              <span>
                {entitlementsError ||
                  'No pudimos confirmar tus permisos en el servidor. Por seguridad mantenemos el acceso bloqueado hasta verificarlo.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void refreshEntitlements(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-3 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-xs text-red-900"
          >
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {user && !emailVerified && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-start gap-2.5">
              <MailCheck className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
              <span>
                Has iniciado sesión con <strong>{user.email}</strong>, pero necesitas
                verificar tu correo electrónico antes de contratar o sincronizar tus datos.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenAuth(
                  'login',
                  'Verifica tu correo electrónico y pulsa "Ya verifiqué mi correo" para continuar.'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1B32] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] shrink-0"
            >
              Verificar correo
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {!user ? (
            <button
              type="button"
              onClick={() => onOpenAuth('login', copy.authContext)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0B664B] transition-colors"
            >
              Iniciar sesión para adquirir
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : !emailVerified ? (
            <button
              type="button"
              onClick={() =>
                onOpenAuth(
                  'login',
                  'Verifica tu correo electrónico para desbloquear el pago seguro en Stripe.'
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-5 py-3 text-sm font-semibold text-white hover:bg-[#162D4C] transition-colors"
            >
              Completar verificación de correo
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleStartCheckout}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E7C5B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0B664B] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Redirigiendo a Stripe...
                </>
              ) : (
                <>
                  {copy.ctaAuthenticated}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('precios')}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs sm:text-sm font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors"
          >
            Ver comparativa de planes
          </button>

          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="inline-flex items-center justify-center rounded-lg px-3 py-3 text-xs font-medium text-slate-600 hover:text-[#0B1B32] transition-colors"
          >
            Seguir con calculadoras gratuitas
          </button>
        </div>
      </div>
    </div>
  );
};
