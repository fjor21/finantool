/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { FileDown, Menu, User as UserIcon } from 'lucide-react';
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
import { type CheckoutReturnState } from './components/PricingSection';
import { type StripeProductChoice } from './lib/billingApi';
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

const SIDEBAR_STORAGE_KEY = 'finantool_sidebar_collapsed_v1';

const VALID_ROUTES = new Set<AppRoute>([
  'inicio',
  'finanzas',
  'plan',
  'resumen',
  'hipoteca',
  'gastos',
  'ahorro',
  'comparador',
  'kit',
  'precios',
  'privacidad',
  'terminos',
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
  route: AppRoute;
  checkoutReturn: CheckoutReturnState | null;
} {
  if (typeof window === 'undefined') {
    return { route: 'inicio', checkoutReturn: null };
  }

  const rawHash = window.location.hash.replace(/^#/, '');
  const [hashPathPart, hashQueryPart] = rawHash.split('?');
  const normalizedRoute = (hashPathPart || '').toLowerCase() as AppRoute;
  const route: AppRoute = VALID_ROUTES.has(normalizedRoute)
    ? normalizedRoute
    : 'inicio';

  const params = new URLSearchParams(
    hashQueryPart || window.location.search.replace(/^\?/, '')
  );
  const checkoutParam = params.get('checkout');
  const sessionIdParam = params.get('session_id');
  const portalParam = params.get('portal');

  let checkoutReturn: CheckoutReturnState | null = null;
  if (checkoutParam === 'success' || checkoutParam === 'cancel') {
    checkoutReturn = {
      checkout: checkoutParam,
      sessionId: sessionIdParam,
    };
  } else if (portalParam === 'return') {
    checkoutReturn = { portalReturn: true };
  }

  return { route, checkoutReturn };
}

function AppShell() {
  const initialLocation = parseLocationRouteAndReturn();
  const [route, setRoute] = useState<AppRoute>(initialLocation.route);
  const [checkoutReturn, setCheckoutReturn] =
    useState<CheckoutReturnState | null>(initialLocation.checkoutReturn);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(loadSidebarCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authContextMessage, setAuthContextMessage] = useState<string | null>(null);

  const { user, authReady, emailVerified, cloudProfile, entitlements } = useAuth();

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

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    let ogUrlMeta = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrlMeta) {
      ogUrlMeta = document.createElement('meta');
      ogUrlMeta.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrlMeta);
    }
    ogUrlMeta.setAttribute('content', canonicalUrl);
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseLocationRouteAndReturn();
      setRoute(parsed.route);
      if (parsed.checkoutReturn) {
        setCheckoutReturn(parsed.checkoutReturn);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const clearCheckoutReturn = () => {
    setCheckoutReturn(null);
    if (typeof window !== 'undefined') {
      window.location.hash = 'precios';
    }
  };

  const navigateTo = (target: AppRoute) => {
    setRoute(target);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      window.location.hash = target;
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

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0B1B32]">
      <AppSidebar
        activeRoute={route}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={toggleSidebarCollapsed}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={navigateTo}
        user={user}
        cloudProfile={cloudProfile}
        entitlements={entitlements}
        onOpenAuth={openAuthModal}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Compact contextual SaaS top bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="h-full mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú de navegación"
                aria-expanded={mobileMenuOpen}
                className="lg:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-[#0B1B32] hover:bg-slate-50 shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>
              <a
                href="#inicio"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('inicio');
                }}
                className="lg:hidden font-display text-base font-bold tracking-tight text-[#0B1B32] whitespace-nowrap shrink-0"
              >
                FinanTool
              </a>
              <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <span className="truncate">{currentRouteMeta.section}</span>
                {currentRouteMeta.title !== currentRouteMeta.section && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">/</span>
                    <span className="font-medium text-[#0B1B32] truncate">
                      {currentRouteMeta.title}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {showPdfInTopBar && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[34px]"
                >
                  <FileDown className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
                  <span className="hidden sm:inline">Descargar PDF</span>
                  <span className="sm:hidden">PDF</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openAuthModal('login')}
                data-testid="header-auth-button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[34px]"
              >
                <UserIcon className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
                {user ? (
                  <span>{userFirstName || 'Mi cuenta'}</span>
                ) : (
                  <span>Iniciar sesión</span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main workspace content */}
        <main className="flex-1">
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
              onNavigate={navigateTo}
              onSyncAllFromCostsAndMortgage={handleSyncAllFromCostsAndMortgage}
              onDownloadPdf={handleDownloadPdf}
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
          {route === 'privacidad' && (
            <PrivacyPolicyPage onNavigate={navigateTo} />
          )}
          {route === 'terminos' && <TermsOfUsePage onNavigate={navigateTo} />}
        </main>

        {/* Quiet, sober legal footer */}
        <footer className="border-t border-slate-200 bg-white mt-auto">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs text-slate-500">
            <p className="max-w-2xl leading-relaxed">
              Simulaciones orientativas basadas en los datos y supuestos configurados por el usuario.
              No constituye asesoramiento financiero, fiscal ni oferta hipotecaria vinculante.
            </p>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <a
                href="#privacidad"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('privacidad');
                }}
                className="hover:text-[#0B1B32] whitespace-nowrap"
              >
                Privacidad
              </a>
              <a
                href="#terminos"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('terminos');
                }}
                className="hover:text-[#0B1B32] whitespace-nowrap"
              >
                Términos
              </a>
              <span className="text-slate-400 whitespace-nowrap">
                © {new Date().getFullYear()} FinanTool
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
