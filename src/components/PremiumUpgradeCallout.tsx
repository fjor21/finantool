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
  contextLabel = '¿Comparando varias viviendas o preparando tu oferta hipotecaria?',
}) => {
  const { entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  return (
    <aside className="ft-panel bg-[#FAFBFC] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1 max-w-2xl">
        <p className="ft-kicker">
          {isPremium
            ? 'FinanTool Premium · Activo en tu cuenta'
            : 'Herramientas avanzadas · Premium (7,99 €/mes) y Homebuyer Kit (29 €)'}
        </p>
        <h3 className="font-display text-sm sm:text-base font-semibold text-[#0A1628]">
          {contextLabel}
        </h3>
        <p className="text-xs text-[#596579] leading-relaxed">
          Con <strong className="text-[#0A1628]">FinanTool Premium</strong> comparas hasta 5 pisos en
          paralelo, proyectas tu patrimonio a 20 años y usas el Asistente IA. Con el{' '}
          <strong className="text-[#0A1628]">Homebuyer Kit</strong> (pago único) analizas ofertas
          bancarias, pruebas estrés de tipos, revisas arras/FEIN y descargas un Informe PDF de 10
          secciones.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate(hasKit ? 'kit' : 'precios')}
          className="ft-btn-primary px-4 py-2.5 text-xs whitespace-nowrap min-h-[38px]"
        >
          {hasKit ? 'Abrir Homebuyer Kit' : 'Comparar planes'}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate(isPremium ? 'finanzas' : 'kit')}
          className="ft-btn-secondary px-4 py-2.5 text-xs whitespace-nowrap min-h-[38px]"
        >
          {isPremium ? 'Ir a Finanzas Premium' : 'Ver Homebuyer Kit'}
        </button>
      </div>
    </aside>
  );
};
