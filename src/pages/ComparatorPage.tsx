import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { CloudSyncStatus } from '../hooks/useScenariosStore';
import { useAuth } from '../contexts/AuthContext';
import { BillingApiError, downloadProtectedComparatorCsv } from '../lib/billingApi';
import {
  AppRoute,
  MortgageInputs,
  formatEUR,
  formatPercentES,
} from '../utils/finance';
import {
  MAX_COMPARED_PROPERTIES,
  PropertyScenarioInput,
  SavedScenarioRecord,
  calculatePropertyScenario,
  formatIsoDateES,
  validatePropertyScenario,
} from '../utils/scenarios';
import { NumericInputField } from '../components/FormControls';
import {
  ComparedScenarioItem,
  ScenarioComparisonChart,
} from '../components/charts/ComparatorCharts';

interface ComparatorPageProps {
  scenarios: SavedScenarioRecord[];
  comparedScenarios: SavedScenarioRecord[];
  mortgageInputs: MortgageInputs;
  onAddScenario: (
    input: PropertyScenarioInput,
    addToComparator?: boolean
  ) => { ok: boolean; reason?: string };
  onImportFromMortgage: (
    mortgage: MortgageInputs,
    customName?: string
  ) => { ok: boolean; reason?: string };
  onUpdateScenario: (id: string, patch: Partial<PropertyScenarioInput>) => void;
  onToggleComparator: (id: string) => { ok: boolean; reason?: string };
  onDeleteScenario: (id: string) => void;
  onResetScenarios: () => void;
  onLoadIntoMortgage: (input: PropertyScenarioInput) => void;
  onNavigate: (route: AppRoute) => void;
  canExportCsv?: boolean;
  canManageHistory?: boolean;
  syncStatus?: CloudSyncStatus;
  syncError?: string | null;
  onOpenAuth?: () => void;
}

const EMPTY_SCENARIO_FORM: PropertyScenarioInput = {
  name: '',
  propertyPrice: 240000,
  downPaymentAvailable: 48000,
  expenseRatePercent: 10,
  annualInterestRate: 3.1,
  durationYears: 30,
};

export const ComparatorPage: React.FC<ComparatorPageProps> = ({
  scenarios,
  comparedScenarios,
  mortgageInputs,
  onAddScenario,
  onImportFromMortgage,
  onUpdateScenario,
  onToggleComparator,
  onDeleteScenario,
  onResetScenarios,
  onLoadIntoMortgage,
  onNavigate,
  canExportCsv = true,
  canManageHistory = true,
  syncStatus = 'local',
  syncError = null,
  onOpenAuth,
}) => {
  const { user } = useAuth();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] =
    useState<PropertyScenarioInput>(EMPTY_SCENARIO_FORM);
  const [addToComparatorOnCreate, setAddToComparatorOnCreate] = useState(true);
  const [exportingMode, setExportingMode] = useState<'compared' | 'all' | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    type: 'info' | 'warning' | 'success';
    text: string;
  } | null>(null);

  const comparedItems: ComparedScenarioItem[] = useMemo(
    () =>
      comparedScenarios.map((record) => ({
        record,
        result: calculatePropertyScenario(record.input),
      })),
    [comparedScenarios]
  );

  const lowestMonthly = useMemo(() => {
    if (comparedItems.length === 0) return null;
    return Math.min(...comparedItems.map((i) => i.result.monthlyPayment));
  }, [comparedItems]);

  const lowestTotalCost = useMemo(() => {
    if (comparedItems.length === 0) return null;
    return Math.min(...comparedItems.map((i) => i.result.totalEstimatedCost));
  }, [comparedItems]);

  const formValidationErrors = useMemo(
    () => validatePropertyScenario(formState),
    [formState]
  );
  const formPreview = useMemo(
    () => calculatePropertyScenario(formState),
    [formState]
  );

  const showNotice = (
    type: 'info' | 'warning' | 'success',
    text: string
  ) => {
    setFeedback({ type, text });
  };

  const openCreateForm = () => {
    setEditingId(null);
    setFormState({
      name: `Vivienda ${scenarios.length + 1}`,
      propertyPrice: mortgageInputs.propertyPrice,
      downPaymentAvailable: Math.round(
        (mortgageInputs.propertyPrice *
          (100 - mortgageInputs.financingPercentage)) /
          100
      ),
      expenseRatePercent: mortgageInputs.estimatedExpenseRate,
      annualInterestRate: mortgageInputs.annualInterestRate,
      durationYears: mortgageInputs.durationYears,
    });
    setAddToComparatorOnCreate(
      comparedScenarios.length < MAX_COMPARED_PROPERTIES
    );
    setFormOpen(true);
  };

  const openEditForm = (record: SavedScenarioRecord) => {
    setEditingId(record.id);
    setFormState({ ...record.input });
    setFormOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (formValidationErrors.length > 0) {
      showNotice(
        'warning',
        'Corrige los campos marcados antes de guardar el escenario.'
      );
      return;
    }

    const cleaned: PropertyScenarioInput = {
      ...formState,
      name: formState.name.trim(),
    };

    if (editingId) {
      onUpdateScenario(editingId, cleaned);
      showNotice('success', `Escenario "${cleaned.name}" actualizado.`);
    } else {
      const outcome = onAddScenario(cleaned, addToComparatorOnCreate);
      showNotice(
        outcome.reason ? 'warning' : 'success',
        outcome.reason ?? `Escenario "${cleaned.name}" guardado.`
      );
    }
    setFormOpen(false);
    setEditingId(null);
  };

  const handleImportCurrent = () => {
    const outcome = onImportFromMortgage(mortgageInputs);
    showNotice(
      outcome.reason ? 'warning' : 'success',
      outcome.reason ??
        'Tu simulación actual de la calculadora de hipoteca se ha guardado como nuevo escenario.'
    );
  };

  const handleToggle = (id: string) => {
    const res = onToggleComparator(id);
    if (!res.ok && res.reason) {
      showNotice('warning', res.reason);
    }
  };

  const handleExportCsv = async (mode: 'compared' | 'all') => {
    if (exportingMode) return;
    const dataset = mode === 'compared' ? comparedScenarios : scenarios;
    if (dataset.length === 0) {
      showNotice('warning', 'No hay escenarios disponibles para exportar.');
      return;
    }
    setExportingMode(mode);
    try {
      await downloadProtectedComparatorCsv(user, mode, dataset);
      showNotice(
        'success',
        `Exportado archivo CSV compatible con Excel (${dataset.length} ${
          dataset.length === 1 ? 'escenario' : 'escenarios'
        }).`
      );
    } catch (error) {
      const msg =
        error instanceof BillingApiError
          ? error.message
          : 'No se pudo exportar el archivo CSV desde el servidor.';
      showNotice('warning', msg);
    } finally {
      setExportingMode(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            FinanTool Premium · Comparador e historial en la nube
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Comparador de hasta 5 viviendas e historial de escenarios
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Contrasta precio, entrada disponible, gastos e impuestos, cuota mensual y coste total
            de cada inmueble en paralelo, guarda tus variantes y expórtalas a Excel en CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleImportCurrent}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <FolderPlus className="h-4 w-4 text-[#0E7C5B]" />
            Importar simulación actual
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Plus className="h-4 w-4" />
            Nueva vivienda
          </button>
        </div>
      </div>

      {/* Estado de sincronización en la nube / local */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          {syncStatus === 'synced' || syncStatus === 'syncing' ? (
            <Cloud className="h-4 w-4 text-[#0E7C5B] shrink-0" />
          ) : (
            <CloudOff className="h-4 w-4 text-slate-400 shrink-0" />
          )}
          <span>
            {syncStatus === 'synced' &&
              'Escenarios sincronizados con tu cuenta en la nube y respaldados localmente.'}
            {syncStatus === 'syncing' &&
              'Sincronizando escenarios con tu cuenta...'}
            {syncStatus === 'unverified' &&
              'Guardado local activo. Verifica tu correo electrónico para activar la sincronización en la nube.'}
            {syncStatus === 'error' &&
              (syncError ||
                'Error de sincronización con la nube. Tus datos permanecen guardados en este navegador.')}
            {syncStatus === 'local' &&
              'Guardado solo en este navegador. Inicia sesión para sincronizar tus viviendas entre dispositivos.'}
          </span>
        </div>
        {onOpenAuth && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="self-start sm:self-auto font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap shrink-0"
          >
            {syncStatus === 'local'
              ? 'Iniciar sesión'
              : syncStatus === 'unverified'
                ? 'Verificar cuenta'
                : 'Gestionar cuenta'}
          </button>
        )}
      </div>

      {/* Mensaje de feedback operativo */}
      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm ${
            feedback.type === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-slate-200 bg-slate-50 text-slate-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'warning' ? (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#0E7C5B]" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Formulario Crear / Editar Escenario */}
      {formOpen && (
        <section
          aria-labelledby="scenario-editor-title"
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2
                id="scenario-editor-title"
                className="font-display text-lg font-bold text-[#0B1B32]"
              >
                {editingId ? 'Editar escenario guardado' : 'Añadir nueva vivienda'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Los cálculos de hipoteca, cuota y coste total se actualizan al instante.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="self-start sm:self-auto text-xs font-medium text-slate-500 hover:text-[#0B1B32]"
            >
              Cancelar
            </button>
          </div>

          <form onSubmit={handleSaveForm} className="space-y-6">
            <div className="space-y-2">
              <label
                htmlFor="scenario-name-input"
                className="block text-sm font-medium text-[#0B1B32]"
              >
                Nombre identificativo del inmueble o escenario
              </label>
              <input
                id="scenario-name-input"
                type="text"
                maxLength={80}
                value={formState.name}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Ej. Piso Tetuán · Tipo fijo 2,95 %"
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1B32] focus:border-[#0E7C5B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              <NumericInputField
                label="Precio de compra"
                unit="EUR"
                value={formState.propertyPrice}
                onChange={(val) =>
                  setFormState((prev) => ({ ...prev, propertyPrice: val }))
                }
                min={1000}
                max={10000000}
                step={1000}
              />
              <NumericInputField
                label="Entrada disponible"
                unit="EUR"
                value={formState.downPaymentAvailable}
                onChange={(val) =>
                  setFormState((prev) => ({ ...prev, downPaymentAvailable: val }))
                }
                min={0}
                max={10000000}
                step={500}
                helper="No incluye impuestos ni gastos de notaría."
              />
              <NumericInputField
                label="Gastos e impuestos"
                unit="%"
                value={formState.expenseRatePercent}
                onChange={(val) =>
                  setFormState((prev) => ({ ...prev, expenseRatePercent: val }))
                }
                min={0}
                max={30}
                step={0.1}
                isAssumption
              />
              <NumericInputField
                label="Tipo de interés anual"
                unit="%"
                value={formState.annualInterestRate}
                onChange={(val) =>
                  setFormState((prev) => ({ ...prev, annualInterestRate: val }))
                }
                min={0}
                max={25}
                step={0.05}
                isAssumption
              />
              <NumericInputField
                label="Plazo hipotecario"
                unit="años"
                value={formState.durationYears}
                onChange={(val) =>
                  setFormState((prev) => ({ ...prev, durationYears: val }))
                }
                min={1}
                max={40}
                step={1}
              />

              {/* Vista previa en tiempo real */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between space-y-2">
                <div className="text-xs font-medium text-slate-500">
                  Previsión inmediata
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600">Importe hipoteca</span>
                    <span className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                      {formatEUR(formPreview.loanAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600">Cuota mensual</span>
                    <span className="font-mono font-semibold text-[#0E7C5B] tabular-nums">
                      {formatEUR(formPreview.monthlyPayment, 2)}/mes
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600">Coste total estimado</span>
                    <span className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                      {formatEUR(formPreview.totalEstimatedCost)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {!editingId && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addToComparatorOnCreate}
                  onChange={(e) => setAddToComparatorOnCreate(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0E7C5B] focus:ring-[#0E7C5B]"
                />
                <span>
                  Añadir directamente al comparador activo ({comparedScenarios.length}/
                  {MAX_COMPARED_PROPERTIES} ocupados)
                </span>
              </label>
            )}

            {formValidationErrors.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-1 text-xs text-red-800">
                <div className="font-semibold">Revisa los valores introducidos:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {formValidationErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0B1B32] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#162D4C] transition-colors"
              >
                {editingId ? 'Guardar cambios' : 'Guardar escenario'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* SECCIÓN 1: COMPARADOR DE HASTA 5 VIVIENDAS */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0B1B32]">
              01. Comparador paralelo ({comparedItems.length}/{MAX_COMPARED_PROPERTIES} viviendas)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Activa o desactiva escenarios en tu historial inferior para compararlos lado a lado.
            </p>
          </div>

          {/* Exportación CSV */}
          {canExportCsv && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportCsv('compared')}
                disabled={comparedItems.length === 0 || exportingMode !== null}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#0E7C5B]" />
                {exportingMode === 'compared'
                  ? 'Exportando...'
                  : 'Exportar comparador CSV'}
              </button>
              <button
                type="button"
                onClick={() => void handleExportCsv('all')}
                disabled={scenarios.length === 0 || exportingMode !== null}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-slate-600" />
                {exportingMode === 'all'
                  ? 'Exportando...'
                  : 'Exportar historial completo CSV'}
              </button>
            </div>
          )}
        </div>

        {comparedItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
            <p className="font-display text-base font-semibold text-[#0B1B32]">
              No hay viviendas activas en el comparador
            </p>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Selecciona hasta 5 escenarios en tu historial guardado o crea una nueva vivienda para
              comparar su cuota mensual y coste total.
            </p>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B664B]"
            >
              <Plus className="h-4 w-4" />
              Crear vivienda para comparar
            </button>
          </div>
        ) : (
          <>
            {/* Tabla comparativa en escritorio */}
            <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3.5 px-5 text-xs font-semibold text-slate-600 min-w-[200px]">
                        Métrica financiera
                      </th>
                      {comparedItems.map(({ record }) => (
                        <th
                          key={record.id}
                          className="py-3.5 px-4 text-xs font-semibold text-[#0B1B32] min-w-[165px] align-top"
                        >
                          <div className="space-y-1.5">
                            <div className="font-display text-sm font-bold leading-snug">
                              {record.input.name}
                            </div>
                            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
                              <button
                                type="button"
                                onClick={() => openEditForm(record)}
                                className="hover:text-[#0B1B32] underline"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggle(record.id)}
                                className="hover:text-red-700 underline"
                              >
                                Quitar
                              </button>
                            </div>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Precio de compra
                      </td>
                      {comparedItems.map(({ record }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0B1B32]"
                        >
                          {formatEUR(record.input.propertyPrice)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Entrada disponible
                      </td>
                      {comparedItems.map(({ record }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums text-slate-700"
                        >
                          {formatEUR(record.input.downPaymentAvailable)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Gastos e impuestos estimados
                      </td>
                      {comparedItems.map(({ record, result }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums text-slate-700"
                        >
                          <div>{formatEUR(result.estimatedExpenses)}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatPercentES(record.input.expenseRatePercent, 2)} sobre precio
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-slate-50/60">
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Liquidez inicial necesaria
                      </td>
                      {comparedItems.map(({ record, result }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums font-medium text-[#0B1B32]"
                        >
                          {formatEUR(result.totalInitialCashNeeded)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Importe de hipoteca
                      </td>
                      {comparedItems.map(({ record, result }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums text-[#0B1B32]"
                        >
                          <div>{formatEUR(result.loanAmount)}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatPercentES(result.financingPercentage, 1)} financiación
                          </div>
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-emerald-50/40">
                      <td className="py-3.5 px-5 font-semibold text-[#0B1B32]">
                        Cuota mensual
                      </td>
                      {comparedItems.map(({ record, result }) => {
                        const isBest =
                          lowestMonthly !== null &&
                          Math.abs(result.monthlyPayment - lowestMonthly) < 0.01;
                        return (
                          <td
                            key={record.id}
                            className="py-3.5 px-4 font-mono tabular-nums"
                          >
                            <div
                              className={`text-base font-bold ${
                                isBest ? 'text-[#0E7C5B]' : 'text-[#0B1B32]'
                              }`}
                            >
                              {formatEUR(result.monthlyPayment, 2)}/mes
                            </div>
                            {isBest && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-[#0E7C5B] mt-0.5">
                                <Award className="h-3 w-3" />
                                Menor cuota
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Tipo de interés anual
                      </td>
                      {comparedItems.map(({ record }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums text-slate-700"
                        >
                          {formatPercentES(record.input.annualInterestRate, 2)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">Plazo</td>
                      {comparedItems.map(({ record }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums text-slate-700"
                        >
                          {record.input.durationYears} años
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 px-5 font-medium text-slate-700">
                        Intereses totales del préstamo
                      </td>
                      {comparedItems.map(({ record, result }) => (
                        <td
                          key={record.id}
                          className="py-3 px-4 font-mono tabular-nums text-slate-600"
                        >
                          {formatEUR(result.totalInterestPaid)}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-slate-50/80">
                      <td className="py-3.5 px-5 font-semibold text-[#0B1B32]">
                        Coste total estimado
                        <div className="text-[11px] font-normal text-slate-500">
                          Entrada + gastos + capital + intereses
                        </div>
                      </td>
                      {comparedItems.map(({ record, result }) => {
                        const isBest =
                          lowestTotalCost !== null &&
                          Math.abs(result.totalEstimatedCost - lowestTotalCost) < 1;
                        return (
                          <td
                            key={record.id}
                            className="py-3.5 px-4 font-mono tabular-nums"
                          >
                            <div
                              className={`font-bold ${
                                isBest ? 'text-[#0E7C5B]' : 'text-[#0B1B32]'
                              }`}
                            >
                              {formatEUR(result.totalEstimatedCost)}
                            </div>
                            {isBest && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-[#0E7C5B] mt-0.5">
                                <Award className="h-3 w-3" />
                                Menor coste total
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tarjetas apiladas en móvil */}
            <div className="grid grid-cols-1 gap-4 md:hidden">
              {comparedItems.map(({ record, result }) => {
                const isBestMonthly =
                  lowestMonthly !== null &&
                  Math.abs(result.monthlyPayment - lowestMonthly) < 0.01;
                const isBestTotal =
                  lowestTotalCost !== null &&
                  Math.abs(result.totalEstimatedCost - lowestTotalCost) < 1;
                return (
                  <article
                    key={record.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#0B1B32]">
                          {record.input.name}
                        </h3>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold">
                          {isBestMonthly && (
                            <span className="text-[#0E7C5B]">Menor cuota mensual</span>
                          )}
                          {isBestTotal && (
                            <span className="text-[#0E7C5B]">Menor coste total</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggle(record.id)}
                        className="text-xs font-medium text-slate-500 hover:text-red-700 shrink-0"
                      >
                        Quitar
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-slate-500">Precio compra</div>
                        <div className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                          {formatEUR(record.input.propertyPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Entrada disponible</div>
                        <div className="font-mono font-semibold text-[#0B1B32] tabular-nums">
                          {formatEUR(record.input.downPaymentAvailable)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Gastos e impuestos</div>
                        <div className="font-mono font-medium text-slate-700 tabular-nums">
                          {formatEUR(result.estimatedExpenses)} (
                          {formatPercentES(record.input.expenseRatePercent, 2)})
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Importe hipoteca</div>
                        <div className="font-mono font-medium text-slate-700 tabular-nums">
                          {formatEUR(result.loanAmount)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Cuota mensual</div>
                        <div className="font-mono font-bold text-[#0E7C5B] tabular-nums">
                          {formatEUR(result.monthlyPayment, 2)}/mes
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Interés y plazo</div>
                        <div className="font-mono font-medium text-slate-700 tabular-nums">
                          {formatPercentES(record.input.annualInterestRate, 2)} ·{' '}
                          {record.input.durationYears} años
                        </div>
                      </div>
                      <div className="col-span-2 border-t border-slate-100 pt-2 flex justify-between items-baseline">
                        <span className="font-semibold text-[#0B1B32]">
                          Coste total estimado
                        </span>
                        <span className="font-mono font-bold text-[#0B1B32] tabular-nums">
                          {formatEUR(result.totalEstimatedCost)}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Comparación visual de resultados */}
            <ScenarioComparisonChart items={comparedItems} />
          </>
        )}
      </section>

      {/* SECCIÓN 2: HISTORIAL DE ESCENARIOS GUARDADOS */}
      {canManageHistory && (
      <section className="space-y-5 border-t border-slate-200 pt-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0B1B32]">
              02. Historial de escenarios guardados ({scenarios.length})
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Edita cualquiera de tus simulaciones, consulta cuándo las creaste o modifícalas en tu
              calculadora principal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onResetScenarios();
              showNotice(
                'info',
                'Se han restaurado los escenarios de ejemplo iniciales.'
              );
            }}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-medium text-slate-500 hover:text-[#0B1B32]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar ejemplos
          </button>
        </div>

        {scenarios.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[#0B1B32]">
              Tu historial de escenarios está vacío.
            </p>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B1B32] px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" />
              Añadir primer escenario
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {scenarios.map((record) => {
              const calc = calculatePropertyScenario(record.input);
              return (
                <article
                  key={record.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-base font-bold text-[#0B1B32]">
                        {record.input.name}
                      </h3>
                      {record.inComparator && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E7C5B]">
                          <Check className="h-3.5 w-3.5" />
                          Activo en comparador
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 font-mono tabular-nums">
                      <span>Precio: {formatEUR(record.input.propertyPrice)}</span>
                      <span>Entrada: {formatEUR(record.input.downPaymentAvailable)}</span>
                      <span>Hipoteca: {formatEUR(calc.loanAmount)}</span>
                      <span className="font-semibold text-[#0B1B32]">
                        Cuota: {formatEUR(calc.monthlyPayment, 2)}/mes
                      </span>
                      <span>
                        {formatPercentES(record.input.annualInterestRate, 2)} ·{' '}
                        {record.input.durationYears} años
                      </span>
                      <span>Total: {formatEUR(calc.totalEstimatedCost)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span>Creado: {formatIsoDateES(record.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Última modificación: {formatIsoDateES(record.updatedAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggle(record.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        record.inComparator
                          ? 'border-[#0E7C5B] bg-emerald-50 text-[#0E7C5B] hover:bg-emerald-100'
                          : 'border-slate-200 bg-white text-[#0B1B32] hover:bg-slate-50'
                      }`}
                    >
                      {record.inComparator ? 'En comparador' : 'Comparar'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(record)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onLoadIntoMortgage(record.input);
                        onNavigate('hipoteca');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0B1B32] hover:bg-slate-50 whitespace-nowrap"
                    >
                      Cargar en hipoteca
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onDeleteScenario(record.id);
                        showNotice(
                          'info',
                          `Escenario "${record.input.name}" eliminado del historial.`
                        );
                      }}
                      aria-label={`Eliminar escenario ${record.input.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Nota informativa */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 text-xs text-slate-600 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p>
          <strong className="text-[#0B1B32]">Formato Excel (CSV):</strong> los archivos exportados
          utilizan codificación UTF-8 con BOM, separador punto y coma (;) y coma decimal para abrir
          directamente columnas y cifras numéricas en Microsoft Excel en español.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('kit')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline whitespace-nowrap shrink-0"
        >
          Ir al Kit de Compra
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </section>
    </div>
  );
};
