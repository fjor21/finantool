/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Menu, User as UserIcon, X } from 'lucide-react';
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
import { CalculatorWorkspaceBar } from './components/CalculatorWorkspaceBar';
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
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfUsePage } from './pages/TermsOfUsePage';

const NAV_ITEMS: { route: AppRoute; label: string }[] = [
  { route: 'inicio', label: 'Inicio' },
  { route: 'plan', label: 'Mi plan' },
  { route: 'hipoteca', label: 'Hipoteca' },
  { route: 'gastos', label: 'Gastos' },
  { route: 'precios', label: 'Precios' },
];

const VALID_ROUTES = new Set<AppRoute>([
  'inicio',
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authContextMessage, setAuthContextMessage] = useState<string | null>(null);

  const { user, authReady, emailVerified, cloudProfile, entitlements } = useAuth();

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

  const isWorkspaceRoute =
    route === 'plan' ||
    route === 'hipoteca' ||
    route === 'gastos' ||
    route === 'ahorro' ||
    route === 'resumen' ||
    route === 'comparador' ||
    route === 'kit';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0B1B32]">
      {/* Barra superior (Top Bar Contract: 3 zonas, 1 fila limpia en móvil y escritorio) */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-5 lg:gap-8">
          {/* Zona 1: Wordmark limpio en una línea */}
          <a
            href="#inicio"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('inicio');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#0B1B32] whitespace-nowrap shrink-0"
          >
            FinanTool
          </a>

          {/* Zona 2: 5 enlaces de navegación concisos */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-slate-600"
          >
            {NAV_ITEMS.map((item) => {
              const active = route === item.route;
              return (
                <a
                  key={item.route}
                  href={`#${item.route}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(item.route);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#0E7C5B] text-[#0B1B32] font-semibold'
                      : 'border-transparent hover:text-[#0B1B32] hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zona 3: Acceso de cuenta visible siempre y acción primaria */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              data-testid="header-auth-button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <UserIcon className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
              {user ? (
                <>
                  <span>Mi cuenta</span>
                  <span className="hidden lg:inline text-slate-500 font-normal">
                    ·{' '}
                    {(
                      cloudProfile?.displayName ||
                      user.displayName ||
                      ''
                    ).split(' ')[0] || 'Activa'}
                  </span>
                </>
              ) : (
                <span>Iniciar sesión</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('hipoteca')}
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
            >
              Calcular hipoteca
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-[#0B1B32] hover:bg-slate-50"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Menú desplegable móvil */}
        {mobileMenuOpen && (
          <nav
            aria-label="Navegación móvil"
            className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = route === item.route;
              return (
                <a
                  key={item.route}
                  href={`#${item.route}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(item.route);
                  }}
                  className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active
                      ? 'bg-[#0E7C5B]/10 text-[#0E7C5B] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={() => navigateTo('ahorro')}
                className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#0B1B32]"
              >
                Simulador de ahorro
              </button>
              <button
                type="button"
                onClick={() => navigateTo('resumen')}
                className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#0B1B32]"
              >
                Resumen unificado e informe
              </button>
              <button
                type="button"
                onClick={() => navigateTo('comparador')}
                className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#0B1B32]"
              >
                Comparador de viviendas (hasta 5)
              </button>
              <button
                type="button"
                onClick={() => navigateTo('kit')}
                className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#0B1B32]"
              >
                Kit de compra descargable
              </button>
              {user ? (
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#0B1B32]"
                >
                  <UserIcon className="h-3.5 w-3.5 text-[#0E7C5B]" />
                  Mi cuenta y cerrar sesión
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openAuthModal('login')}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-semibold text-[#0B1B32]"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-[#0E7C5B]" />
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal('register')}
                    className="w-full inline-flex items-center justify-center rounded-lg border border-[#0E7C5B] bg-emerald-50/60 px-3 py-2.5 text-xs font-semibold text-[#0E7C5B]"
                  >
                    Crear cuenta
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => navigateTo('hipoteca')}
                className="w-full rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white"
              >
                Calcular hipoteca
              </button>
            </div>
          </nav>
        )}
      </header>

      {isWorkspaceRoute && (
        <CalculatorWorkspaceBar
          activeRoute={route}
          onNavigate={navigateTo}
          onDownloadPdf={handleDownloadPdf}
        />
      )}

      {/* Contenido principal */}
      <main className="flex-1">
        {route === 'inicio' && (
          <HomePage
            state={state}
            onNavigate={navigateTo}
            onUpdateMortgage={updateMortgage}
            onUpdatePurchaseCosts={updatePurchaseCosts}
            onUpdateSavings={updateSavings}
            onSetOnboarding={setOnboardingState}
            user={user}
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

      {/* Pie de página sobrio */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="font-display text-base font-bold text-[#0B1B32]">
              FinanTool
            </span>
            <nav
              aria-label="Enlaces del pie"
              className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600"
            >
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.route}
                  href={`#${item.route}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(item.route);
                  }}
                  className="hover:text-[#0B1B32] whitespace-nowrap"
                >
                  {item.label}
                </a>
              ))}
              <a
                href="#ahorro"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('ahorro');
                }}
                className="hover:text-[#0B1B32] whitespace-nowrap"
              >
                Ahorro
              </a>
              <a
                href="#resumen"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('resumen');
                }}
                className="hover:text-[#0B1B32] whitespace-nowrap"
              >
                Resumen
              </a>
              <a
                href="#comparador"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('comparador');
                }}
                className="hover:text-[#0B1B32] whitespace-nowrap"
              >
                Comparador
              </a>
              <a
                href="#kit"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('kit');
                }}
                className="hover:text-[#0B1B32] whitespace-nowrap"
              >
                Kit de compra
              </a>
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
            </nav>
          </div>
          <div className="border-t border-slate-100 pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
            <p className="max-w-3xl leading-relaxed">
              Aviso informativo: FinanTool realiza simulaciones orientativas basadas en los datos
              y supuestos introducidos por el usuario. No constituye asesoramiento fiscal, legal ni
              una oferta hipotecaria vinculante. Verifica siempre tipos impositivos y condiciones
              finales con tu notaría o entidad financiera.
            </p>
            <p className="whitespace-nowrap shrink-0">
              © {new Date().getFullYear()} FinanTool
            </p>
          </div>
        </div>
      </footer>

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
