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
import {
  clearPendingCheckoutIntent,
  savePendingCheckoutIntent,
} from '../lib/emailVerification';

interface FeaturePaywallProps {
  feature: 'comparator' | 'kit' | 'finanzas';
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode?: 'login' | 'register', contextMessage?: string) => void;
}

const FEATURE_COPY = {
  finanzas: {
    kicker: 'FinanTool Premium · 7,99 €/mes',
    product: 'premium' as const,
    title: 'Suite completa de finanzas personales, simulador a 20 años e IA',
    description:
      'Controla tu patrimonio real, gestiona gastos y presupuestos con importación CSV, simula 6 decisiones financieras clave a 1–20 años, planifica FIRE/jubilación y consulta al Asistente Financiero IA conectado a tus datos.',
    ctaAuthenticated: 'Suscribirme a Premium · 7,99 €/mes',
    authContext:
      'Inicia sesión o crea tu cuenta gratuita para activar FinanTool Premium (7,99 €/mes).',
    highlights: [
      'Panel financiero personal: patrimonio neto, ahorro real, DTI y fondo de emergencia',
      'Control de gastos, presupuestos por categoría, importación CSV y detección de recurrentes',
      'Simulador de 6 decisiones clave a 1, 3, 5, 10 y 20 años (nominal y real ajustado a inflación)',
      'Planificador de objetivos, calculadora FIRE/jubilación, Asistente IA y comparador de 5 viviendas',
    ],
    independenceNote:
      'Premium (7,99 €/mes) es independiente y no incluye el Homebuyer Kit (29 € pago único). Cancelable en cualquier momento desde el portal de Stripe.',
  },
  comparator: {
    kicker: 'FinanTool Premium · 7,99 €/mes',
    product: 'premium' as const,
    title: 'Comparador de hasta 5 viviendas + Suite completa de Finanzas Premium',
    description:
      'Contrasta hasta 5 inmuebles en paralelo, guarda tu historial en la nube, expórtalo a Excel y desbloquea toda la suite de finanzas personales, simulador a 20 años y Asistente IA.',
    ctaAuthenticated: 'Suscribirme a Premium · 7,99 €/mes',
    authContext:
      'Inicia sesión o crea tu cuenta gratuita para activar FinanTool Premium (7,99 €/mes).',
    highlights: [
      'Comparador paralelo de hasta 5 viviendas e historial sincronizado en la nube',
      'Suite completa de Finanzas Personales: presupuestos, objetivos, FIRE y simulador a 20 años',
      'Asistente Financiero IA web conectado a tus métricas reales (sin datos inventados)',
      'Exportación en PDF editorial y CSV compatible con Excel · Cancela cuando quieras',
    ],
    independenceNote:
      'Premium es independiente y no incluye el Homebuyer Kit (29 € pago único).',
  },
  kit: {
    kicker: 'Homebuyer Kit · 29 € pago único',
    product: 'kit' as const,
    title: 'Suite integral para comprar vivienda con seguridad',
    description:
      'Accede de forma permanente al analizador completo de inmuebles e impuestos autonómicos, simulador hipotecario avanzado con estrés de tipos, comparador multi-vivienda, checklist interactivo de 9 etapas, analizador documental con IA e Informe Final en PDF.',
    ctaAuthenticated: 'Comprar Homebuyer Kit · 29 € pago único',
    authContext:
      'Inicia sesión o crea tu cuenta gratuita para adquirir el Homebuyer Kit (29 € pago único).',
    highlights: [
      'Analizador completo de vivienda, impuestos configurables, viabilidad y precio máximo recomendado',
      'Simulador hipotecario fija/mixta/variable, comparador bancario, estrés (+1/+2/+3 %) y amortización',
      'Checklist guiado de 9 etapas con documentos, alertas, notas personales y sincronización en nube',
      'Analizador Documental IA (Nota Simple, arras, FEIN) + Informe Final PDF de 10 secciones y CSV',
    ],
    independenceNote:
      'El Homebuyer Kit es un producto de pago único independiente: no requiere Premium y tampoco concede suscripción mensual Premium.',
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
    refreshAuthUser,
    refreshEntitlements,
  } = useAuth();

  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const copy = FEATURE_COPY[feature];

  const handleOpenAuthForProduct = (message: string) => {
    savePendingCheckoutIntent(copy.product);
    onOpenAuth('login', message);
  };

  const handleStartCheckout = async () => {
    if (busy) return;
    setErrorMessage(null);

    if (!user) {
      handleOpenAuthForProduct(copy.authContext);
      return;
    }

    let checkoutUser = user;
    if (!emailVerified) {
      setBusy(true);
      try {
        const reloaded = await refreshAuthUser();
        if (reloaded) {
          checkoutUser = reloaded;
        }
      } catch {
        // Keep current user state if reload fails
      }

      if (!checkoutUser.emailVerified) {
        setBusy(false);
        handleOpenAuthForProduct(
          'Verifica tu correo electrónico antes de iniciar el pago en Stripe.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      clearPendingCheckoutIntent();
      await startStripeCheckout(checkoutUser, copy.product);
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
        <div className="ft-card p-8 flex items-center gap-3 text-sm text-[#475467]">
          <Loader2 className="h-5 w-5 animate-spin text-[#0C7A59] shrink-0" />
          <span>Comprobando permisos verificados de tu cuenta...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6">
      <div className="ft-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#EAECF0] pb-6">
          <div className="space-y-2 max-w-2xl">
            <p className="ft-kicker">{copy.kicker}</p>
            <h1 className="font-display text-2xl sm:text-[30px] font-bold tracking-[-0.025em] text-[#0C192C] leading-tight text-balance">
              {copy.title}
            </h1>
            <p className="text-sm sm:text-[15px] text-[#475467] leading-relaxed">
              {copy.description}
            </p>
          </div>
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] text-[#0C192C] shrink-0">
            <Lock className="h-5 w-5" />
          </div>
        </div>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs sm:text-sm text-[#344054]">
          {copy.highlights.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <Check className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {feature === 'kit' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[#EAECF0] pt-5 text-xs">
            <div className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-1">
              <p className="font-semibold text-[#0C192C]">Qué problema resuelve</p>
              <p className="text-[#475467] leading-relaxed">
                Evita errores costosos al firmar arras, comparar ofertas hipotecarias o calcular
                impuestos y liquidez real.
              </p>
            </div>
            <div className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-1">
              <p className="font-semibold text-[#0C192C]">Qué recibes al momento</p>
              <p className="text-[#475467] leading-relaxed">
                Acceso permanente a los 6 módulos interactivos, analizador documental IA e Informe
                Final PDF de 10 secciones.
              </p>
            </div>
            <div className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] p-4 space-y-1">
              <p className="font-semibold text-[#0C192C]">Pago único sin cuotas</p>
              <p className="text-[#475467] leading-relaxed">
                29 € una sola vez vía Stripe Checkout. Sin suscripción ni cargos recurrentes.
              </p>
            </div>
          </div>
        )}

        <p className="text-xs text-[#667085] border-t border-[#EAECF0] pt-4">
          {copy.independenceNote}
        </p>

        {user && entitlementsStatus === 'error' && (
          <div
            role="alert"
            className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#7A2E0E]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
              <span>
                {entitlementsError ||
                  'No pudimos confirmar tus permisos en el servidor. Por seguridad mantenemos el acceso bloqueado hasta verificarlo.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void refreshEntitlements(true)}
              className="ft-btn-primary px-3 py-2 text-xs shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C7C3] bg-[#FEF3F2] p-4 flex items-start gap-2.5 text-xs text-[#7A271A]"
          >
            <AlertCircle className="h-4 w-4 text-[#B42318] shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {user && !emailVerified && (
          <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#7A2E0E]">
            <div className="flex items-start gap-2.5">
              <MailCheck className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
              <span>
                Has iniciado sesión con <strong>{user.email}</strong>, pero necesitas
                verificar tu correo electrónico antes de contratar o sincronizar tus datos.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                handleOpenAuthForProduct(
                  'Verifica tu correo electrónico y pulsa "Ya verifiqué mi correo" para continuar.'
                )
              }
              className="ft-btn-primary px-3.5 py-2 text-xs shrink-0"
            >
              Verificar correo
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {!user ? (
            <button
              type="button"
              onClick={() => handleOpenAuthForProduct(copy.authContext)}
              className="ft-btn-accent px-5 py-3 text-sm"
            >
              Iniciar sesión para adquirir
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : !emailVerified ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStartCheckout()}
              className="ft-btn-primary px-5 py-3 text-sm disabled:opacity-60"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Comprobando verificación...
                </>
              ) : (
                <>
                  Completar verificación de correo
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleStartCheckout}
              className="ft-btn-accent px-5 py-3 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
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
            className="ft-btn-secondary px-4 py-3 text-xs sm:text-sm"
          >
            Ver comparativa de planes
          </button>

          <button
            type="button"
            onClick={() => onNavigate('hipoteca')}
            className="inline-flex items-center justify-center rounded-lg px-3 py-3 text-xs font-medium text-[#475467] hover:text-[#0C192C] transition-colors"
          >
            Seguir con calculadoras gratuitas
          </button>
        </div>
      </div>
    </div>
  );
};
