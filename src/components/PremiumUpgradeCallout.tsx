import React from 'react';
import { ArrowRight } from 'lucide-react';
import { AppRoute } from '../utils/finance';
import { useAuth } from '../contexts/AuthContext';

interface PremiumUpgradeCalloutProps {
  onNavigate: (route: AppRoute) => void;
  contextLabel?: string;
}

export const PremiumUpgradeCallout: React.FC<PremiumUpgradeCalloutProps> = ({
  onNavigate,
  contextLabel = '¿Comparando varias viviendas o escenarios de tipo fijo y mixto?',
}) => {
  const { entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';

  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1 max-w-2xl">
        <p className="text-xs font-medium text-[#0E7C5B]">
          {isPremium
            ? 'FinanTool Premium · Activo en tu cuenta'
            : 'FinanTool Premium · 7,99 €/mes'}
        </p>
        <h3 className="font-display text-sm sm:text-base font-semibold text-[#0B1B32]">
          {contextLabel}
        </h3>
        <p className="text-xs text-slate-600 leading-relaxed">
          Guarda y compara hasta 5 pisos en paralelo, conserva tu historial sincronizado en la nube
          y exporta tus escenarios en CSV compatible con Excel sin interrumpir tus cálculos gratuitos.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('comparador')}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors whitespace-nowrap min-h-[40px]"
        >
          {isPremium ? 'Abrir comparador' : 'Ver comparador Premium'}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('precios')}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-100 transition-colors whitespace-nowrap min-h-[40px]"
        >
          Ver planes
        </button>
      </div>
    </aside>
  );
};
