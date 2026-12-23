import React from 'react';
import {
  BadgeCheck,
  Calculator,
  FileText,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { AppRoute } from '../utils/finance';
import {
  PricingSection,
  type CheckoutReturnState,
} from '../components/PricingSection';
import { useAuth } from '../contexts/AuthContext';
import { type StripeProductChoice } from '../lib/billingApi';

interface PricingPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth?: (mode?: 'login' | 'register', contextMessage?: string) => void;
  onRequireAuth?: (product?: StripeProductChoice) => void;
  checkoutReturn?: CheckoutReturnState | null;
  onClearCheckoutReturn?: () => void;
}

const PLAN_SUMMARY_GUIDE = [
  {
    name: 'Gratis · 0 €',
    icon: Calculator,
    tileClass: 'ft-icon-tile-sky',
    includes: 'Calculadoras de hipoteca, gastos CC.AA. y ahorro, más PDF básico.',
    audience: 'Quien empieza a explorar.',
    solves: 'Saber qué vivienda puedes permitirte.',
    route: 'hipoteca' as AppRoute,
  },
  {
    name: 'FinanTool Premium · 7,99 €/mes',
    icon: BadgeCheck,
    tileClass: 'ft-icon-tile-mint',
    includes: 'Mi plan en la nube, comparador de 5 viviendas, análisis avanzado y Asistente IA.',
    audience: 'Quien ahorra o compara opciones.',
    solves: 'Organizar la compra y decidir con claridad.',
    route: 'finanzas' as AppRoute,
  },
  {
    name: 'Homebuyer Kit · 29 € único',
    icon: FileText,
    tileClass: 'ft-icon-tile-amber',
    includes: 'Checklist de 9 etapas, revisión de arras/FEIN, ofertas bancarias e informe completo.',
    audience: 'Quien está listo para ofertar o firmar.',
    solves: 'Preparar y gestionar el proceso sin olvidos.',
    route: 'kit' as AppRoute,
  },
];

export const PricingPage: React.FC<PricingPageProps> = ({
  onNavigate,
  onOpenAuth,
  onRequireAuth,
  checkoutReturn = null,
  onClearCheckoutReturn,
}) => {
  const { user, entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const activePlanSummary =
    isPremium && hasKit
      ? 'Premium activo + Homebuyer Kit'
      : isPremium
        ? 'FinanTool Premium activo'
        : hasKit
          ? 'Homebuyer Kit adquirido'
          : 'Plan Gratis';

  return (
    <div className="space-y-14 pb-20">
      <section className="ft-hero-horizon relative overflow-hidden pt-10 sm:pt-14 pb-12">
        <div className="ft-grid-texture pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="relative mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 text-center space-y-4">
          <p className="text-xs font-semibold text-[#0B7C57]">
            Planes y precios
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#0F172A] leading-[1.06] text-balance">
            Precios simples para cada etapa
          </h1>
          <p className="mx-auto max-w-xl text-sm sm:text-base text-[#52606D] leading-relaxed">
            Calcula gratis sin registro. Añade Premium si comparas viviendas o el Kit si vas a firmar.
          </p>
          {user && (
            <p className="inline-flex items-center gap-2 text-xs text-[#334155]">
              <ShieldCheck className="h-4 w-4 text-[#0D9468]" />
              Tu cuenta actual:{' '}
              <strong className="font-semibold text-[#0F172A]">{activePlanSummary}</strong>
            </p>
          )}
        </div>
      </section>

      <div className="-mt-10 relative">
        <PricingSection
          hideHeading
          onNavigate={onNavigate}
          onOpenAuth={onOpenAuth}
          onRequireAuth={onRequireAuth}
          checkoutReturn={checkoutReturn}
          onClearCheckoutReturn={onClearCheckoutReturn}
        />
      </div>

      {/* Guía visual concisa en 3 filas */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-5">
        <h2 className="font-display text-xl font-bold text-[#0F172A]">
          ¿Cuál te conviene?
        </h2>

        <div className="overflow-x-auto rounded-2xl border border-[#E6ECE9] bg-white shadow-[0_14px_34px_-24px_rgba(11,27,43,0.12)]">
          <table className="ft-ledger-table">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Qué incluye</th>
                <th>Para quién es</th>
                <th>Qué problema resuelve</th>
              </tr>
            </thead>
            <tbody>
              {PLAN_SUMMARY_GUIDE.map((item) => {
                const Icon = item.icon;
                return (
                  <tr key={item.name}>
                    <td className="font-semibold text-[#0F172A] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2.5">
                        <span className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${item.tileClass}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        {item.name}
                      </span>
                    </td>
                    <td className="text-[#475569]">{item.includes}</td>
                    <td className="text-[#475569] whitespace-nowrap">{item.audience}</td>
                    <td className="text-[#0F172A] font-medium">{item.solves}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="ft-navy-card px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="h-10 w-10 rounded-xl bg-[#34D399]/18 border border-[#34D399]/25 flex items-center justify-center shrink-0">
              <Lock className="h-5 w-5 text-[#34D399]" />
            </span>
            <div>
              <p className="font-display text-sm font-bold text-white">
                Pago seguro procesado por Stripe
              </p>
              <p className="text-xs text-white/70">
                Sin permanencia: cancelas en 1 clic desde tu cuenta. Premium y Homebuyer Kit son independientes.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs text-white/75 whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#34D399]" />
              Cifrado SSL
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
