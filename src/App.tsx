/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import {
  AppRoute,
  calculateMortgageAffordability,
  calculatePurchaseCosts,
} from './utils/finance';
import { generateFinancialReportPdf } from './utils/pdfReport';
import { useFinanToolState } from './hooks/useFinanToolState';
import { CalculatorWorkspaceBar } from './components/CalculatorWorkspaceBar';
import { HomePage } from './pages/HomePage';
import { MortgageCalculatorPage } from './pages/MortgageCalculatorPage';
import { PurchaseCostsPage } from './pages/PurchaseCostsPage';
import { SavingsSimulatorPage } from './pages/SavingsSimulatorPage';
import { SummaryDashboardPage } from './pages/SummaryDashboardPage';
import { PricingPage } from './pages/PricingPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfUsePage } from './pages/TermsOfUsePage';

const NAV_ITEMS: { route: AppRoute; label: string }[] = [
  { route: 'inicio', label: 'Inicio' },
  { route: 'hipoteca', label: 'Hipoteca' },
  { route: 'gastos', label: 'Gastos' },
  { route: 'ahorro', label: 'Ahorro' },
  { route: 'precios', label: 'Precios' },
];

function routeFromHash(): AppRoute {
  if (typeof window === 'undefined') return 'inicio';
  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (
    hash === 'inicio' ||
    hash === 'resumen' ||
    hash === 'hipoteca' ||
    hash === 'gastos' ||
    hash === 'ahorro' ||
    hash === 'precios' ||
    hash === 'privacidad' ||
    hash === 'terminos'
  ) {
    return hash;
  }
  return 'inicio';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(routeFromHash);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    state,
    updateMortgage,
    updatePurchaseCosts,
    updateSavings,
    setOnboardingState,
    resetSection,
  } = useFinanToolState();

  useEffect(() => {
    const onHashChange = () => {
      setRoute(routeFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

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

  const isWorkspaceRoute =
    route === 'hipoteca' ||
    route === 'gastos' ||
    route === 'ahorro' ||
    route === 'resumen';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0B1B32]">
      {/* Barra superior (Top Bar Contract: 3 zonas con gap-8, 1 fila limpia) */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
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
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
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

          {/* Zona 3: 1 acción primaria (y botón menú móvil en pantallas pequeñas) */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('hipoteca')}
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap shrink-0"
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
                onClick={() => navigateTo('resumen')}
                className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-semibold text-[#0B1B32]"
              >
                Resumen unificado e informe
              </button>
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
        {route === 'precios' && <PricingPage onNavigate={navigateTo} />}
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
    </div>
  );
}
