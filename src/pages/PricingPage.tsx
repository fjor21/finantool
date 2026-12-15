import React from 'react';
import { AppRoute } from '../utils/finance';
import { PricingSection } from '../components/PricingSection';

interface PricingPageProps {
  onNavigate: (route: AppRoute) => void;
}

export const PricingPage: React.FC<PricingPageProps> = ({ onNavigate }) => {
  return (
    <div className="py-6">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-4">
        <div className="border-b border-slate-200 pb-6 space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Tarifas y recursos · Integración Stripe en preparación
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Elige el plan adaptado a tu fase de compra
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Usa todas las calculadoras, el resumen financiero unificado y el informe PDF básico de
            forma gratuita. Los planes de pago muestran su estructura comercial sin cobros activos.
          </p>
        </div>
      </div>

      <PricingSection onNavigate={onNavigate} />

      {/* Matriz comparativa concreta */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-16">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-[#0B1B32]">
              Comparativa detallada de capacidades
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">Funcionalidad</th>
                  <th className="py-3 px-6">Gratis (0 €)</th>
                  <th className="py-3 px-6">Premium (7,99 €/mes)</th>
                  <th className="py-3 px-6">Kit Compra (29 € único)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Calculadoras + Resumen financiero unificado
                  </td>
                  <td className="py-3.5 px-6">Ilimitado</td>
                  <td className="py-3.5 px-6">Ilimitado</td>
                  <td className="py-3.5 px-6">Incluido en web</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Informe descargable en PDF
                  </td>
                  <td className="py-3.5 px-6">Informe del escenario activo</td>
                  <td className="py-3.5 px-6">Informe comparativo + CSV</td>
                  <td className="py-3.5 px-6">Informe básico + plantillas</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Guardado de escenarios e historial
                  </td>
                  <td className="py-3.5 px-6">1 escenario local</td>
                  <td className="py-3.5 px-6">
                    Comparador de hasta 5 viviendas + historial con edición y fechas
                  </td>
                  <td className="py-3.5 px-6">1 escenario local</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Exportación CSV compatible con Excel
                  </td>
                  <td className="py-3.5 px-6 text-slate-400">No incluido</td>
                  <td className="py-3.5 px-6">Exportación de comparador e historial</td>
                  <td className="py-3.5 px-6">Plantillas CSV editables incluidas</td>
                </tr>
                <tr>
                  <td className="py-3.5 px-6 font-medium text-[#0B1B32]">
                    Checklists, presupuesto y plan de ahorro
                  </td>
                  <td className="py-3.5 px-6 text-slate-400">No incluido</td>
                  <td className="py-3.5 px-6 text-slate-500">
                    No incluido (disponible en Kit)
                  </td>
                  <td className="py-3.5 px-6">
                    Kit completo descargable (7 módulos en PDF, CSV y texto)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Estado actual: las herramientas Premium y el Kit de Compra están abiertos para prueba
              sin pasarela de pago ni cobros activos.
            </span>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('comparador')}
                className="font-semibold text-[#0E7C5B] hover:underline"
              >
                Abrir comparador
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kit')}
                className="font-semibold text-[#0B1B32] hover:underline"
              >
                Abrir Kit de Compra
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
