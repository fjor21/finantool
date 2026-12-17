import React from 'react';
import { FileDown } from 'lucide-react';
import { AppRoute } from '../utils/finance';

interface CalculatorWorkspaceBarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onDownloadPdf: () => void;
}

const WORKSPACE_STEPS: { route: AppRoute; step: string; label: string }[] = [
  { route: 'plan', step: '00.', label: 'Mi plan' },
  { route: 'hipoteca', step: '01.', label: 'Hipoteca' },
  { route: 'gastos', step: '02.', label: 'Gastos de compra' },
  { route: 'ahorro', step: '03.', label: 'Simulador de ahorro' },
  { route: 'resumen', step: '04.', label: 'Resumen unificado' },
  { route: 'comparador', step: '05.', label: 'Comparador (5)' },
  { route: 'kit', step: '06.', label: 'Kit de compra' },
];

export const CalculatorWorkspaceBar: React.FC<CalculatorWorkspaceBarProps> = ({
  activeRoute,
  onNavigate,
  onDownloadPdf,
}) => {
  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4">
        <nav
          aria-label="Flujo entre calculadoras"
          className="flex items-center gap-1.5 overflow-x-auto py-0.5"
        >
          {WORKSPACE_STEPS.map((item) => {
            const isActive = activeRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  isActive
                    ? 'bg-[#0B1B32] text-white font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1B32]'
                }`}
              >
                <span className={isActive ? 'text-emerald-300 font-mono' : 'text-slate-400 font-mono'}>
                  {item.step}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onDownloadPdf}
          className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <FileDown className="h-3.5 w-3.5 text-[#0E7C5B]" />
          Descargar informe PDF
        </button>
      </div>
    </div>
  );
};
