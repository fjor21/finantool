import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { type FinanToolPersistedState } from '../hooks/useFinanToolState';
import { type SavedScenarioRecord } from '../utils/scenarios';
import { type AppRoute, formatEUR } from '../utils/finance';
import { calculateReadinessScore } from '../utils/readinessScoreEngine';
import { runFinancialStressTest } from '../utils/stressTestEngine';
import { downloadReadinessAndStressPdf } from '../utils/readinessReportPdf';
import {
  BillingApiError,
  downloadProtectedComparatorCsv,
} from '../lib/billingApi';
import { PageHeader } from '../components/ui/FinanToolUI';

interface ReportsPageProps {
  state: FinanToolPersistedState;
  scenarios: SavedScenarioRecord[];
  comparedScenarios: SavedScenarioRecord[];
  onDownloadBasicPdf: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  state,
  scenarios,
  comparedScenarios,
  onDownloadBasicPdf,
  onNavigate,
}) => {
  const { user, entitlements } = useAuth();
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  const [csvBusy, setCsvBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const livingExpenses = Math.max(
    500,
    Math.round(state.mortgage.monthlyNetIncome * 0.45)
  );

  const readiness = useMemo(
    () =>
      calculateReadinessScore({
        monthlyNetIncome: state.mortgage.monthlyNetIncome,
        existingMonthlyDebt: state.mortgage.existingMonthlyDebt,
        monthlyFixedExpenses: livingExpenses,
        availableSavings: state.mortgage.availableSavings,
        monthlySavings: state.savings.monthlySavings,
        propertyPrice: state.mortgage.propertyPrice,
        financingPercentage: state.mortgage.financingPercentage,
        annualInterestRate: state.mortgage.annualInterestRate,
        durationYears: state.mortgage.durationYears,
        estimatedExpenseRate: state.mortgage.estimatedExpenseRate,
        incomeStability: 'indefinido_estable',
      }),
    [state.mortgage, state.savings.monthlySavings, livingExpenses]
  );

  const stress = useMemo(
    () =>
      runFinancialStressTest({
        monthlyNetIncome: state.mortgage.monthlyNetIncome,
        existingMonthlyDebt: state.mortgage.existingMonthlyDebt,
        monthlyLivingExpenses: livingExpenses,
        availableSavings: state.mortgage.availableSavings,
        propertyPrice: state.mortgage.propertyPrice,
        financingPercentage: state.mortgage.financingPercentage,
        annualInterestRate: state.mortgage.annualInterestRate,
        durationYears: state.mortgage.durationYears,
        estimatedExpenseRate: state.mortgage.estimatedExpenseRate,
        unexpectedCostEur: 8000,
        temporaryUnemploymentIncomeEur: 0,
      }),
    [state.mortgage, livingExpenses]
  );

  const handleDownloadAnalysisPdf = () => {
    downloadReadinessAndStressPdf({
      readiness,
      stress,
      propertyPrice: state.mortgage.propertyPrice,
      monthlyIncome: state.mortgage.monthlyNetIncome,
      availableSavings: state.mortgage.availableSavings,
    });
  };

  const handleExportCsv = async () => {
    if (csvBusy) return;
    const dataset = comparedScenarios.length > 0 ? comparedScenarios : scenarios;
    if (dataset.length === 0) {
      setNotice('No hay viviendas guardadas para exportar todavía.');
      return;
    }
    setCsvBusy(true);
    setNotice(null);
    try {
      await downloadProtectedComparatorCsv(
        user,
        comparedScenarios.length > 0 ? 'compared' : 'all',
        dataset
      );
      setNotice('Archivo CSV exportado correctamente para Excel.');
    } catch (err) {
      setNotice(
        err instanceof BillingApiError
          ? err.message
          : 'Requiere plan Premium activo para exportar CSV.'
      );
    } finally {
      setCsvBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-7">
      <PageHeader
        kicker="Informes y exportaciones"
        title="Tus informes en PDF y CSV"
        description={`Documentos generados con tus datos actuales (${formatEUR(state.mortgage.propertyPrice)} vivienda · ${formatEUR(state.mortgage.availableSavings)} ahorro).`}
        actions={
          <button
            type="button"
            onClick={() => onNavigate('analisis')}
            className="ft-btn-secondary px-4 py-2 text-xs whitespace-nowrap"
          >
            Ver análisis detallado
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      />

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-[#E4E7EC] bg-white px-4 py-3 text-xs text-[#344054]"
        >
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* 1. PDF Básico */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#0C7A59]">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="h-4 w-4" />
                Gratis · PDF
              </span>
              <span className="text-[#667085]">Siempre disponible</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Resumen financiero e hipotecario
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
              Incluye cuota mensual estimada, capacidad máxima de compra, desglose de impuestos y gastos (ITP o IVA + AJD) y horizonte de ahorro.
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadBasicPdf}
            className="ft-btn-secondary w-full px-4 py-2.5 text-xs"
          >
            <FileDown className="h-4 w-4 text-[#0C7A59]" />
            Descargar resumen PDF
          </button>
        </article>

        {/* 2. PDF Preparación y Estrés */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#0C7A59]">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="h-4 w-4" />
                Gratis · PDF
              </span>
              <span className="font-mono font-semibold text-[#0C192C]">
                Índice {readiness.score}/100
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Informe de preparación y test de estrés
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
              Desglosa los 5 pilares de tu índice (0–100), el margen de subida de tipos y los 10 escenarios adversos con autonomía en meses.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!readiness.isComputable}
              onClick={handleDownloadAnalysisPdf}
              className="ft-btn-accent flex-1 px-4 py-2.5 text-xs disabled:opacity-50"
            >
              <FileDown className="h-4 w-4" />
              Descargar análisis PDF
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analisis')}
              className="ft-btn-secondary px-3.5 py-2.5 text-xs"
            >
              Ajustar
            </button>
          </div>
        </article>

        {/* 3. CSV Comparador de viviendas */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-[#0C192C]">
                <FileSpreadsheet className="h-4 w-4 text-[#0C7A59]" />
                Premium · CSV Excel
              </span>
              <span className={isPremium ? 'text-[#0C7A59]' : 'text-[#667085]'}>
                {isPremium ? 'Activo' : 'Requiere Premium'}
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Comparativa de viviendas ({scenarios.length})
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
              Exporta en UTF-8 compatible con Excel todas tus viviendas guardadas con precio, entrada, impuestos, cuota mensual e intereses totales.
            </p>
          </div>
          {isPremium ? (
            <button
              type="button"
              disabled={csvBusy}
              onClick={() => void handleExportCsv()}
              className="ft-btn-primary w-full px-4 py-2.5 text-xs disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {csvBusy ? 'Exportando...' : 'Exportar comparador CSV'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="ft-btn-secondary w-full px-4 py-2.5 text-xs"
            >
              Ver planes Premium
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </article>

        {/* 4. Informe Final 10 secciones Homebuyer Kit */}
        <article className="ft-card p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-[#0C192C]">
                <FolderCheck className="h-4 w-4 text-[#0C7A59]" />
                Homebuyer Kit · PDF 10 secciones
              </span>
              <span className={hasKit ? 'text-[#0C7A59]' : 'text-[#667085]'}>
                {hasKit ? 'Activo' : 'Pago único 29 €'}
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Dossier completo de compra de vivienda
            </h2>
            <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
              Viabilidad inmobiliaria, comparador de bancos (FEIN), estrés hipotecario, amortización anticipada, checklist de 9 etapas y notas documentales.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(hasKit ? 'kit' : 'precios')}
            className="ft-btn-secondary w-full px-4 py-2.5 text-xs"
          >
            {hasKit ? 'Abrir Homebuyer Kit' : 'Ver Homebuyer Kit'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>
      </div>
    </div>
  );
};
