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
    <div className="border-b border-[#E4E7EC] bg-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4">
        <nav
          aria-label="Flujo entre calculadoras"
          className="ft-no-scrollbar flex items-center gap-1.5 overflow-x-auto py-0.5"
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
                    ? 'bg-[#0C192C] text-white font-semibold'
                    : 'text-[#475467] hover:bg-[#F2F4F7] hover:text-[#0C192C]'
                }`}
              >
                <span className={isActive ? 'text-[#6FE3B9] font-mono' : 'text-[#98A2B3] font-mono'}>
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
          className="ft-btn-secondary hidden sm:inline-flex px-3.5 py-2 text-xs whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <FileDown className="h-3.5 w-3.5 text-[#0C7A59]" />
          Descargar informe PDF
        </button>
      </div>
    </div>
  );
};
