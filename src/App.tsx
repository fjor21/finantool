/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  FileDown,
  Menu,
  User as UserIcon,
} from 'lucide-react';
import {
  AppRoute,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
} from './utils/finance';
import { generateFinancialReportPdf } from './utils/pdfReport';
import { canAccessFeature } from './utils/entitlements';
import { PropertyScenarioInput } from './utils/scenarios';
import { useFinanToolState } from './hooks/useFinanToolState';
import { useScenariosStore } from './hooks/useScenariosStore';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { AppSidebar, ROUTE_TITLES } from './components/AppSidebar';
import { FeaturePaywall } from './components/FeaturePaywall';
import { BrandMark, StatusBanner } from './components/ui/FinanToolUI';
import { type CheckoutReturnState } from './components/PricingSection';
import {
  BillingApiError,
  startStripeCheckout,
  type StripeProductChoice,
} from './lib/billingApi';
import {
  AUTH_ACTION_PATH,
  EMAIL_VERIFIED_QUERY_PARAM,
  consumePendingCheckoutIntent,
  peekPendingCheckoutIntent,
  savePendingCheckoutIntent,
} from './lib/emailVerification';
import { HomePage } from './pages/HomePage';
import { MortgageCalculatorPage } from './pages/MortgageCalculatorPage';
import { PurchaseCostsPage } from './pages/PurchaseCostsPage';
import { SavingsSimulatorPage } from './pages/SavingsSimulatorPage';
import { SummaryDashboardPage } from './pages/SummaryDashboardPage';
import { ComparatorPage } from './pages/ComparatorPage';
import { HomebuyerKitPage } from './pages/HomebuyerKitPage';
import { PurchasePlanPage } from './pages/PurchasePlanPage';
import { PricingPage } from './pages/PricingPage';
import { PremiumFinancePage } from './pages/PremiumFinancePage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfUsePage } from './pages/TermsOfUsePage';
import { AvisoLegalPage } from './pages/AvisoLegalPage';
import { AuthActionPage } from './pages/AuthActionPage';
import { GuidesPage } from './pages/GuidesPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { AssistantPage } from './pages/AssistantPage';
import { ReportsPage } from './pages/ReportsPage';
import {
  ROUTE_SEO_META,
  buildBreadcrumbJsonLd,
  getCanonicalUrlForRoute,
  getPathForRoute,
  resolveRouteFromLocation,
} from './utils/seo';

const SIDEBAR_STORAGE_KEY = 'finantool_sidebar_collapsed_v1';

const VALID_ROUTES = new Set<AppRoute>([
  'inicio',
  'finanzas',
  'plan',
  'resumen',
  'analisis',
  'asistente',
  'informes',
  'hipoteca',
  'gastos',
  'ahorro',
  'comparador',
  'kit',
  'precios',
  'guias',
  'privacidad',
  'terminos',
  'aviso-legal',
]);

function loadSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function parseLocationRouteAndReturn(): {
  isAuthAction: boolean;
  emailVerifiedReturn: boolean;
  route: AppRoute;
  checkoutReturn: CheckoutReturnState | null;
} {
  if (typeof window === 'undefined') {
    return {
      isAuthAction: false,
      emailVerifiedReturn: false,
      route: 'inicio',
      checkoutReturn: null,
    };
  }

  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const isAuthAction = pathname === AUTH_ACTION_PATH;

  const rawHash = window.location.hash.replace(/^#/, '');
  const [, hashQueryPart] = rawHash.split('?');
  const resolved = resolveRouteFromLocation(pathname, window.location.hash);
  const route: AppRoute = VALID_ROUTES.has(resolved) ? resolved : 'inicio';

  const searchParams = new URLSearchParams(
    window.location.search.replace(/^\?/, '')
  );
  const hashParams = new URLSearchParams(hashQueryPart || '');

  const emailVerifiedReturn =
    searchParams.get(EMAIL_VERIFIED_QUERY_PARAM) === '1' ||
    hashParams.get(EMAIL_VERIFIED_QUERY_PARAM) === '1';

  const checkoutParam =
    hashParams.get('checkout') || searchParams.get('checkout');
  const sessionIdParam =
    hashParams.get('session_id') || searchParams.get('session_id');
  const portalParam = hashParams.get('portal') || searchParams.get('portal');

  let checkoutReturn: CheckoutReturnState | null = null;
  if (checkoutParam === 'success' || checkoutParam === 'cancel') {
    checkoutReturn = {
      checkout: checkoutParam,
      sessionId: sessionIdParam,
    };
  } else if (portalParam === 'return') {
    checkoutReturn = { portalReturn: true };
  }

  return { isAuthAction, emailVerifiedReturn, route, checkoutReturn };
}

function AppShell() {
  const initialLocation = parseLocationRouteAndReturn();
  const [isAuthActionRoute, setIsAuthActionRoute] = useState<boolean>(
    initialLocation.isAuthAction
  );
  const [emailVerifiedReturnPending, setEmailVerifiedReturnPending] =
    useState<boolean>(initialLocation.emailVerifiedReturn);
  const [verificationSuccessBanner, setVerificationSuccessBanner] = useState<{
    message: string;
    resumingProduct?: StripeProductChoice | null;
    error?: string | null;
  } | null>(null);
  const [route, setRoute] = useState<AppRoute>(initialLocation.route);
  const [checkoutReturn, setCheckoutReturn] =
    useState<CheckoutReturnState | null>(initialLocation.checkoutReturn);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(loadSidebarCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authContextMessage, setAuthContextMessage] = useState<string | null>(null);
  const handledVerifiedReturnRef = useRef(false);

  const {
    user,
    authReady,
    emailVerified,
    cloudProfile,
    entitlements,
    refreshAuthUser,
  } = useAuth();

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const openAuthModal = (
    mode: 'login' | 'register' = 'login',
    contextMessage?: string
  ) => {
    setAuthModalMode(mode);
    setAuthContextMessage(contextMessage ?? null);
    setMobileMenuOpen(false);
    setAuthModalOpen(true);
  };

  const handleRequireAuthForProduct = (product?: StripeProductChoice) => {
    if (product) {
      savePendingCheckoutIntent(product);
    }
    const contextMessage =
      product === 'premium'
        ? 'Inicia sesión o crea tu cuenta gratuita para contratar FinanTool Premium (7,99 €/mes).'
        : product === 'kit'
          ? 'Inicia sesión o crea tu cuenta gratuita para comprar el Kit de Compra (29 € pago único).'
          : 'Inicia sesión o crea tu cuenta gratuita para continuar con Stripe Checkout.';
    openAuthModal('login', contextMessage);
  };

  const {
    state,
    updateMortgage,
    updatePurchaseCosts,
    updateSavings,
    setOnboardingState,
    resetSection,
  } = useFinanToolState();

  const canSyncCloudScenarios =
    emailVerified && canAccessFeature(entitlements, 'cloud_sync');

  const {
    scenarios,
    comparedScenarios,
    syncStatus,
    syncError,
    addScenario,
    importFromMortgageInputs,
    updateScenario,
    toggleComparator,
    deleteScenario,
    resetScenarios,
  } = useScenariosStore(user, authReady, canSyncCloudScenarios);

  // Dynamic SEO metadata, canonical URL, OpenGraph/Twitter tags, and BreadcrumbList JSON-LD per route
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const meta = ROUTE_SEO_META[route] ?? ROUTE_SEO_META.inicio;
    const origin = window.location.origin;
    const canonicalUrl = getCanonicalUrlForRoute(route, origin);

    document.title = meta.title;

    const upsertMeta = (
      selector: string,
      attrName: 'name' | 'property',
      attrValue: string,
      content: string
    ) => {
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    upsertMeta('meta[name="description"]', 'name', 'description', meta.description);
    upsertMeta('meta[property="og:title"]', 'property', 'og:title', meta.title);
    upsertMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
    upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    const breadcrumbScriptId = 'finantool-breadcrumb-jsonld';
    let breadcrumbScript = document.getElementById(breadcrumbScriptId) as HTMLScriptElement | null;
    if (!breadcrumbScript) {
      breadcrumbScript = document.createElement('script');
      breadcrumbScript.id = breadcrumbScriptId;
      breadcrumbScript.type = 'application/ld+json';
      document.head.appendChild(breadcrumbScript);
    }
    breadcrumbScript.textContent = JSON.stringify(buildBreadcrumbJsonLd(route, origin));
  }, [route]);

  useEffect(() => {
    const syncLocation = () => {
      const parsed = parseLocationRouteAndReturn();
      setIsAuthActionRoute(parsed.isAuthAction);
      setRoute(parsed.route);
      if (parsed.checkoutReturn) {
        setCheckoutReturn(parsed.checkoutReturn);
      }
    };
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, []);

  // Process return from email verification (?emailVerified=1): reload user, renew ID token,
  // show confirmation message, and auto-continue pending Stripe checkout if present.
  useEffect(() => {
    if (
      isAuthActionRoute ||
      !emailVerifiedReturnPending ||
      !authReady ||
      handledVerifiedReturnRef.current
    ) {
      return;
    }
    handledVerifiedReturnRef.current = true;
    setEmailVerifiedReturnPending(false);

    if (typeof window !== 'undefined') {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete(EMAIL_VERIFIED_QUERY_PARAM);
        const cleanSearch = cleanUrl.searchParams.toString();
        const nextUrl = `${cleanUrl.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${cleanUrl.hash}`;
        window.history.replaceState(null, '', nextUrl);
      } catch {
        // Ignore URL rewrite errors
      }
    }

    void (async () => {
      if (!user) {
        setVerificationSuccessBanner({
          message:
            'Tu correo electrónico ha sido verificado correctamente. Inicia sesión para continuar en FinanTool.',
        });
        return;
      }

      let reloadedUser = user;
      try {
        const refreshed = await refreshAuthUser();
        if (refreshed) {
          reloadedUser = refreshed;
        }
      } catch {
        // Continue with current state if refresh fails transiently
      }

      if (!reloadedUser.emailVerified) {
        return;
      }

      const pendingIntent = peekPendingCheckoutIntent();
      if (pendingIntent) {
        consumePendingCheckoutIntent();
        setRoute('precios');
        setVerificationSuccessBanner({
          message:
            'Correo verificado correctamente. Continuando automáticamente con tu contratación en Stripe...',
          resumingProduct: pendingIntent.product,
        });
        try {
          await startStripeCheckout(reloadedUser, pendingIntent.product);
        } catch (err) {
          const msg =
            err instanceof BillingApiError
              ? err.message
              : 'Tu correo ya está verificado. Puedes pulsar en el botón para continuar a Stripe Checkout.';
          setVerificationSuccessBanner({
            message: 'Correo verificado correctamente.',
            resumingProduct: null,
            error: msg,
          });
        }
        return;
      }

      setVerificationSuccessBanner({
        message:
          'Correo verificado correctamente. Tu cuenta ya está activa para pagos en Stripe y sincronización en la nube.',
      });
    })();
  }, [isAuthActionRoute, emailVerifiedReturnPending, authReady, user, refreshAuthUser]);

  const handleReturnFromAuthAction = (redirectUrl: string) => {
    if (typeof window !== 'undefined') {
      try {
        const parsed = new URL(redirectUrl, window.location.origin);
        const targetHash = parsed.hash || '';
        const hasVerifiedFlag =
          parsed.searchParams.get(EMAIL_VERIFIED_QUERY_PARAM) === '1';
        window.history.replaceState(null, '', `/${targetHash}`);
        const normalizedRoute = targetHash
          .replace(/^#/, '')
          .split('?')[0]
          .toLowerCase() as AppRoute;
        if (VALID_ROUTES.has(normalizedRoute)) {
          setRoute(normalizedRoute);
        } else {
          setRoute('inicio');
        }
        handledVerifiedReturnRef.current = false;
        setEmailVerifiedReturnPending(hasVerifiedFlag);
        setIsAuthActionRoute(false);
        return;
      } catch {
        window.location.assign(redirectUrl);
        return;
      }
    }
    setIsAuthActionRoute(false);
  };

  const clearCheckoutReturn = () => {
    setCheckoutReturn(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', getPathForRoute('precios'));
    }
  };

  const navigateTo = (target: AppRoute) => {
    setRoute(target);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const targetPath = getPathForRoute(target);
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.pushState(null, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const mortgageResult = calculateMortgageAffordability(state.mortgage);

  const handleApplyExpenseRateToMortgage = (
    effectivePct: number,
    propertyPrice: number
  ) => {
    updateMortgage({
      estimatedExpenseRate: effectivePct,
      propertyPrice,
    });
  };

  const handleTransferCashNeedToSavings = (cashNeeded: number) => {
    updateSavings({
      targetAmount: Math.max(1000, cashNeeded),
      currentSavings: state.mortgage.availableSavings,
    });
  };

  const handleSyncAllFromCostsAndMortgage = () => {
    const alignedPrice = state.mortgage.propertyPrice;
    const updatedCosts = calculatePurchaseCosts({
      ...state.purchaseCosts,
      propertyPrice: alignedPrice,
    });
    const alignedExpenseRate = Number(
      updatedCosts.effectiveCostPercentage.toFixed(2)
    );
    const updatedMortgage = calculateMortgageAffordability({
      ...state.mortgage,
      estimatedExpenseRate: alignedExpenseRate,
    });
    updatePurchaseCosts({ propertyPrice: alignedPrice });
    updateMortgage({ estimatedExpenseRate: alignedExpenseRate });
    updateSavings({
      currentSavings: state.mortgage.availableSavings,
      targetAmount: Math.max(1000, Math.round(updatedMortgage.totalCashNeeded)),
    });
  };

  const handleDownloadPdf = () => {
    generateFinancialReportPdf(state);
  };

  const handleLoadScenarioIntoMortgage = (input: PropertyScenarioInput) => {
    const rawPct =
      input.propertyPrice > 0
        ? ((input.propertyPrice - input.downPaymentAvailable) /
            input.propertyPrice) *
          100
        : state.mortgage.financingPercentage;
    const financingPct = Math.max(
      1,
      Math.min(100, Number(rawPct.toFixed(2)))
    );

    updateMortgage({
      propertyPrice: input.propertyPrice,
      financingPercentage: financingPct,
      estimatedExpenseRate: input.expenseRatePercent,
      annualInterestRate: input.annualInterestRate,
      durationYears: input.durationYears,
    });
  };

  const showPdfInTopBar =
    route === 'hipoteca' ||
    route === 'gastos' ||
    route === 'ahorro' ||
    route === 'resumen';

  const currentRouteMeta = ROUTE_TITLES[route] ?? ROUTE_TITLES.inicio;
  const userFirstName = (
    cloudProfile?.displayName ||
    user?.displayName ||
    ''
  )
    .trim()
    .split(/\s+/)[0];

  if (isAuthActionRoute) {
    return <AuthActionPage onReturnToApp={handleReturnFromAuthAction} />;
  }

  const isPublicLanding = route === 'inicio';

  return (
    <div className="min-h-screen flex bg-[#FAFBFC] text-[#0A1628]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#0A1628] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Saltar al contenido principal
      </a>

      <AppSidebar
        activeRoute={route}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        hideDesktopSidebar={isPublicLanding}
        onToggleCollapse={toggleSidebarCollapsed}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={navigateTo}
        user={user}
        cloudProfile={cloudProfile}
        entitlements={entitlements}
        onOpenAuth={openAuthModal}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {isPublicLanding ? (
          /* Clean 3-zone SaaS marketing navbar (FinFlow / Wise style) */
          <header className="sticky top-0 z-30 h-16 border-b border-[#EAECEF] bg-white/95 backdrop-blur-sm">
            <div className="h-full mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Abrir menú de navegación"
                  aria-expanded={mobileMenuOpen}
                  className="lg:hidden inline-flex items-center justify-center rounded-lg border border-[#D5DAE2] bg-white p-2 text-[#0A1628] hover:bg-[#F4F6F8] shrink-0 min-h-[38px] min-w-[38px] transition-colors"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <a
                  href={getPathForRoute('inicio')}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo('inicio');
                  }}
                  className="flex items-center shrink-0"
                >
                  <BrandMark size="md" showWordmark />
                </a>
              </div>

              <nav
                aria-label="Navegación principal"
                className="hidden lg:flex items-center gap-1 rounded-xl border border-[#EAECEF] bg-[#FAFBFC] p-1"
              >
                {(
                  [
                    { route: 'hipoteca', label: 'Calculadoras' },
                    { route: 'resumen', label: 'Centro de control' },
                    { route: 'precios', label: 'Precios' },
                    { route: 'guias', label: 'Guías' },
                  ] as const
                ).map((navItem) => (
                  <a
                    key={navItem.route}
                    href={getPathForRoute(navItem.route)}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(navItem.route);
                    }}
                    className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-[#475467] hover:bg-white hover:text-[#0A1628] transition-colors whitespace-nowrap"
                  >
                    {navItem.label}
                  </a>
                ))}
              </nav>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  data-testid="header-auth-button"
                  className="ft-btn-secondary px-3.5 py-2 text-xs min-h-[38px]"
                >
                  <UserIcon className="h-3.5 w-3.5 text-[#0A7B59] shrink-0" />
                  {user ? (
                    <span className="max-w-[120px] truncate">{userFirstName || 'Mi cuenta'}</span>
                  ) : (
                    <span>Iniciar sesión</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('resumen')}
                  className="hidden sm:inline-flex ft-btn-primary px-4 py-2 text-xs min-h-[38px]"
                >
                  Empezar gratis
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </header>
        ) : (
          /* Compact contextual workspace top bar */
          <header className="sticky top-0 z-30 h-14 border-b border-[#EAECEF] bg-white/95 backdrop-blur-sm">
            <div className="h-full mx-auto max-w-6xl px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Abrir menú de navegación"
                  aria-expanded={mobileMenuOpen}
                  className="lg:hidden inline-flex items-center justify-center rounded-lg border border-[#D5DAE2] bg-white p-2 text-[#0A1628] hover:bg-[#F4F6F8] shrink-0 min-h-[38px] min-w-[38px] transition-colors"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <a
                  href={getPathForRoute('inicio')}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo('inicio');
                  }}
                  className="lg:hidden flex items-center shrink-0"
                >
                  <BrandMark size="sm" showWordmark />
                </a>
                <div className="hidden lg:flex items-center gap-2 text-xs text-[#667085] min-w-0">
                  <span className="truncate whitespace-nowrap">{currentRouteMeta.section}</span>
                  {currentRouteMeta.title !== currentRouteMeta.section && (
                    <>
                      <span aria-hidden="true" className="text-[#D5DAE2]">/</span>
                      <span className="font-medium text-[#0A1628] truncate whitespace-nowrap">
                        {currentRouteMeta.title}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                {showPdfInTopBar && (
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="ft-btn-secondary px-2.5 sm:px-3 py-1.5 text-xs min-h-[36px]"
                  >
                    <FileDown className="h-3.5 w-3.5 text-[#0A7B59] shrink-0" />
                    <span className="hidden sm:inline">Descargar PDF</span>
                    <span className="sm:hidden">PDF</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  data-testid="header-auth-button"
                  className="ft-btn-secondary px-2.5 sm:px-3 py-1.5 text-xs min-h-[36px]"
                >
                  <UserIcon className="h-3.5 w-3.5 text-[#0A7B59] shrink-0" />
                  {user ? (
                    <span className="max-w-[100px] sm:max-w-[120px] truncate">{userFirstName || 'Mi cuenta'}</span>
                  ) : (
                    <>
                      <span className="hidden sm:inline">Iniciar sesión</span>
                      <span className="sm:hidden">Entrar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </header>
        )}

        {/* Main workspace content */}
        <main id="main-content" className="flex-1">
          {verificationSuccessBanner && (
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-4">
              <StatusBanner
                tone={verificationSuccessBanner.resumingProduct ? 'loading' : 'success'}
                title={verificationSuccessBanner.message}
                onDismiss={() => setVerificationSuccessBanner(null)}
                dismissLabel="Cerrar aviso de verificación"
                action={
                  !user ? (
                    <button
                      type="button"
                      onClick={() => openAuthModal('login')}
                      className="ft-btn-primary px-3 py-1.5 text-xs"
                    >
                      Iniciar sesión
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : undefined
                }
              >
                {verificationSuccessBanner.error ? (
                  <p className="text-xs text-[#B54708]">{verificationSuccessBanner.error}</p>
                ) : null}
              </StatusBanner>
            </div>
          )}
          {route === 'inicio' && (
            <HomePage
              state={state}
              scenarios={scenarios}
              onNavigate={navigateTo}
              onUpdateMortgage={updateMortgage}
              onUpdatePurchaseCosts={updatePurchaseCosts}
              onUpdateSavings={updateSavings}
              onSetOnboarding={setOnboardingState}
              onLoadScenario={handleLoadScenarioIntoMortgage}
              onDownloadPdf={handleDownloadPdf}
              user={user}
              onOpenAuth={openAuthModal}
            />
          )}
          {route === 'finanzas' && (
            <PremiumFinancePage
              onNavigate={navigateTo}
              onOpenAuth={openAuthModal}
              onRequireAuth={handleRequireAuthForProduct}
            />
          )}
          {route === 'plan' && (
            <PurchasePlanPage
              finanToolState={state}
              onNavigate={navigateTo}
              onOpenAuth={openAuthModal}
            />
          )}
          {route === 'resumen' && (
            <SummaryDashboardPage
              state={state}
              scenariosCount={scenarios.length}
              onNavigate={navigateTo}
              onSyncAllFromCostsAndMortgage={handleSyncAllFromCostsAndMortgage}
              onDownloadPdf={handleDownloadPdf}
              onOpenAuth={openAuthModal}
            />
          )}
          {route === 'analisis' && (
            <AnalysisPage state={state} onNavigate={navigateTo} />
          )}
          {route === 'asistente' && (
            <AssistantPage
              state={state}
              onNavigate={navigateTo}
              onOpenAuth={openAuthModal}
            />
          )}
          {route === 'informes' && (
            <ReportsPage
              state={state}
              scenarios={scenarios}
              comparedScenarios={comparedScenarios}
              onDownloadBasicPdf={handleDownloadPdf}
              onNavigate={navigateTo}
            />
          )}
          {route === 'hipoteca' && (
            <MortgageCalculatorPage
              inputs={state.mortgage}
              onChange={updateMortgage}
              onReset={() => resetSection('mortgage')}
              onNavigate={navigateTo}
              onTransferCashNeedToSavings={handleTransferCashNeedToSavings}
            />
          )}
          {route === 'gastos' && (
            <PurchaseCostsPage
              inputs={state.purchaseCosts}
              onChange={updatePurchaseCosts}
              onReset={() => resetSection('purchaseCosts')}
              onApplyExpenseRateToMortgage={handleApplyExpenseRateToMortgage}
              onNavigate={navigateTo}
              mortgagePropertyPrice={state.mortgage.propertyPrice}
            />
          )}
          {route === 'ahorro' && (
            <SavingsSimulatorPage
              inputs={state.savings}
              onChange={updateSavings}
              onReset={() => resetSection('savings')}
              mortgageCashNeeded={mortgageResult.totalCashNeeded}
              onNavigate={navigateTo}
            />
          )}
          {route === 'comparador' &&
            (canAccessFeature(entitlements, 'property_comparator') ? (
              <ComparatorPage
                scenarios={scenarios}
                comparedScenarios={comparedScenarios}
                mortgageInputs={state.mortgage}
                onAddScenario={addScenario}
                onImportFromMortgage={importFromMortgageInputs}
                onUpdateScenario={updateScenario}
                onToggleComparator={toggleComparator}
                onDeleteScenario={deleteScenario}
                onResetScenarios={resetScenarios}
                onLoadIntoMortgage={handleLoadScenarioIntoMortgage}
                onNavigate={navigateTo}
                canExportCsv={canAccessFeature(entitlements, 'csv_export')}
                canManageHistory={canAccessFeature(entitlements, 'scenario_history')}
                syncStatus={syncStatus}
                syncError={syncError}
                onOpenAuth={() => openAuthModal('login')}
              />
            ) : (
              <FeaturePaywall
                feature="comparator"
                onNavigate={navigateTo}
                onOpenAuth={openAuthModal}
              />
            ))}
          {route === 'kit' &&
            (canAccessFeature(entitlements, 'homebuyer_kit') ? (
              <HomebuyerKitPage
                state={state}
                comparedScenarios={comparedScenarios}
                onNavigate={navigateTo}
                user={user}
                authReady={authReady}
                hasKitEntitlement
                onOpenAuth={() => openAuthModal('login')}
              />
            ) : (
              <FeaturePaywall
                feature="kit"
                onNavigate={navigateTo}
                onOpenAuth={openAuthModal}
              />
            ))}
          {route === 'precios' && (
            <PricingPage
              onNavigate={navigateTo}
              onOpenAuth={openAuthModal}
              onRequireAuth={handleRequireAuthForProduct}
              checkoutReturn={checkoutReturn}
              onClearCheckoutReturn={clearCheckoutReturn}
            />
          )}
          {route === 'guias' && (
            <GuidesPage onNavigate={navigateTo} />
          )}
          {route === 'privacidad' && (
            <PrivacyPolicyPage onNavigate={navigateTo} />
          )}
          {route === 'terminos' && <TermsOfUsePage onNavigate={navigateTo} />}
          {route === 'aviso-legal' && (
            <AvisoLegalPage onNavigate={navigateTo} />
          )}
        </main>

        {/* Structured, trustworthy Spanish fintech footer */}
        <footer className="border-t border-[#E4E7EC] bg-white mt-auto">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
              <div className="space-y-3 sm:col-span-2 lg:col-span-1">
                <BrandMark size="sm" showWordmark />
                <p className="text-[#667085] leading-relaxed">
                  Planificación financiera e hipotecaria independiente para compradores de vivienda
                  en España. Simulaciones en euros con supuestos editables.
                </p>
              </div>

              <div className="space-y-2.5">
                <h2 className="font-semibold text-[#0C192C]">Calculadoras gratuitas</h2>
                <ul className="space-y-1.5 text-[#475467]">
                  <li>
                    <a
                      href={getPathForRoute('hipoteca')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('hipoteca');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Calculadora de hipoteca
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('gastos')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('gastos');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Gastos de compra (ITP, IVA y AJD)
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('ahorro')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('ahorro');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Simulador de ahorro para la entrada
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('resumen')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('resumen');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Resumen financiero e informe PDF
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <h2 className="font-semibold text-[#0C192C]">Suites y planes</h2>
                <ul className="space-y-1.5 text-[#475467]">
                  <li>
                    <a
                      href={getPathForRoute('precios')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('precios');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Planes y precios (Stripe)
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('finanzas')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('finanzas');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Suite Finanzas Premium (7,99 €/mes)
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('comparador')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('comparador');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Comparador de viviendas
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('kit')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('kit');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Homebuyer Kit (29 € pago único)
                    </a>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <h2 className="font-semibold text-[#0C192C]">Legal y transparencia</h2>
                <ul className="space-y-1.5 text-[#475467]">
                  <li>
                    <a
                      href={getPathForRoute('aviso-legal')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('aviso-legal');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Aviso legal y cookies técnicas
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('privacidad')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('privacidad');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Política de privacidad (RGPD)
                    </a>
                  </li>
                  <li>
                    <a
                      href={getPathForRoute('terminos')}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo('terminos');
                      }}
                      className="hover:text-[#0C7A59] transition-colors"
                    >
                      Términos de uso y facturación
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="border-t border-[#EAECF0] pt-5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-[#667085]">
              <p className="max-w-3xl leading-relaxed">
                Simulaciones orientativas basadas en los datos y supuestos configurados por el
                usuario. FinanTool no es una entidad bancaria ni constituye asesoramiento
                financiero, fiscal o jurídico vinculante. Sin cookies publicitarias ni venta de
                datos.
              </p>
              <span className="text-[#98A2B3] whitespace-nowrap shrink-0">
                © {new Date().getFullYear()} FinanTool · España
              </span>
            </div>
          </div>
        </footer>
      </div>

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthContextMessage(null);
        }}
        initialMode={authModalMode}
        contextMessage={authContextMessage}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
