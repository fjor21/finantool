import React, { useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckSquare,
  Cloud,
  CloudOff,
  FileCheck2,
  FileDown,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Home,
  Loader2,
  Plus,
  Scale,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { StatusBanner } from '../components/ui/FinanToolUI';
import {
  BillingApiError,
  analyzeKitDocument,
  downloadProtectedKitFile,
  type KitDocumentAnalysisDto,
  type KitDocumentTypeDto,
} from '../lib/billingApi';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import { useHomebuyerWorkspace } from '../hooks/useHomebuyerWorkspace';
import {
  AUTONOMOUS_COMMUNITIES,
  AppRoute,
  AutonomousCommunity,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import { SavedScenarioRecord } from '../utils/scenarios';
import {
  HOMEBUYER_9_STAGES,
  TOTAL_9_STAGE_TASKS,
  analyzePropertyPurchase,
  evaluatePurchaseViability,
  simulateAdvancedMortgage,
  simulateEarlyRepayment,
  simulateRateStressTest,
  type BankMortgageOffer,
  type BuyerProfileType,
  type MortgageModality,
  type PropertyCondition,
} from '../utils/homebuyerKitEngine';
import { exportHomebuyerFinalReportPdf } from '../utils/homebuyerReportPdf';

interface HomebuyerKitPageProps {
  state: FinanToolPersistedState;
  comparedScenarios: SavedScenarioRecord[];
  onNavigate: (route: AppRoute) => void;
  user?: User | null;
  authReady?: boolean;
  hasKitEntitlement?: boolean;
  onOpenAuth?: () => void;
}

type KitTab =
  | 'analyzer'
  | 'mortgage'
  | 'comparator'
  | 'checklist'
  | 'documents'
  | 'report';

const TAB_ITEMS: Array<{ id: KitTab; label: string }> = [
  { id: 'analyzer', label: 'Analizador y Viabilidad' },
  { id: 'mortgage', label: 'Simulador Hipotecario' },
  { id: 'comparator', label: 'Comparador de Viviendas' },
  { id: 'checklist', label: 'Checklist 9 Etapas' },
  { id: 'documents', label: 'Analizador Documental IA' },
  { id: 'report', label: 'Informe Final y Descargas' },
];

function numInput(val: string, fallback = 0): number {
  const n = Number(val.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const HomebuyerKitPage: React.FC<HomebuyerKitPageProps> = ({
  state,
  comparedScenarios,
  user = null,
  onOpenAuth,
}) => {
  const {
    workspace,
    syncState,
    syncError,
    blockedFields,
    canCloudSync,
    updateBuyer,
    updateActiveProperty,
    saveCurrentPropertyToComparator,
    removeSavedProperty,
    loadPropertyIntoAnalyzer,
    addBankOffer,
    removeBankOffer,
    toggleStageTask,
    updateStageNote,
    updateEarlyRepayment,
  } = useHomebuyerWorkspace();

  const [activeTab, setActiveTab] = useState<KitTab>('analyzer');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // New bank offer form state
  const [newOfferName, setNewOfferName] = useState('');
  const [newOfferModality, setNewOfferModality] = useState<MortgageModality>('fixed');
  const [newOfferFixedRate, setNewOfferFixedRate] = useState('2.85');
  const [newOfferEuribor, setNewOfferEuribor] = useState('2.60');
  const [newOfferSpread, setNewOfferSpread] = useState('0.55');
  const [newOfferMixedYears, setNewOfferMixedYears] = useState('5');
  const [newOfferYears, setNewOfferYears] = useState('30');
  const [newOfferOpeningFee, setNewOfferOpeningFee] = useState('0');
  const [newOfferLinkedCost, setNewOfferLinkedCost] = useState('350');

  // Document analyzer state
  const [docTypeHint, setDocTypeHint] = useState<KitDocumentTypeDto>('contrato_arras');
  const [docPastedText, setDocPastedText] = useState('');
  const [docFileName, setDocFileName] = useState<string | null>(null);
  const [docMimeType, setDocMimeType] = useState<string | null>(null);
  const [docFileBase64, setDocFileBase64] = useState<string | null>(null);
  const [docConsent, setDocConsent] = useState(false);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<KitDocumentAnalysisDto | null>(null);
  const [docQuota, setDocQuota] = useState<{
    usedToday: number;
    dailyLimit: number;
    remainingToday: number;
  } | null>(null);

  // Downloads state
  const [downloadingFormat, setDownloadingFormat] = useState<'pdf' | 'csv' | 'txt' | null>(
    null
  );
  const [downloadNotice, setDownloadNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Derived deterministic calculations
  const analysis = useMemo(
    () => analyzePropertyPurchase(workspace.activeProperty, workspace.buyer),
    [workspace.activeProperty, workspace.buyer]
  );

  const viability = useMemo(
    () => evaluatePurchaseViability(analysis, workspace.buyer),
    [analysis, workspace.buyer]
  );

  const activeAnnualRate =
    workspace.activeProperty.mortgageModality === 'variable'
      ? workspace.activeProperty.euriborPercent +
        workspace.activeProperty.variableSpreadPercent
      : workspace.activeProperty.fixedRatePercent;

  const stressScenarios = useMemo(
    () =>
      simulateRateStressTest({
        loanAmount: analysis.loanAmount,
        baseAnnualRatePercent: activeAnnualRate,
        durationYears: workspace.activeProperty.durationYears,
        monthlyNetIncome: workspace.buyer.monthlyNetHouseholdIncome,
        otherMonthlyDebts: workspace.buyer.otherMonthlyDebts,
      }),
    [
      analysis.loanAmount,
      activeAnnualRate,
      workspace.activeProperty.durationYears,
      workspace.buyer.monthlyNetHouseholdIncome,
      workspace.buyer.otherMonthlyDebts,
    ]
  );

  const earlyRepayment = useMemo(
    () =>
      simulateEarlyRepayment({
        loanAmount: analysis.loanAmount,
        annualRatePercent: activeAnnualRate,
        durationYears: workspace.activeProperty.durationYears,
        lumpSum: workspace.earlyRepaymentAmount,
        atYear: workspace.earlyRepaymentAtYear,
      }),
    [
      analysis.loanAmount,
      activeAnnualRate,
      workspace.activeProperty.durationYears,
      workspace.earlyRepaymentAmount,
      workspace.earlyRepaymentAtYear,
    ]
  );

  const bankOfferSimulations = useMemo(
    () =>
      workspace.bankOffers.map((offer) => ({
        offer,
        result: simulateAdvancedMortgage({
          loanAmount: analysis.loanAmount,
          modality: offer.modality,
          fixedRatePercent: offer.fixedRatePercent,
          euriborPercent: offer.euriborPercent,
          variableSpreadPercent: offer.variableSpreadPercent,
          mixedFixedYears: offer.mixedFixedYears,
          durationYears: offer.durationYears,
          openingFeePercent: offer.openingFeePercent,
          annualLinkedProductsCostEur: offer.annualLinkedProductsCostEur,
        }),
      })),
    [workspace.bankOffers, analysis.loanAmount]
  );

  const comparedPropertiesAnalysis = useMemo(
    () =>
      workspace.savedProperties.map((prop) => {
        const res = analyzePropertyPurchase(prop, workspace.buyer);
        const viab = evaluatePurchaseViability(res, workspace.buyer);
        return { prop, res, viab };
      }),
    [workspace.savedProperties, workspace.buyer]
  );

  const completedTasksCount = workspace.completedTaskIds.length;
  const checklistPct = Math.round(
    (completedTasksCount / Math.max(1, TOTAL_9_STAGE_TASKS)) * 100
  );

  const handleSaveToComparator = () => {
    saveCurrentPropertyToComparator();
    setSavedBanner('Vivienda guardada en tu Comparador del Homebuyer Kit.');
    window.setTimeout(() => setSavedBanner(null), 3500);
  };

  const handleAddBankOffer = (e: React.FormEvent) => {
    e.preventDefault();
    const label =
      newOfferName.trim() || `Oferta Banco ${workspace.bankOffers.length + 1}`;
    const offer: Omit<BankMortgageOffer, 'id'> = {
      bankName: label,
      modality: newOfferModality,
      fixedRatePercent: numInput(newOfferFixedRate, 2.9),
      euriborPercent: numInput(newOfferEuribor, 2.6),
      variableSpreadPercent: numInput(newOfferSpread, 0.6),
      mixedFixedYears: Math.max(1, Math.round(numInput(newOfferMixedYears, 5))),
      durationYears: Math.max(5, Math.min(40, Math.round(numInput(newOfferYears, 30)))),
      openingFeePercent: numInput(newOfferOpeningFee, 0),
      annualLinkedProductsCostEur: numInput(newOfferLinkedCost, 0),
      earlyRepaymentFeePercent: 0.25,
    };
    addBankOffer(offer);
    setNewOfferName('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setDocError(null);
    if (!file) {
      setDocFileName(null);
      setDocMimeType(null);
      setDocFileBase64(null);
      return;
    }
    const allowed = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/plain',
    ];
    if (!allowed.includes(file.type)) {
      setDocError('Formato no admitido. Sube un archivo PDF, JPG, PNG, WEBP o TXT.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setDocError('El archivo supera el límite de 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',').pop() || '' : result;
      setDocFileName(file.name);
      setDocMimeType(file.type);
      setDocFileBase64(base64);
    };
    reader.onerror = () => {
      setDocError('No se pudo leer el archivo seleccionado.');
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeDocument = async () => {
    setDocError(null);
    if (!docConsent) {
      setDocError(
        'Debes marcar la casilla de consentimiento antes de enviar un documento al analizador.'
      );
      return;
    }
    if (!docPastedText.trim() && !docFileBase64) {
      setDocError(
        'Adjunta un documento (PDF/imagen/TXT) o pega el texto de las cláusulas a revisar.'
      );
      return;
    }
    setDocLoading(true);
    try {
      const resp = await analyzeKitDocument(user, {
        consentAccepted: true,
        documentTypeHint: docTypeHint,
        fileName: docFileName ?? undefined,
        mimeType: docMimeType ?? undefined,
        fileBase64: docFileBase64 ?? undefined,
        pastedText: docPastedText.trim() || undefined,
      });
      setDocResult(resp.analysis);
      setDocQuota(resp.quota);
    } catch (err) {
      setDocError(
        err instanceof BillingApiError
          ? err.message
          : 'No se pudo completar el análisis documental.'
      );
    } finally {
      setDocLoading(false);
    }
  };

  const handleServerDownload = async (format: 'pdf' | 'csv' | 'txt') => {
    if (downloadingFormat) return;
    setDownloadNotice(null);
    setDownloadingFormat(format);
    try {
      await downloadProtectedKitFile(user, format, state, comparedScenarios);
      setDownloadNotice({
        type: 'success',
        text:
          format === 'csv'
            ? 'Plantillas de compraventa descargadas en formato Excel (CSV).'
            : format === 'txt'
              ? 'Checklists descargados en texto plano (.txt).'
              : 'Resumen clásico del Kit descargado en PDF.',
      });
    } catch (error) {
      setDownloadNotice({
        type: 'error',
        text:
          error instanceof BillingApiError
            ? error.message
            : 'No se pudo descargar el archivo desde el servidor.',
      });
    } finally {
      setDownloadingFormat(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E4E7EC] pb-6">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium">
            <span className="ft-kicker">
              Homebuyer Kit (29 € pago único) · Licencia activa
            </span>
            <span className="text-[#D0D5DD]" aria-hidden="true">
              /
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#475467]">
              {canCloudSync && (syncState === 'synced' || syncState === 'syncing') ? (
                <Cloud className="h-3.5 w-3.5 text-[#0C7A59]" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-[#98A2B3]" />
              )}
              {canCloudSync
                ? syncState === 'syncing'
                  ? 'Guardando en tu cuenta...'
                  : syncState === 'blocked'
                    ? 'Sincronización bloqueada · Valor íntegro en local'
                    : syncState === 'error'
                      ? 'Guardado local (error de sincronización)'
                      : 'Sincronizado en la nube'
                : 'Guardado local automático'}
            </span>
          </div>
          {syncState === 'blocked' && (syncError || blockedFields.length > 0) && (
            <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#78350F] space-y-1">
              <div className="font-semibold">
                {syncError || 'No se sincronizó para evitar recortar tus datos.'}
              </div>
              {blockedFields.length > 0 && (
                <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                  {blockedFields.map((bf, idx) => (
                    <li key={`${bf.field}-${idx}`}>{bf.reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <h1 className="font-display text-2xl sm:text-[30px] font-bold tracking-[-0.025em] text-[#0C192C] leading-tight text-balance">
            Suite Integral de Compra de Vivienda
          </h1>
          <p className="text-sm text-[#475467] leading-relaxed">
            Analiza inmuebles con impuestos autonómicos configurables, compara ofertas bancarias y
            escenarios de estrés, gestiona las 9 etapas de compra, revisa contratos con IA y genera
            tu Informe Final ejecutivo en PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => exportHomebuyerFinalReportPdf(workspace)}
            className="ft-btn-primary px-4 py-2.5 text-xs min-h-[40px]"
          >
            <FileDown className="h-4 w-4" />
            Informe Final PDF (10 secciones)
          </button>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="ft-btn-secondary px-3.5 py-2.5 text-xs min-h-[40px]"
            >
              Mi cuenta
            </button>
          )}
        </div>
      </header>

      {/* Executive KPI Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#667085]">Liquidez inicial necesaria</div>
          <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-[#0C192C] tabular-nums">
            {formatEUR(analysis.totalCashNeeded)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#667085] tabular-nums">
            {analysis.cashGap > 0
              ? `Faltan ${formatEUR(analysis.cashGap)}`
              : `Sobran ${formatEUR(analysis.remainingLiquidityAfterPurchase)}`}
          </div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#667085]">Cuota hipoteca + vivienda</div>
          <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-[#0C192C] tabular-nums">
            {formatEUR(analysis.totalMonthlyHousingOutflow, 0)}/mes
          </div>
          <div className="mt-0.5 text-[11px] text-[#667085] tabular-nums">
            Hipoteca {formatEUR(analysis.initialMonthlyMortgagePayment, 0)} + mant.{' '}
            {formatEUR(analysis.estimatedMonthlyMaintenance, 0)}
          </div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#667085]">Esfuerzo total (DTI)</div>
          <div
            className={`mt-1 font-mono text-lg sm:text-xl font-bold tabular-nums ${
              analysis.dtiTotalDebtPercent <= 32
                ? 'text-[#0C7A59]'
                : analysis.dtiTotalDebtPercent <= 38
                  ? 'text-[#B54708]'
                  : 'text-[#B42318]'
            }`}
          >
            {formatPercentES(analysis.dtiTotalDebtPercent, 1)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#667085] tabular-nums">
            Máx. recomendado: {formatEUR(viability.recommendedMaxPropertyPrice)}
          </div>
        </div>
        <div className="ft-card p-4">
          <div className="text-xs font-medium text-[#667085]">Checklist 9 etapas</div>
          <div className="mt-1 font-mono text-lg sm:text-xl font-bold text-[#0C192C] tabular-nums">
            {completedTasksCount}/{TOTAL_9_STAGE_TASKS} ({checklistPct} %)
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#F2F4F7] overflow-hidden">
            <div
              className="h-full bg-[#0C7A59] transition-all"
              style={{ width: `${checklistPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav
        aria-label="Módulos del Homebuyer Kit"
        className="ft-no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-[#E4E7EC] pb-px"
      >
        {TAB_ITEMS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                active
                  ? 'border-[#0C192C] text-[#0C192C]'
                  : 'border-transparent text-[#667085] hover:text-[#0C192C]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {savedBanner && <StatusBanner tone="success">{savedBanner}</StatusBanner>}

      {/* TAB 1: ANALYZER & VIABILITY */}
      {activeTab === 'analyzer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {/* Buyer financial profile */}
            <section className="ft-card p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAECF0] pb-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0C192C]">
                    1. Tu perfil financiero como comprador
                  </h2>
                  <p className="text-xs text-[#667085]">
                    Datos reales del hogar para calcular viabilidad, colchón y precio máximo.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Perfil de compra</span>
                  <select
                    value={workspace.buyer.buyerProfile}
                    onChange={(e) =>
                      updateBuyer({ buyerProfile: e.target.value as BuyerProfileType })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  >
                    <option value="primera_vivienda">Primera vivienda habitual</option>
                    <option value="joven_menor_35">Joven menor de 35 años</option>
                    <option value="familia_numerosa">Familia numerosa</option>
                    <option value="inversion_segunda">Segunda residencia / inversión</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">
                    Ingresos netos mensuales del hogar (€)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={workspace.buyer.monthlyNetHouseholdIncome}
                    onChange={(e) =>
                      updateBuyer({ monthlyNetHouseholdIncome: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">
                    Ahorro líquido disponible total (€)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={workspace.buyer.availableSavings}
                    onChange={(e) =>
                      updateBuyer({ availableSavings: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">
                    Otras cuotas mensuales de deuda (€)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={25}
                    value={workspace.buyer.otherMonthlyDebts}
                    onChange={(e) =>
                      updateBuyer({ otherMonthlyDebts: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-[#344054]">
                    Gastos mensuales habituales de vida (sin hipoteca) (€)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={workspace.buyer.monthlyLivingExpenses}
                    onChange={(e) =>
                      updateBuyer({ monthlyLivingExpenses: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
              </div>
            </section>

            {/* Property details */}
            <section className="ft-card p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAECF0] pb-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0C192C]">
                    2. Datos del inmueble y gastos reales
                  </h2>
                  <p className="text-xs text-[#667085]">
                    Impuestos autonómicos orientativos editables + reforma, agencia y mantenimiento.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveToComparator}
                  className="ft-btn-accent px-3.5 py-2 text-xs shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Guardar en comparador
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-[#344054]">Nombre identificador del inmueble</span>
                  <input
                    type="text"
                    value={workspace.activeProperty.name}
                    onChange={(e) => updateActiveProperty({ name: e.target.value })}
                    placeholder="Ej.: Piso 3 hab. Calle Mayor"
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Comunidad Autónoma</span>
                  <select
                    value={workspace.activeProperty.community}
                    onChange={(e) =>
                      updateActiveProperty({
                        community: e.target.value as AutonomousCommunity,
                        taxOverrides: undefined,
                      })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  >
                    {AUTONOMOUS_COMMUNITIES.map((ccaa) => (
                      <option key={ccaa} value={ccaa}>
                        {ccaa}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Tipo de vivienda</span>
                  <select
                    value={workspace.activeProperty.propertyType}
                    onChange={(e) =>
                      updateActiveProperty({
                        propertyType: e.target.value === 'new' ? 'new' : 'second-hand',
                      })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  >
                    <option value="second-hand">Segunda mano (ITP)</option>
                    <option value="new">Obra nueva (IVA + AJD)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Precio de compraventa (€)</span>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={workspace.activeProperty.price}
                    onChange={(e) =>
                      updateActiveProperty({ price: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Superficie (m²)</span>
                  <input
                    type="number"
                    min={1}
                    value={workspace.activeProperty.areaSqm}
                    onChange={(e) =>
                      updateActiveProperty({ areaSqm: numInput(e.target.value, 1) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Estado del inmueble</span>
                  <select
                    value={workspace.activeProperty.condition}
                    onChange={(e) =>
                      updateActiveProperty({
                        condition: e.target.value as PropertyCondition,
                      })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  >
                    <option value="buen_estado">Buen estado / listo para entrar</option>
                    <option value="obra_nueva">Obra nueva</option>
                    <option value="a_reformar">A reformar</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Financiación deseada (% LTV)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={workspace.activeProperty.desiredFinancingPercent}
                    onChange={(e) =>
                      updateActiveProperty({
                        desiredFinancingPercent: Math.min(100, numInput(e.target.value, 80)),
                      })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Presupuesto de reforma (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={workspace.activeProperty.renovationBudget}
                    onChange={(e) =>
                      updateActiveProperty({ renovationBudget: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">
                    Honorarios agencia comprador (€)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={250}
                    value={workspace.activeProperty.realEstateCommissionEur}
                    onChange={(e) =>
                      updateActiveProperty({
                        realEstateCommissionEur: numInput(e.target.value, 0),
                      })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Comunidad mensual (€)</span>
                  <input
                    type="number"
                    min={0}
                    value={workspace.activeProperty.monthlyCommunityFee}
                    onChange={(e) =>
                      updateActiveProperty({
                        monthlyCommunityFee: numInput(e.target.value, 0),
                      })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">IBI anual (€)</span>
                  <input
                    type="number"
                    min={0}
                    value={workspace.activeProperty.annualIbiEur}
                    onChange={(e) =>
                      updateActiveProperty({ annualIbiEur: numInput(e.target.value, 0) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
              </div>

              {/* Tax transparency disclaimer */}
              <div className="ft-card-subtle p-3.5 text-xs text-[#475467] leading-relaxed">
                <strong className="text-[#0C192C]">Transparencia fiscal:</strong> Los tipos
                autonómicos de ITP/IVA/AJD aplicados son valores generales de referencia
                orientativos y pueden variar según bonificaciones por edad, familia numerosa o
                normativa autonómica vigente. Confirma siempre el tipo exacto con tu gestoría o
                consejería de Hacienda.
              </div>
            </section>
          </div>

          {/* Right Column: Viability Verdict + Closing Costs Breakdown */}
          <div className="lg:col-span-5 space-y-6">
            <section className="ft-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#667085]">
                    Diagnóstico de viabilidad
                  </div>
                  <h2 className="mt-1 font-display text-lg font-bold text-[#0C192C]">
                    {viability.verdictTitle}
                  </h2>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold shrink-0 border ${
                    viability.verdict === 'viable'
                      ? 'border-[#BCE3D6] bg-[#ECF7F3] text-[#094D38]'
                      : viability.verdict === 'tight'
                        ? 'border-[#F5D6A7] bg-[#FFFAEB] text-[#7A2E0E]'
                        : 'border-[#F5C2C0] bg-[#FEF3F2] text-[#B42318]'
                  }`}
                >
                  {viability.verdict === 'viable'
                    ? 'Viable'
                    : viability.verdict === 'tight'
                      ? 'Ajustada'
                      : 'Riesgo alto'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#475467] leading-relaxed">
                {viability.verdictSummary}
              </p>

              <div className="space-y-2.5 pt-2 border-t border-[#EAECF0]">
                {viability.criteria.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[#E4E7EC] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0C192C]">{c.label}</span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          c.status === 'ok'
                            ? 'text-[#0C7A59]'
                            : c.status === 'warning'
                              ? 'text-[#B54708]'
                              : 'text-[#B42318]'
                        }`}
                      >
                        {c.metric}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#475467] leading-relaxed">{c.explanation}</p>
                  </div>
                ))}
              </div>

              {viability.risks.length > 0 && (
                <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7A2E0E]">
                    <AlertTriangle className="h-4 w-4 text-[#B54708] shrink-0" />
                    Riesgos detectados
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#7A2E0E]">
                    {viability.risks.map((risk) => (
                      <li key={risk}>{risk}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Closing costs breakdown */}
            <section className="ft-card p-6 space-y-3">
              <h3 className="font-display text-base font-bold text-[#0C192C]">
                Desglose completo de liquidez y cierre
              </h3>
              <div className="divide-y divide-[#EAECF0] text-xs sm:text-sm">
                <div className="py-2 flex justify-between">
                  <span className="text-[#475467]">Precio por m²</span>
                  <span className="font-mono font-semibold tabular-nums text-[#0C192C]">
                    {formatEUR(analysis.pricePerSqm)}/m²
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-[#475467]">
                    Entrada ({formatPercentES(100 - analysis.ltvPercent, 0)})
                  </span>
                  <span className="font-mono tabular-nums text-[#0C192C]">
                    {formatEUR(analysis.downPayment)}
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-[#475467]">{analysis.closingCosts.primaryTaxLabel}</span>
                  <span className="font-mono tabular-nums text-[#0C192C]">
                    {formatEUR(analysis.closingCosts.primaryTaxAmount)}
                  </span>
                </div>
                {analysis.closingCosts.secondaryTaxLabel && (
                  <div className="py-2 flex justify-between">
                    <span className="text-[#475467]">
                      {analysis.closingCosts.secondaryTaxLabel}
                    </span>
                    <span className="font-mono tabular-nums text-[#0C192C]">
                      {formatEUR(analysis.closingCosts.secondaryTaxAmount)}
                    </span>
                  </div>
                )}
                <div className="py-2 flex justify-between">
                  <span className="text-[#475467]">Notaría, registro, gestoría y tasación</span>
                  <span className="font-mono tabular-nums text-[#0C192C]">
                    {formatEUR(
                      analysis.closingCosts.notaryFee +
                        analysis.closingCosts.registryFee +
                        analysis.closingCosts.agencyFee +
                        analysis.closingCosts.appraisalFee
                    )}
                  </span>
                </div>
                {workspace.activeProperty.renovationBudget > 0 && (
                  <div className="py-2 flex justify-between">
                    <span className="text-[#475467]">Reforma prevista</span>
                    <span className="font-mono tabular-nums text-[#0C192C]">
                      {formatEUR(workspace.activeProperty.renovationBudget)}
                    </span>
                  </div>
                )}
                {workspace.activeProperty.realEstateCommissionEur > 0 && (
                  <div className="py-2 flex justify-between">
                    <span className="text-[#475467]">Honorarios agencia</span>
                    <span className="font-mono tabular-nums text-[#0C192C]">
                      {formatEUR(workspace.activeProperty.realEstateCommissionEur)}
                    </span>
                  </div>
                )}
                <div className="py-2.5 flex justify-between font-semibold text-[#0C192C]">
                  <span>Total liquidez inicial necesaria</span>
                  <span className="font-mono tabular-nums">
                    {formatEUR(analysis.totalCashNeeded)}
                  </span>
                </div>
                <div className="py-2 flex justify-between text-xs text-[#667085]">
                  <span>Coste total integral (con intereses)</span>
                  <span className="font-mono tabular-nums">
                    {formatEUR(analysis.totalOperationCost)}
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: ADVANCED MORTGAGE SIMULATOR */}
      {activeTab === 'mortgage' && (
        <div className="space-y-6">
          {/* Active mortgage modality settings */}
          <section className="ft-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EAECF0] pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#0C192C]">
                  Hipoteca activa sobre {formatEUR(analysis.loanAmount)} ({analysis.ltvPercent}% LTV)
                </h2>
                <p className="text-xs text-[#667085]">
                  Configura modalidad fija, mixta o variable para recalcular cuota, estrés y
                  amortización anticipada.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-[#E4E7EC] p-0.5 bg-[#F7F8FA] text-xs shrink-0">
                {(['fixed', 'mixed', 'variable'] as MortgageModality[]).map((mod) => (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => updateActiveProperty({ mortgageModality: mod })}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                      workspace.activeProperty.mortgageModality === mod
                        ? 'bg-[#0C192C] text-white'
                        : 'text-[#475467] hover:text-[#0C192C]'
                    }`}
                  >
                    {mod === 'fixed' ? 'Fija' : mod === 'mixed' ? 'Mixta' : 'Variable'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-[#344054]">Plazo (años)</span>
                <input
                  type="number"
                  min={5}
                  max={40}
                  value={workspace.activeProperty.durationYears}
                  onChange={(e) =>
                    updateActiveProperty({
                      durationYears: Math.max(5, Math.min(40, numInput(e.target.value, 30))),
                    })
                  }
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                />
              </label>
              {workspace.activeProperty.mortgageModality !== 'variable' && (
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Tipo fijo TIN (%)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    value={workspace.activeProperty.fixedRatePercent}
                    onChange={(e) =>
                      updateActiveProperty({ fixedRatePercent: numInput(e.target.value, 3) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
              )}
              {workspace.activeProperty.mortgageModality === 'mixed' && (
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Años tramo fijo</span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={workspace.activeProperty.mixedFixedYears}
                    onChange={(e) =>
                      updateActiveProperty({ mixedFixedYears: numInput(e.target.value, 5) })
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
              )}
              {workspace.activeProperty.mortgageModality !== 'fixed' && (
                <>
                  <label className="space-y-1">
                    <span className="font-medium text-[#344054]">Euríbor supuesto (%)</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      value={workspace.activeProperty.euriborPercent}
                      onChange={(e) =>
                        updateActiveProperty({ euriborPercent: numInput(e.target.value, 2.6) })
                      }
                      className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#344054]">Diferencial banco (%)</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      value={workspace.activeProperty.variableSpreadPercent}
                      onChange={(e) =>
                        updateActiveProperty({
                          variableSpreadPercent: numInput(e.target.value, 0.65),
                        })
                      }
                      className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                    />
                  </label>
                </>
              )}
            </div>
          </section>

          {/* Bank offers comparison */}
          <section className="ft-card overflow-hidden">
            <div className="p-6 border-b border-[#E4E7EC]">
              <h2 className="font-display text-base font-bold text-[#0C192C]">
                Comparador de ofertas bancarias reales (con vinculaciones y apertura)
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Compara el coste total pagado al banco incluyendo seguros/productos bonificados.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E4E7EC] text-xs font-semibold text-[#475467]">
                    <th className="py-3 px-4">Entidad / Oferta</th>
                    <th className="py-3 px-4">Modalidad</th>
                    <th className="py-3 px-4">Cuota inicial</th>
                    <th className="py-3 px-4">Cuota tramo var.</th>
                    <th className="py-3 px-4">Intereses totales</th>
                    <th className="py-3 px-4">Total pagado al banco</th>
                    <th className="py-3 px-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0]">
                  {bankOfferSimulations.map(({ offer, result }) => (
                    <tr key={offer.id} className="hover:bg-[#F7F8FA]/70 transition-colors">
                      <td className="py-3 px-4 font-semibold text-[#0C192C]">
                        {offer.bankName}
                        <div className="text-[11px] font-normal text-[#667085]">
                          {offer.durationYears} años · Vinc. {formatEUR(offer.annualLinkedProductsCostEur)}/año
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#475467]">
                        {offer.modality === 'fixed'
                          ? `Fija ${formatPercentES(offer.fixedRatePercent, 2)}`
                          : offer.modality === 'mixed'
                            ? `Mixta ${offer.mixedFixedYears}a (${formatPercentES(offer.fixedRatePercent, 2)})`
                            : `Variable E+${formatPercentES(offer.variableSpreadPercent, 2)}`}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold tabular-nums text-[#0C7A59]">
                        {formatEUR(result.initialMonthlyPayment, 2)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054]">
                        {formatEUR(result.subsequentMonthlyPayment, 2)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#344054]">
                        {formatEUR(result.totalInterest)}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold tabular-nums text-[#0C192C]">
                        {formatEUR(result.totalPaidToBank)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => removeBankOffer(offer.id)}
                          className="text-[#98A2B3] hover:text-[#B42318] p-1 transition-colors"
                          aria-label={`Eliminar ${offer.bankName}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleAddBankOffer}
              className="p-5 bg-[#F7F8FA] border-t border-[#E4E7EC] grid grid-cols-2 sm:grid-cols-6 gap-3 items-end text-xs"
            >
              <label className="col-span-2 sm:col-span-2 space-y-1">
                <span className="font-medium text-[#344054]">Nombre banco / oferta</span>
                <input
                  type="text"
                  value={newOfferName}
                  onChange={(e) => setNewOfferName(e.target.value)}
                  placeholder="Ej.: Banco X Fija Bonificada"
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#344054]">Modalidad</span>
                <select
                  value={newOfferModality}
                  onChange={(e) => setNewOfferModality(e.target.value as MortgageModality)}
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-2 text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                >
                  <option value="fixed">Fija</option>
                  <option value="mixed">Mixta</option>
                  <option value="variable">Variable</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#344054]">
                  {newOfferModality === 'variable' ? 'Diferencial %' : 'TIN Fijo %'}
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={newOfferModality === 'variable' ? newOfferSpread : newOfferFixedRate}
                  onChange={(e) =>
                    newOfferModality === 'variable'
                      ? setNewOfferSpread(e.target.value)
                      : setNewOfferFixedRate(e.target.value)
                  }
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-2 text-xs font-mono text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#344054]">Vinculaciones €/año</span>
                <input
                  type="number"
                  step="50"
                  value={newOfferLinkedCost}
                  onChange={(e) => setNewOfferLinkedCost(e.target.value)}
                  className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-2 text-xs font-mono text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                />
              </label>
              <button
                type="submit"
                className="ft-btn-primary px-3 py-2 text-xs h-[34px]"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir
              </button>
              <input type="hidden" value={newOfferEuribor} onChange={() => {}} />
              <input type="hidden" value={newOfferMixedYears} onChange={() => {}} />
              <input type="hidden" value={newOfferYears} onChange={() => {}} />
              <input type="hidden" value={newOfferOpeningFee} onChange={() => {}} />
            </form>
          </section>

          {/* Stress Test + Early Repayment side by side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="ft-card p-6 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#0C192C]">
                  Test de estrés de tipos (+1 %, +2 %, +3 %)
                </h3>
                <p className="text-xs text-[#667085]">
                  Impacto real en cuota mensual y esfuerzo DTI si suben los tipos de interés.
                </p>
              </div>
              <div className="divide-y divide-[#EAECF0] text-xs">
                {stressScenarios.map((s) => (
                  <div
                    key={s.label}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[#0C192C]">{s.label}</div>
                      <div className="text-[#667085]">
                        TIN aplicado: {formatPercentES(s.appliedRatePercent, 2)} · DTI{' '}
                        {formatPercentES(s.stressedDtiPercent, 1)}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold text-[#0C192C]">
                        {formatEUR(s.monthlyPayment, 2)}/mes
                      </div>
                      <div className="text-[11px] text-[#667085]">
                        {s.deltaMonthlyEur > 0
                          ? `+${formatEUR(s.deltaMonthlyEur, 0)}/mes`
                          : 'Referencia'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="ft-card p-6 space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#0C192C]">
                  Amortización anticipada: reducir cuota vs reducir plazo
                </h3>
                <p className="text-xs text-[#667085]">
                  Compara el ahorro real de intereses y tiempo según la estrategia elegida.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">Capital a amortizar (€)</span>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={workspace.earlyRepaymentAmount}
                    onChange={(e) =>
                      updateEarlyRepayment(
                        numInput(e.target.value, 0),
                        workspace.earlyRepaymentAtYear
                      )
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-[#344054]">En el año</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, workspace.activeProperty.durationYears - 1)}
                    value={workspace.earlyRepaymentAtYear}
                    onChange={(e) =>
                      updateEarlyRepayment(
                        workspace.earlyRepaymentAmount,
                        Math.max(1, numInput(e.target.value, 5))
                      )
                    }
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="ft-card-subtle p-3.5 space-y-1">
                  <div className="text-xs font-semibold text-[#0C192C]">Reducir cuota</div>
                  <div className="font-mono text-base font-bold text-[#0C7A59] tabular-nums">
                    Ahorras {formatEUR(earlyRepayment.reducePayment.interestSaved)}
                  </div>
                  <div className="text-[11px] text-[#475467] tabular-nums">
                    Nueva cuota: {formatEUR(earlyRepayment.reducePayment.newMonthlyPayment, 2)}/mes
                    (-{formatEUR(earlyRepayment.reducePayment.monthlySavings, 0)}/mes)
                  </div>
                </div>
                <div className="rounded-xl border border-[#BCE3D6] bg-[#ECF7F3] p-3.5 space-y-1">
                  <div className="text-xs font-semibold text-[#0C192C]">Reducir plazo</div>
                  <div className="font-mono text-base font-bold text-[#0C7A59] tabular-nums">
                    Ahorras {formatEUR(earlyRepayment.reduceTerm.interestSaved)}
                  </div>
                  <div className="text-[11px] text-[#094D38] tabular-nums">
                    Eliminas {earlyRepayment.reduceTerm.monthsEliminated} meses (
                    {earlyRepayment.reduceTerm.yearsEliminated.toFixed(1)} años)
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-PROPERTY COMPARATOR */}
      {activeTab === 'comparator' && (
        <section className="ft-card overflow-hidden">
          <div className="p-6 border-b border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0C192C]">
                Comparador multi-vivienda del Homebuyer Kit
              </h2>
              <p className="text-xs text-[#667085]">
                Compara €/m², liquidez restante tras firmar, mantenimiento mensual y coste total.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveToComparator}
              className="ft-btn-accent px-3.5 py-2 text-xs shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Añadir vivienda activa actual
            </button>
          </div>

          {comparedPropertiesAnalysis.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Building2 className="h-8 w-8 text-[#D0D5DD] mx-auto" />
              <p className="text-sm font-medium text-[#0C192C]">
                Aún no has guardado viviendas en este comparador
              </p>
              <p className="text-xs text-[#667085] max-w-md mx-auto">
                Configura cada opción en «Analizador y Viabilidad» y pulsa «Guardar en comparador»
                para evaluar todas tus candidatas lado a lado.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-[#E4E7EC] text-xs font-semibold text-[#475467]">
                    <th className="py-3 px-4">Vivienda</th>
                    <th className="py-3 px-3">Precio (€/m²)</th>
                    <th className="py-3 px-3">Liquidez inicial</th>
                    <th className="py-3 px-3">Liquidez rest.</th>
                    <th className="py-3 px-3">Cuota + Mant.</th>
                    <th className="py-3 px-3">DTI</th>
                    <th className="py-3 px-3">Coste integral</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0]">
                  {comparedPropertiesAnalysis.map(({ prop, res, viab }) => (
                    <tr key={prop.id} className="hover:bg-[#F7F8FA]/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0C192C]">{prop.name}</div>
                        <div className="text-[11px] text-[#667085]">
                          {prop.community} · {prop.areaSqm} m² ·{' '}
                          {viab.verdict === 'viable'
                            ? 'Viable'
                            : viab.verdict === 'tight'
                              ? 'Ajustada'
                              : 'Riesgo alto'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums">
                        <div className="font-semibold text-[#0C192C]">{formatEUR(prop.price)}</div>
                        <div className="text-[11px] text-[#667085]">
                          {formatEUR(res.pricePerSqm)}/m²
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[#344054]">
                        {formatEUR(res.totalCashNeeded)}
                      </td>
                      <td
                        className={`py-3 px-3 font-mono tabular-nums font-semibold ${
                          res.remainingLiquidityAfterPurchase >= 0
                            ? 'text-[#0C7A59]'
                            : 'text-[#B42318]'
                        }`}
                      >
                        {formatEUR(res.remainingLiquidityAfterPurchase)}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[#344054]">
                        {formatEUR(res.totalMonthlyHousingOutflow, 0)}/mes
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[#344054]">
                        {formatPercentES(res.dtiTotalDebtPercent, 1)}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums font-semibold text-[#0C192C]">
                        {formatEUR(res.totalOperationCost)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            loadPropertyIntoAnalyzer(prop);
                            setActiveTab('analyzer');
                          }}
                          className="text-xs font-semibold text-[#0C7A59] hover:underline"
                        >
                          Cargar
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedProperty(prop.id)}
                          className="text-[#98A2B3] hover:text-[#B42318] align-middle transition-colors"
                          aria-label={`Eliminar ${prop.name}`}
                        >
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: INTERACTIVE 9-STAGE BUYING CHECKLIST */}
      {activeTab === 'checklist' && (
        <div className="space-y-4">
          {HOMEBUYER_9_STAGES.map((stage) => {
            const doneCount = stage.tasks.filter((t) =>
              workspace.completedTaskIds.includes(t.id)
            ).length;
            return (
              <section
                key={stage.id}
                className="ft-card p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EAECF0] pb-3">
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#0C7A59]">
                      ETAPA 0{stage.number} DE 09
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#0C192C]">
                      {stage.title}
                    </h2>
                    <p className="text-xs text-[#475467]">{stage.subtitle}</p>
                  </div>
                  <div className="font-mono text-xs font-semibold text-[#0C192C] shrink-0">
                    {doneCount}/{stage.tasks.length} completadas
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-2.5">
                    {stage.tasks.map((task) => {
                      const checked = workspace.completedTaskIds.includes(task.id);
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => toggleStageTask(task.id)}
                          aria-pressed={checked}
                          className={`w-full text-left rounded-xl border p-3.5 flex items-start gap-3 transition-colors ${
                            checked
                              ? 'border-[#BCE3D6] bg-[#ECF7F3]'
                              : 'border-[#E4E7EC] hover:bg-[#F7F8FA]'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-[#0C7A59] shrink-0 mt-0.5" />
                          ) : (
                            <Square className="h-4 w-4 text-[#98A2B3] shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div
                              className={`text-xs sm:text-sm font-semibold ${
                                checked ? 'line-through text-[#667085]' : 'text-[#0C192C]'
                              }`}
                            >
                              {task.label}
                            </div>
                            <p className="text-xs text-[#667085] mt-0.5">{task.detail}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-5 space-y-3 text-xs">
                    <div className="ft-card-subtle p-3.5 space-y-1.5">
                      <div className="font-semibold text-[#0C192C]">Documentos necesarios</div>
                      <ul className="list-disc pl-4 space-y-1 text-[#475467]">
                        {stage.documents.map((doc) => (
                          <li key={doc}>{doc}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-3.5 space-y-1.5">
                      <div className="font-semibold text-[#7A2E0E]">Advertencias clave</div>
                      <ul className="list-disc pl-4 space-y-1 text-[#7A2E0E]">
                        {stage.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>

                    <label className="block space-y-1">
                      <span className="font-medium text-[#344054]">
                        Notas personales de esta etapa
                      </span>
                      <textarea
                        rows={2}
                        value={workspace.stageNotes[stage.id] ?? ''}
                        onChange={(e) => updateStageNote(stage.id, e.target.value)}
                        placeholder="Anota fechas, contactos de banco/notaría o acuerdos..."
                        className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 5: AI DOCUMENT ANALYZER */}
      {activeTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 ft-card p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0C7A59]">
                <FileSearch className="h-4 w-4" />
                Exclusivo Homebuyer Kit · Procesamiento puntual sin almacenamiento
              </div>
              <h2 className="font-display text-lg font-bold text-[#0C192C]">
                Analizador Documental con IA
              </h2>
              <p className="text-xs text-[#475467] leading-relaxed">
                Sube una Nota Simple, borrador de arras, oferta hipotecaria, FEIN o provisión de
                gastos (PDF, imagen o texto) para extraer datos clave, explicar cláusulas y listar
                puntos concretos a revisar antes de firmar.
              </p>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#344054]">Tipo de documento</span>
              <select
                value={docTypeHint}
                onChange={(e) => setDocTypeHint(e.target.value as KitDocumentTypeDto)}
                className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
              >
                <option value="contrato_arras">Contrato de arras / reserva</option>
                <option value="nota_simple">Nota Simple Registral</option>
                <option value="oferta_hipotecaria">Oferta hipotecaria</option>
                <option value="fein">FEIN / FiAE</option>
                <option value="escritura_gastos">Borrador de escritura / provisión</option>
                <option value="otro">Otro documento inmobiliario</option>
              </select>
            </label>

            <div className="space-y-1.5 text-xs">
              <span className="font-medium text-[#344054] block">
                Subir archivo (PDF, JPG, PNG, WEBP o TXT · máx. 4 MB)
              </span>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#D0D5DD] bg-[#F7F8FA] px-4 py-4 cursor-pointer hover:bg-[#F2F4F7] transition-colors">
                <Upload className="h-4 w-4 text-[#667085]" />
                <span className="text-[#344054] font-medium">
                  {docFileName ? docFileName : 'Seleccionar documento desde tu dispositivo'}
                </span>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp,.txt"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {docFileName && (
                <button
                  type="button"
                  onClick={() => {
                    setDocFileName(null);
                    setDocMimeType(null);
                    setDocFileBase64(null);
                  }}
                  className="text-[11px] text-[#667085] hover:text-[#B42318] underline"
                >
                  Quitar archivo adjunto
                </button>
              )}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#344054]">
                O pega el texto / cláusulas del documento
              </span>
              <textarea
                rows={6}
                value={docPastedText}
                onChange={(e) => setDocPastedText(e.target.value)}
                placeholder="Pega aquí las cláusulas de arras, condiciones de la FEIN o texto de la Nota Simple (puedes anonimizar nombres o DNI si lo prefieres)..."
                className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
              />
            </label>

            <label className="ft-card-subtle flex items-start gap-2.5 p-3 text-xs text-[#344054] cursor-pointer">
              <input
                type="checkbox"
                checked={docConsent}
                onChange={(e) => setDocConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#D0D5DD] accent-[#0C7A59]"
              />
              <span>
                Confirmo que envío este documento voluntariamente para su análisis puntual mediante
                IA (sin almacenamiento en servidor) y entiendo que el resultado es orientativo y no
                sustituye asesoramiento jurídico o notarial.
              </span>
            </label>

            {docError && (
              <div
                role="alert"
                className="rounded-xl border border-[#F5C2C0] bg-[#FEF3F2] p-3 text-xs text-[#B42318] flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-[#B42318] shrink-0 mt-0.5" />
                <span>{docError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={docLoading}
              onClick={() => void handleAnalyzeDocument()}
              className="w-full ft-btn-primary px-4 py-2.5 text-xs disabled:opacity-50"
            >
              {docLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck2 className="h-4 w-4" />
              )}
              {docLoading ? 'Analizando documento...' : 'Analizar documento con IA'}
            </button>

            {docQuota && (
              <p className="text-[11px] text-[#667085] text-center tabular-nums">
                Uso diario del analizador: {docQuota.usedToday} / {docQuota.dailyLimit} documentos
                hoy ({docQuota.remainingToday} restantes).
              </p>
            )}
          </section>

          <section className="lg:col-span-7 ft-card p-6 space-y-5">
            {!docResult ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
                <Scale className="h-9 w-9 text-[#D0D5DD]" />
                <h3 className="font-display text-base font-bold text-[#0C192C]">
                  Resultado estructurado de tu documento
                </h3>
                <p className="text-xs text-[#667085] max-w-md leading-relaxed">
                  El analizador extrae únicamente datos presentes en tu archivo, explica cláusulas
                  en lenguaje claro, señala posibles ausencias y prepara tu lista de preguntas para
                  el banco, abogado o notario.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="border-b border-[#EAECF0] pb-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#0C7A59]">
                      {docResult.documentTypeLabel}
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#0C192C]">
                      Resumen y hallazgos del documento
                    </h3>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-[#344054] leading-relaxed">
                  {docResult.documentSummary}
                </p>

                {docResult.extractedFacts.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#667085]">
                      Hechos extraídos del documento
                    </h4>
                    <div className="divide-y divide-[#EAECF0] rounded-xl border border-[#E4E7EC]">
                      {docResult.extractedFacts.map((fact, idx) => (
                        <div key={`${fact.label}-${idx}`} className="p-3 text-xs space-y-0.5">
                          <div className="flex justify-between gap-3">
                            <span className="font-semibold text-[#0C192C]">{fact.label}</span>
                            <span className="font-mono text-[#0C7A59] font-semibold">
                              {fact.value}
                            </span>
                          </div>
                          {fact.evidence && (
                            <p className="text-[11px] text-[#667085] italic">
                              Evidencia: «{fact.evidence}»
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {docResult.keyClauses.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#667085]">
                      Cláusulas relevantes en lenguaje claro
                    </h4>
                    <div className="space-y-2">
                      {docResult.keyClauses.map((clause, idx) => (
                        <div
                          key={`${clause.title}-${idx}`}
                          className="rounded-xl border border-[#E4E7EC] p-3 text-xs space-y-1"
                        >
                          <div className="font-semibold text-[#0C192C]">{clause.title}</div>
                          <p className="text-[#475467] leading-relaxed">
                            {clause.plainExplanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {docResult.reviewChecklist.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#667085]">
                      Puntos concretos a revisar con notario, abogado o banco
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-[#344054]">
                      {docResult.reviewChecklist.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {docResult.missingOrUnclear.length > 0 && (
                  <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-3.5 space-y-1.5">
                    <div className="text-xs font-semibold text-[#7A2E0E]">
                      Elementos ausentes o poco claros en el texto aportado
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-[#7A2E0E]">
                      {docResult.missingOrUnclear.map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="ft-card-subtle p-3.5 text-[11px] text-[#475467] leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0C192C] shrink-0 mt-0.5" />
                  <span>{docResult.legalBoundaryNotice}</span>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 6: FINAL PURCHASE REPORT PDF & DOWNLOADS */}
      {activeTab === 'report' && (
        <div className="space-y-6">
          <section className="ft-card p-6 sm:p-8 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#EAECF0] pb-5">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#0C7A59]">
                  Regenerable al instante desde tus datos reales
                </div>
                <h2 className="font-display text-xl font-bold text-[#0C192C]">
                  Informe Final de Compra de Vivienda (PDF Editorial · 10 secciones)
                </h2>
                <p className="text-xs sm:text-sm text-[#475467] max-w-2xl">
                  Consolida en un documento limpio y profesional tu vivienda analizada, impuestos,
                  financiación, comparativa bancaria, test de estrés, amortización anticipada,
                  viabilidad, riesgos, viviendas guardadas y el progreso de tus 9 etapas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportHomebuyerFinalReportPdf(workspace)}
                className="ft-btn-accent px-5 py-3 text-xs sm:text-sm shrink-0"
              >
                <FileDown className="h-4 w-4" />
                Descargar Informe Final PDF
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              {[
                '01. Resumen ejecutivo y veredicto',
                '02. Vivienda y perfil comprador',
                '03. Impuestos y gastos de cierre',
                '04. Financiación y liquidez',
                '05. Escenarios, ofertas y estrés',
                '06. Viabilidad y precio máximo',
                '07. Riesgos detectados',
                '08. Comparativa de viviendas',
                '09. Progreso checklist 9 etapas',
                '10. Conclusiones y aviso legal',
              ].map((sec) => (
                <div
                  key={sec}
                  className="ft-card-subtle px-3 py-2.5 font-medium text-[#0C192C]"
                >
                  {sec}
                </div>
              ))}
            </div>
          </section>

          {/* Classic server-protected exports (Excel CSV, TXT checklists, classic summary PDF) */}
          <section className="ft-card p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#0C192C]">
                Plantillas editables y descargas adicionales del Kit
              </h3>
              <p className="text-xs text-[#667085]">
                Descarga tus hojas de trabajo en formato compatible con Excel o texto plano.
              </p>
            </div>

            {downloadNotice && (
              <StatusBanner tone={downloadNotice.type === 'error' ? 'error' : 'success'}>
                {downloadNotice.text}
              </StatusBanner>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={downloadingFormat !== null}
                onClick={() => void handleServerDownload('csv')}
                className="ft-btn-secondary px-4 py-2.5 text-xs disabled:opacity-50"
              >
                {downloadingFormat === 'csv' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#0C7A59]" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4 text-[#0C7A59]" />
                )}
                Plantillas Excel (CSV)
              </button>
              <button
                type="button"
                disabled={downloadingFormat !== null}
                onClick={() => void handleServerDownload('txt')}
                className="ft-btn-secondary px-4 py-2.5 text-xs disabled:opacity-50"
              >
                {downloadingFormat === 'txt' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#475467]" />
                ) : (
                  <FileText className="h-4 w-4 text-[#475467]" />
                )}
                Checklists en texto (.txt)
              </button>
              <button
                type="button"
                disabled={downloadingFormat !== null}
                onClick={() => void handleServerDownload('pdf')}
                className="ft-btn-secondary px-4 py-2.5 text-xs disabled:opacity-50"
              >
                {downloadingFormat === 'pdf' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#475467]" />
                ) : (
                  <Home className="h-4 w-4 text-[#475467]" />
                )}
                Cuaderno clásico de checklists (PDF)
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
