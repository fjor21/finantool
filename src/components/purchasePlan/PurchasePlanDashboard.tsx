import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Copy,
  Edit3,
  FileDown,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  type AppRoute,
  NUMERIC_LIMITS,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../../utils/finance';
import {
  MAX_FREE_COMPLETED_TASKS,
  type PurchasePlanInputs,
  type PurchasePlanSavingsSnapshot,
  calculatePurchasePlan,
  comparePurchasePlans,
} from '../../utils/purchasePlanEngine';
import { type UserEntitlements, canAccessFeature } from '../../utils/entitlements';
import { type PurchasePlanSyncStatus } from '../../hooks/usePurchasePlansStore';
import { PurchasePlanSavingsChart } from '../charts/PurchasePlanCharts';
import { BreakdownRow, NumericInputField } from '../FormControls';
import type { CloudSyncBlockedField } from '../../lib/cloudSyncLimits';

interface PurchasePlanDashboardProps {
  plans: PurchasePlanInputs[];
  activePlan: PurchasePlanInputs;
  activeSnapshots: PurchasePlanSavingsSnapshot[];
  entitlements: UserEntitlements;
  syncStatus: PurchasePlanSyncStatus;
  syncError: string | null;
  blockedFields?: CloudSyncBlockedField[];
  lastSavedAt: string | null;
  isAuthenticated: boolean;
  emailVerified: boolean;
  pdfLoading: boolean;
  pdfError: string | null;
  onSelectPlan: (planId: string) => void;
  onUpdatePlan: (patch: Partial<PurchasePlanInputs>) => void;
  onOpenWizard: () => void;
  onSyncFromCalculators: () => void;
  onToggleTask: (taskId: string) => { ok: boolean; reason?: string };
  onCreateScenario: (
    seed?: Partial<PurchasePlanInputs>
  ) => { ok: boolean; reason?: string; created?: PurchasePlanInputs };
  onDeleteScenario: (planId: string) => { ok: boolean; reason?: string };
  onAddSnapshot: (
    monthLabel: string,
    amountEur: number,
    note: string
  ) => Promise<{ ok: boolean; reason?: string }>;
  onRemoveSnapshot: (entryId: string) => Promise<void>;
  onDownloadPdf: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode?: 'login' | 'register', contextMessage?: string) => void;
}

export const PurchasePlanDashboard: React.FC<PurchasePlanDashboardProps> = ({
  plans,
  activePlan,
  activeSnapshots,
  entitlements,
  syncStatus,
  syncError,
  blockedFields = [],
  lastSavedAt,
  isAuthenticated,
  emailVerified,
  pdfLoading,
  pdfError,
  onSelectPlan,
  onUpdatePlan,
  onOpenWizard,
  onSyncFromCalculators,
  onToggleTask,
  onCreateScenario,
  onDeleteScenario,
  onAddSnapshot,
  onRemoveSnapshot,
  onDownloadPdf,
  onNavigate,
  onOpenAuth,
}) => {
  const [showComparePanel, setShowComparePanel] = useState(false);
  const [showTaxEditor, setShowTaxEditor] = useState(false);
  const [showNewScenarioForm, setShowNewScenarioForm] = useState(false);
  const [newScenarioName, setNewScenarioName] = useState('');
  const [newScenarioPrice, setNewScenarioPrice] = useState(
    activePlan.targetPropertyPrice
  );
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const [snapMonth, setSnapMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [snapAmount, setSnapAmount] = useState(activePlan.currentSavings);
  const [snapNote, setSnapNote] = useState('');

  const isPremium = entitlements.activePlan === 'premium';
  const canMultiPlan = canAccessFeature(entitlements, 'purchase_plan_multi');
  const canAdvanced = canAccessFeature(entitlements, 'purchase_plan_advanced');
  const canPdf = canAccessFeature(entitlements, 'purchase_plan_pdf');
  const canHistory = canAccessFeature(entitlements, 'purchase_plan_history');
  const canFullTasks = canAccessFeature(entitlements, 'purchase_plan_tasks_full');

  const calc = useMemo(() => calculatePurchasePlan(activePlan), [activePlan]);
  const comparisonRows = useMemo(() => comparePurchasePlans(plans), [plans]);

  const completedFreeCount = calc.tasks.filter(
    (t) => t.tier === 'free' && t.completed
  ).length;
  const completedTotalCount = calc.tasks.filter((t) => t.completed).length;

  const effortStatusMeta =
    calc.effortLevel === 'healthy'
      ? {
          label: 'Esfuerzo saludable (<= 30 %)',
          colorClass: 'text-[#0C7A59]',
          boxClass: 'border-[#BCE3D6] bg-[#ECF7F3]',
          Icon: CheckCircle2,
        }
      : calc.effortLevel === 'caution'
        ? {
            label: 'Esfuerzo moderado (30 % - 35 %)',
            colorClass: 'text-[#B54708]',
            boxClass: 'border-[#F5D6A7] bg-[#FFFAEB]',
            Icon: AlertTriangle,
          }
        : {
            label: 'Esfuerzo exigente (> 35 %)',
            colorClass: 'text-[#B42318]',
            boxClass: 'border-[#F5C2C0] bg-[#FEF3F2]',
            Icon: AlertCircle,
          };

  const syncStatusText = (() => {
    if (!isAuthenticated) {
      return 'Guardado en este navegador · Inicia sesión para guardar tu plan en tu cuenta';
    }
    if (!emailVerified) {
      return 'Correo pendiente de verificación · Guardado local activo';
    }
    if (syncStatus === 'syncing' || syncStatus === 'loading') {
      return 'Sincronizando plan con tu cuenta...';
    }
    if (syncStatus === 'synced') {
      return lastSavedAt
        ? `Guardado automáticamente en tu cuenta (${new Date(lastSavedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })})`
        : 'Sincronizado en tu cuenta';
    }
    if (syncStatus === 'blocked') {
      return `Sincronización bloqueada (${blockedFields.length || 1} ${blockedFields.length === 1 ? 'campo' : 'campos'}) · Copia local íntegra`;
    }
    if (syncStatus === 'rules_pending') {
      return 'Copia local activa (pendiente de desplegar reglas Firestore de Mi plan de compra)';
    }
    if (syncStatus === 'error') {
      return 'Copia local activa (error temporal de conexión con la nube)';
    }
    return 'Guardado automático activo';
  })();

  const handleCreateScenarioSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreateScenario({
      name: newScenarioName.trim() || undefined,
      targetPropertyPrice: Math.max(10000, newScenarioPrice),
    });
    if (!res.ok && res.reason) {
      setActionFeedback(res.reason);
      return;
    }
    setShowNewScenarioForm(false);
    setNewScenarioName('');
    setActionFeedback('Nuevo escenario de compra creado y seleccionado.');
  };

  const handleAddSnapshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onAddSnapshot(snapMonth, snapAmount, snapNote);
    if (!res.ok && res.reason) {
      setActionFeedback(res.reason);
      return;
    }
    setSnapNote('');
    setActionFeedback('Registro mensual de ahorro añadido.');
  };

  return (
    <div className="space-y-6">
      {/* Cabecera del plan y barra de acciones */}
      <section className="ft-card p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="ft-kicker">
                Mi plan de compra · {isPremium ? 'FinanTool Premium' : 'Plan Gratuito'}
              </span>
              <span className="text-[#D0D5DD]" aria-hidden="true">
                |
              </span>
              <span className="text-[#667085]">{syncStatusText}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0C192C]">
                {activePlan.name}
              </h1>
              {plans.length > 1 && (
                <select
                  aria-label="Seleccionar escenario de plan de compra"
                  value={activePlan.id}
                  onChange={(e) => onSelectPlan(e.target.value)}
                  className="rounded-lg border border-[#D0D5DD] bg-[#F7F8FA] px-3 py-1.5 text-xs font-semibold text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatEUR(p.targetPropertyPrice)})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[#475467]">
              {activePlan.community} ·{' '}
              {activePlan.propertyType === 'second-hand'
                ? 'Vivienda de segunda mano'
                : 'Obra nueva'}{' '}
              · {activePlan.buyersCount === 1 ? '1 comprador' : '2 compradores'} ·
              Fecha objetivo:{' '}
              <span className="font-mono font-medium text-[#0C192C]">
                {activePlan.targetPurchaseDate}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenWizard}
              className="ft-btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5 text-[#0C7A59]" />
              Editar datos
            </button>

            <button
              type="button"
              onClick={() => {
                onSyncFromCalculators();
                setActionFeedback(
                  'Datos importados desde tus calculadoras de Hipoteca, Gastos y Ahorro.'
                );
              }}
              className="ft-btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#0C7A59]" />
              Sincronizar calculadoras
            </button>

            <button
              type="button"
              onClick={() => {
                if (!canMultiPlan) {
                  setShowComparePanel(true);
                  return;
                }
                setShowComparePanel((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                showComparePanel
                  ? 'border-[#0C192C] bg-[#0C192C] text-white'
                  : 'border-[#E4E7EC] bg-white text-[#0C192C] hover:bg-[#F7F8FA]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Comparar objetivos
              {!canMultiPlan && <Lock className="h-3 w-3 text-[#98A2B3]" />}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!canMultiPlan) {
                  setActionFeedback(
                    'Crear varios escenarios está incluido en FinanTool Premium (7,99 €/mes).'
                  );
                  return;
                }
                setNewScenarioPrice(activePlan.targetPropertyPrice);
                setShowNewScenarioForm((prev) => !prev);
              }}
              className="ft-btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#0C7A59]" />
              Nuevo escenario
              {!canMultiPlan && <Lock className="h-3 w-3 text-[#98A2B3]" />}
            </button>

            <button
              type="button"
              disabled={pdfLoading}
              onClick={onDownloadPdf}
              className="ft-btn-primary px-4 py-2 text-xs disabled:opacity-60 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5 text-[#6FE3B9]" />
              {pdfLoading ? 'Generando PDF...' : 'Informe PDF'}
              {!canPdf && <Lock className="h-3 w-3 text-[#D0D5DD]" />}
            </button>
          </div>
        </div>

        {/* Avisos de cuenta, reglas o feedback */}
        {!isAuthenticated && (
          <div className="rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#475467]">
              Estás editando en modo invitado. Crea una cuenta gratuita para guardar y
              recuperar «Mi plan de compra» desde cualquier dispositivo.
            </span>
            <button
              type="button"
              onClick={() =>
                onOpenAuth(
                  'register',
                  'Crea tu cuenta gratuita en FinanTool para guardar tu plan de compra en la nube.'
                )
              }
              className="font-semibold text-[#0C7A59] hover:underline whitespace-nowrap"
            >
              Guardar en mi cuenta
            </button>
          </div>
        )}

        {(syncError || pdfError || actionFeedback) && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs space-y-2 ${
              syncStatus === 'blocked' && !pdfError
                ? 'border-[#FCD34D] bg-[#FFFBEB] text-[#78350F]'
                : 'border-[#E6ECE9] bg-[#F5F8F6] text-[#334155]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={syncStatus === 'blocked' && !pdfError ? 'font-semibold' : undefined}>
                {pdfError || syncError || actionFeedback}
              </span>
              {actionFeedback && !canMultiPlan && (
                <button
                  type="button"
                  onClick={() => onNavigate('precios')}
                  className="font-semibold text-[#0D9468] hover:underline whitespace-nowrap"
                >
                  Ver FinanTool Premium (7,99 €/mes)
                </button>
              )}
            </div>
            {syncStatus === 'blocked' && !pdfError && blockedFields.length > 0 && (
              <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-[#92400E]">
                {blockedFields.map((bf) => (
                  <li key={`${bf.field}-${bf.reason}`}>{bf.reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Formulario inline para crear nuevo escenario (Premium) */}
        {showNewScenarioForm && canMultiPlan && (
          <form
            onSubmit={handleCreateScenarioSubmit}
            className="rounded-xl border border-[#E4E7EC] bg-[#F7F8FA] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#0C192C]">
                Nombre del escenario
              </label>
              <input
                type="text"
                maxLength={100}
                value={newScenarioName}
                onChange={(e) => setNewScenarioName(e.target.value)}
                placeholder="Ej. Piso 3 dorm. zona norte"
                className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
              />
            </div>
            <NumericInputField
              label="Precio objetivo (€)"
              value={newScenarioPrice}
              onChange={setNewScenarioPrice}
              min={10000}
              max={NUMERIC_LIMITS.propertyPriceMax}
              step={1000}
              unit="EUR"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="ft-btn-accent px-4 py-2.5 text-xs whitespace-nowrap"
              >
                Crear y abrir
              </button>
              <button
                type="button"
                onClick={() => setShowNewScenarioForm(false)}
                className="ft-btn-secondary px-3 py-2.5 text-xs whitespace-nowrap"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Panel comparador de objetivos (cuando está activo) */}
      {showComparePanel && (
        <section className="ft-card p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0C192C]">
                Comparador de objetivos inmobiliarios
              </h2>
              <p className="text-xs text-[#475467]">
                Contrasta distintos precios, comunidades o porcentajes de financiación
                en tus planes guardados.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowComparePanel(false)}
              className="text-xs font-semibold text-[#667085] hover:text-[#0C192C]"
            >
              Cerrar comparador
            </button>
          </div>

          {canMultiPlan ? (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E7EC] text-[#667085]">
                      <th className="py-2.5 pr-4 font-semibold">Escenario</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Precio</th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        Liquidez total
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right">Falta</th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        Fecha est.
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        Cuota / mes
                      </th>
                      <th className="py-2.5 pl-3 font-semibold text-right">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0]">
                    {comparisonRows.map((row) => {
                      const isCurrent = row.planId === activePlan.id;
                      return (
                        <tr
                          key={row.planId}
                          className={isCurrent ? 'bg-[#ECF7F3]/50' : ''}
                        >
                          <td className="py-3 pr-4">
                            <div className="font-semibold text-[#0C192C]">
                              {row.name}
                            </div>
                            <div className="text-[11px] text-[#667085]">
                              {row.community} ·{' '}
                              {row.propertyType === 'second-hand'
                                ? '2.ª mano'
                                : 'Obra nueva'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#344054]">
                            {formatEUR(row.targetPropertyPrice)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-[#0C192C] tabular-nums">
                            {formatEUR(row.totalCashNeeded)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#344054]">
                            {row.capitalShortfall > 0
                              ? formatEUR(row.capitalShortfall)
                              : 'Cubierto'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#344054]">
                            {row.estimatedCompletionLabel}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-[#0C7A59] tabular-nums">
                            {formatEUR(row.estimatedMonthlyMortgagePayment, 0)}
                            {row.incomeEffortPercent !== null && (
                              <span className="block text-[11px] text-[#667085] font-normal">
                                {formatPercentES(row.incomeEffortPercent, 1)} ing.
                              </span>
                            )}
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {!isCurrent && (
                                <button
                                  type="button"
                                  onClick={() => onSelectPlan(row.planId)}
                                  className="font-semibold text-[#0C7A59] hover:underline"
                                >
                                  Abrir
                                </button>
                              )}
                              <button
                                type="button"
                                title="Duplicar escenario"
                                onClick={() => {
                                  const source = plans.find(
                                    (p) => p.id === row.planId
                                  );
                                  if (source) {
                                    onCreateScenario({
                                      ...source,
                                      name: `${source.name} (copia)`,
                                    });
                                  }
                                }}
                                className="text-[#667085] hover:text-[#0C192C]"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              {row.planId !== 'primary' && (
                                <button
                                  type="button"
                                  title="Eliminar escenario"
                                  onClick={() => onDeleteScenario(row.planId)}
                                  className="text-[#98A2B3] hover:text-[#B42318]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="ft-card-subtle p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#0C192C]">
                  Compara múltiples viviendas y presupuestos en FinanTool Premium
                </div>
                <p className="text-xs text-[#475467]">
                  El plan gratuito incluye 1 plan de compra completo. Con Premium (7,99 €/mes)
                  puedes crear múltiples escenarios y comparar fechas de compra y cuotas lado a lado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('precios')}
                className="ft-btn-accent px-4 py-2.5 text-xs whitespace-nowrap shrink-0"
              >
                Activar Premium
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* 1. Resumen principal (4 KPIs clave) */}
      <section aria-label="Resumen principal de Mi plan de compra" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ft-card p-5 space-y-1.5">
          <div className="text-xs text-[#667085]">Precio objetivo vivienda</div>
          <div className="font-mono text-2xl font-bold text-[#0C192C] tabular-nums">
            {formatEUR(activePlan.targetPropertyPrice)}
          </div>
          <div className="text-xs text-[#667085] font-mono tabular-nums">
            Financiación {formatPercentES(calc.effectiveFinancingPercent, 0)} (
            {formatEUR(calc.loanAmount)})
          </div>
        </div>

        <div className="ft-card p-5 space-y-1.5">
          <div className="text-xs text-[#667085]">Dinero total necesario</div>
          <div className="font-mono text-2xl font-bold text-[#0C192C] tabular-nums">
            {formatEUR(calc.totalCashNeeded)}
          </div>
          <div className="text-xs text-[#667085] font-mono tabular-nums">
            Entrada {formatEUR(calc.estimatedDownPayment)} + gastos{' '}
            {formatEUR(calc.closingCosts.totalClosingCosts)}
          </div>
        </div>

        <div className="ft-card p-5 space-y-1.5">
          <div className="text-xs text-[#667085]">
            {calc.capitalShortfall > 0 ? 'Capital que falta reunir' : 'Objetivo de liquidez'}
          </div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums ${
              calc.capitalShortfall > 0 ? 'text-[#0C192C]' : 'text-[#0C7A59]'
            }`}
          >
            {calc.capitalShortfall > 0
              ? formatEUR(calc.capitalShortfall)
              : 'Liquidez cubierta'}
          </div>
          <div className="text-xs text-[#667085] font-mono tabular-nums">
            Ahorros actuales: {formatEUR(calc.availableCapital)}
          </div>
        </div>

        <div className="ft-card-dark p-5 space-y-1.5">
          <div className="text-xs text-[#065F46] font-medium">Fecha estimada de compra</div>
          <div className="font-display text-xl font-bold text-[#0F172A] tabular-nums">
            {calc.estimatedCompletionLabel}
          </div>
          <div className="text-xs text-[#52606D]">
            {calc.isGoalReachedNow
              ? `Superávit disponible: ${formatEUR(calc.excessCapital)}`
              : calc.monthsToGoal !== null
                ? `${formatMonthsDuration(calc.monthsToGoal)} a ${formatEUR(calc.plannedMonthlySavings)}/mes`
                : 'Aumenta el ahorro mensual para fijar fecha'}
          </div>
        </div>
      </section>

      {/* 2. Progreso de ahorro + Desglose de entrada, impuestos y gastos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 ft-card p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-[#0C192C]">
                Progreso hacia la entrada y gastos
              </h2>
              <p className="text-xs text-[#475467]">
                Comparativa entre tu capital líquido disponible y el efectivo total
                necesario en notaría.
              </p>
            </div>
            <div className="font-mono text-2xl font-bold text-[#0C7A59] tabular-nums">
              {formatPercentES(calc.progressPercent, 1)}
            </div>
          </div>

          {/* Barra de progreso */}
          <div className="space-y-2">
            <div
              className="h-3 w-full rounded-full bg-[#F2F4F7] overflow-hidden border border-[#E4E7EC]"
              role="progressbar"
              aria-valuenow={Math.round(calc.progressPercent)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-[#0C7A59] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, calc.progressPercent))}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-mono text-[#667085] tabular-nums">
              <span>Reunido: {formatEUR(calc.availableCapital)}</span>
              <span>Objetivo total: {formatEUR(calc.totalCashNeeded)}</span>
            </div>
          </div>

          {/* Comparación con fecha objetivo del usuario */}
          {!calc.isGoalReachedNow && (
            <div className="ft-card-subtle p-4 text-xs text-[#344054] space-y-1">
              <div className="font-semibold text-[#0C192C]">
                Ritmo para tu fecha objetivo ({activePlan.targetPurchaseDate})
              </div>
              <p>
                Para reunir {formatEUR(calc.totalCashNeeded)} en{' '}
                <span className="font-mono font-semibold text-[#0C192C]">
                  {calc.monthsUntilTargetDate} meses
                </span>
                , necesitas ahorrar{' '}
                <span className="font-mono font-semibold text-[#0C192C]">
                  {formatEUR(calc.requiredMonthlySavingsForTargetDate)}/mes
                </span>
                .{' '}
                {calc.monthlyDeltaForTargetDate > 10 ? (
                  <span className="text-[#B54708] font-medium">
                    Te faltan {formatEUR(calc.monthlyDeltaForTargetDate)}/mes adicionales
                    respecto a tu plan actual.
                  </span>
                ) : (
                  <span className="text-[#0C7A59] font-medium">
                    Tu ahorro mensual previsto ({formatEUR(calc.plannedMonthlySavings)}/mes)
                    cubre la fecha objetivo.
                  </span>
                )}
              </p>
            </div>
          )}

          {/* Desglose estricto entrada + impuestos + gastos */}
          <div className="border-t border-[#EAECF0] pt-2">
            <BreakdownRow
              label={`Entrada estimada (${formatPercentES(100 - calc.effectiveFinancingPercent, 0)})`}
              sublabel={
                calc.isDefaultFinancingAssumed
                  ? 'Calculada asumiendo el 80 % de financiación orientativa'
                  : undefined
              }
              value={formatEUR(calc.estimatedDownPayment)}
              emphasis="strong"
            />
            <BreakdownRow
              label={`Impuestos · ${calc.closingCosts.primaryTaxLabel}`}
              sublabel={
                calc.closingCosts.secondaryTaxLabel
                  ? `+ ${calc.closingCosts.secondaryTaxLabel} (${formatEUR(calc.closingCosts.secondaryTaxAmount)})`
                  : `Estimación editable para ${activePlan.community}`
              }
              value={formatEUR(calc.closingCosts.totalTaxes)}
            />
            <BreakdownRow
              label="Notaría estimada"
              value={formatEUR(calc.closingCosts.notaryFee)}
            />
            <BreakdownRow
              label="Registro de la Propiedad estimado"
              value={formatEUR(calc.closingCosts.registryFee)}
            />
            <BreakdownRow
              label="Gestoría estimada"
              value={formatEUR(calc.closingCosts.agencyFee)}
            />
            <BreakdownRow
              label="Tasación homologada estimada"
              value={formatEUR(calc.closingCosts.appraisalFee)}
            />
            <BreakdownRow
              label="Otros costes de compraventa"
              value={formatEUR(calc.closingCosts.otherFees)}
            />
            <BreakdownRow
              label="Total liquidez necesaria (Entrada + Impuestos + Gastos)"
              value={formatEUR(calc.totalCashNeeded)}
              emphasis="positive"
            />
          </div>

          {/* Aviso fiscal obligatorio + editor rápido */}
          <div className="rounded-xl border border-[#F5D6A7] bg-[#FFFAEB] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-[#7A2E0E] max-w-xl">
                <AlertTriangle className="h-4 w-4 text-[#B54708] shrink-0 mt-0.5" />
                <span>{calc.closingCosts.verificationNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowTaxEditor((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5D6A7] bg-white px-3 py-1.5 text-xs font-semibold text-[#0C192C] hover:bg-[#FFFAEB] whitespace-nowrap transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#B54708]" />
                Ajustar impuestos o gastos
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showTaxEditor ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {showTaxEditor && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#F5D6A7]/70 pt-4">
                <NumericInputField
                  label="Ahorros actuales"
                  value={activePlan.currentSavings}
                  onChange={(val) => onUpdatePlan({ currentSavings: val })}
                  min={0}
                  max={NUMERIC_LIMITS.savingsMax}
                  step={500}
                  unit="EUR"
                />
                {activePlan.propertyType === 'second-hand' ? (
                  <NumericInputField
                    label="ITP editable (%)"
                    value={activePlan.itpRatePercent}
                    onChange={(val) => onUpdatePlan({ itpRatePercent: val })}
                    min={0}
                    max={25}
                    step={0.1}
                    unit="%"
                  />
                ) : (
                  <>
                    <NumericInputField
                      label="IVA / IGIC editable (%)"
                      value={activePlan.ivaRatePercent}
                      onChange={(val) => onUpdatePlan({ ivaRatePercent: val })}
                      min={0}
                      max={25}
                      step={0.1}
                      unit="%"
                    />
                    <NumericInputField
                      label="AJD editable (%)"
                      value={activePlan.ajdRatePercent}
                      onChange={(val) => onUpdatePlan({ ajdRatePercent: val })}
                      min={0}
                      max={10}
                      step={0.1}
                      unit="%"
                    />
                  </>
                )}
                <NumericInputField
                  label="Notaría"
                  value={activePlan.notaryFee}
                  onChange={(val) => onUpdatePlan({ notaryFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Registro"
                  value={activePlan.registryFee}
                  onChange={(val) => onUpdatePlan({ registryFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Gestoría"
                  value={activePlan.agencyFee}
                  onChange={(val) => onUpdatePlan({ agencyFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={50}
                  unit="EUR"
                />
                <NumericInputField
                  label="Tasación"
                  value={activePlan.appraisalFee}
                  onChange={(val) => onUpdatePlan({ appraisalFee: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={25}
                  unit="EUR"
                />
                <NumericInputField
                  label="Otros costes"
                  value={activePlan.otherFees}
                  onChange={(val) => onUpdatePlan({ otherFees: val })}
                  min={0}
                  max={NUMERIC_LIMITS.feeMax}
                  step={25}
                  unit="EUR"
                />
              </div>
            )}
          </div>
        </section>

        {/* 4. Capacidad de compra e hipoteca (Sistema francés) */}
        <section className="lg:col-span-5 ft-card p-6 sm:p-7 space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Capacidad de compra e hipoteca
            </h2>
            <p className="text-xs text-[#475467]">
              Cuota estimada según el sistema de amortización francés frente a tus
              ingresos netos mensuales.
            </p>
          </div>

          {/* Bloque principal cuota y esfuerzo */}
          <div className={`rounded-xl border p-4 space-y-3 ${effortStatusMeta.boxClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#344054]">
                Cuota hipotecaria orientativa
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${effortStatusMeta.colorClass}`}
              >
                <effortStatusMeta.Icon className="h-3.5 w-3.5" />
                {effortStatusMeta.label}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold text-[#0C192C] tabular-nums">
                {formatEUR(calc.estimatedMonthlyMortgagePayment, 2)} / mes
              </span>
              <span className="font-mono text-sm font-semibold text-[#0C192C] tabular-nums">
                {calc.incomeEffortPercent !== null
                  ? `${formatPercentES(calc.incomeEffortPercent, 1)} ingresos`
                  : '—'}
              </span>
            </div>
            <div className="text-xs text-[#475467] flex justify-between gap-2 border-t border-[#E4E7EC]/70 pt-2">
              <span>Ingresos netos hogar</span>
              <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                {formatEUR(activePlan.monthlyNetHouseholdIncome)} / mes
              </span>
            </div>
          </div>

          {/* Controles interactivos de tipo de interés y plazo */}
          <div className="space-y-4">
            <NumericInputField
              label="Tipo de interés orientativo (TIN)"
              value={activePlan.annualInterestRate}
              onChange={(val) => onUpdatePlan({ annualInterestRate: val })}
              min={0}
              max={25}
              step={0.05}
              unit="%"
              withSlider
              sliderMin={1}
              sliderMax={7}
              sliderStep={0.05}
              isAssumption
            />
            <NumericInputField
              label="Plazo de amortización"
              value={activePlan.durationYears}
              onChange={(val) =>
                onUpdatePlan({ durationYears: Math.round(Math.max(1, val)) })
              }
              min={1}
              max={40}
              step={1}
              unit="años"
              withSlider
              sliderMin={10}
              sliderMax={40}
              sliderStep={1}
              isAssumption
            />
          </div>

          <div className="border-t border-[#EAECF0] pt-2">
            <BreakdownRow
              label="Importe del préstamo"
              value={formatEUR(calc.loanAmount)}
            />
            <BreakdownRow
              label="Capital propio total necesario"
              value={formatEUR(calc.totalCashNeeded)}
            />
            <BreakdownRow
              label={`Prueba de estrés (+1,50 % interés: ${formatPercentES(Math.min(25, activePlan.annualInterestRate + 1.5), 2)})`}
              value={`${formatEUR(calc.stressMonthlyMortgagePayment, 2)} / mes`}
              emphasis="warning"
            />
            <BreakdownRow
              label="Total intereses estimados del préstamo"
              value={formatEUR(calc.totalInterestPaid)}
            />
          </div>

          {/* Comparación avanzada de escenarios hipotecarios (Premium) */}
          <div className="border-t border-[#EAECF0] pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
                Escenarios de plazo y entrada
              </h3>
              {!canAdvanced && (
                <button
                  type="button"
                  onClick={() => onNavigate('precios')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C7A59] hover:underline"
                >
                  <Lock className="h-3 w-3" />
                  Desbloquear en Premium
                </button>
              )}
            </div>

            {canAdvanced ? (
              <div className="space-y-2">
                {calc.mortgageVariants.map((variant) => (
                  <div
                    key={variant.id}
                    className="rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#0C192C]">
                        {variant.label}
                      </div>
                      <div className="text-[11px] text-[#667085] font-mono tabular-nums">
                        Capital necesario: {formatEUR(variant.totalCashNeeded)} · Intereses:{' '}
                        {formatEUR(variant.totalInterestPaid)}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-bold text-[#0C192C]">
                        {formatEUR(variant.monthlyPayment, 0)}/mes
                      </div>
                      <div className="text-[11px] text-[#667085]">
                        {variant.incomeEffortPercent !== null
                          ? formatPercentES(variant.incomeEffortPercent, 1)
                          : '—'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="ft-card-subtle p-4 text-xs text-[#475467]">
                Compara simultáneamente hipotecas a 20, 25 y 30 años o mayor entrada
                inicial con <span className="font-semibold text-[#0C192C]">FinanTool Premium</span>.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. Proyección de ahorro a 12, 24 y 36 meses + Historial real (Premium) */}
      <section className="ft-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Proyección de ahorro a 12, 24 y 36 meses
            </h2>
            <p className="text-xs sm:text-sm text-[#475467]">
              Evolución estimada desde tu saldo actual ({formatEUR(calc.availableCapital)}) con
              tu aportación mensual prevista.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full md:w-auto md:min-w-[360px]">
            <NumericInputField
              label="Ahorro mensual previsto"
              value={activePlan.plannedMonthlySavings}
              onChange={(val) => onUpdatePlan({ plannedMonthlySavings: val })}
              min={0}
              max={NUMERIC_LIMITS.incomeMax}
              step={50}
              unit="EUR"
            />
            <NumericInputField
              label="Rentabilidad anual ahorro"
              value={activePlan.annualSavingsYieldPercent}
              onChange={(val) => onUpdatePlan({ annualSavingsYieldPercent: val })}
              min={0}
              max={25}
              step={0.1}
              unit="%"
            />
          </div>
        </div>

        {/* Hitos 12, 24 y 36 meses */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { label: 'Ahorro proyectado a 12 meses', value: calc.savingsAt12Months },
            { label: 'Ahorro proyectado a 24 meses', value: calc.savingsAt24Months },
            { label: 'Ahorro proyectado a 36 meses', value: calc.savingsAt36Months },
          ].map((milestone) => {
            const pct =
              calc.totalCashNeeded > 0
                ? Math.min(100, (milestone.value / calc.totalCashNeeded) * 100)
                : 100;
            return (
              <div
                key={milestone.label}
                className="ft-card-subtle p-4 space-y-1"
              >
                <div className="text-xs text-[#667085]">{milestone.label}</div>
                <div className="font-mono text-xl font-bold text-[#0C192C] tabular-nums">
                  {formatEUR(milestone.value)}
                </div>
                <div className="text-xs font-mono text-[#0C7A59] tabular-nums">
                  {formatPercentES(pct, 1)} del objetivo total
                </div>
              </div>
            );
          })}
        </div>

        <PurchasePlanSavingsChart
          series={calc.projectionSeries}
          targetAmount={calc.totalCashNeeded}
          canViewAdvanced={canAdvanced}
          snapshots={activeSnapshots}
        />

        {/* Historial real de evolución del ahorro (Premium) */}
        <div className="border-t border-[#EAECF0] pt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0C192C]">
                Historial real de evolución del ahorro
              </h3>
              <p className="text-xs text-[#667085]">
                Registra tu saldo real mes a mes para verificar si cumples el ritmo
                necesario hacia la firma.
              </p>
            </div>
            {!canHistory && (
              <button
                type="button"
                onClick={() => onNavigate('precios')}
                className="ft-btn-secondary px-3 py-1.5 text-xs text-[#0C7A59]"
              >
                <Lock className="h-3.5 w-3.5" />
                Incluido en Premium (7,99 €/mes)
              </button>
            )}
          </div>

          {canHistory ? (
            <div className="space-y-4">
              <form
                onSubmit={handleAddSnapshotSubmit}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end ft-card-subtle p-4"
              >
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#0C192C]">Mes</label>
                  <input
                    type="month"
                    value={snapMonth}
                    onChange={(e) => setSnapMonth(e.target.value)}
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 font-mono text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </div>
                <NumericInputField
                  label="Saldo real (€)"
                  value={snapAmount}
                  onChange={setSnapAmount}
                  min={0}
                  max={NUMERIC_LIMITS.savingsMax}
                  step={100}
                  unit="EUR"
                />
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#0C192C]">
                    Nota opcional
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={snapNote}
                    onChange={(e) => setSnapNote(e.target.value)}
                    placeholder="Ej. Paga extra o ajuste"
                    className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs text-[#0C192C] focus:border-[#0C7A59] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="ft-btn-accent px-4 py-2.5 text-xs whitespace-nowrap"
                >
                  Registrar saldo
                </button>
              </form>

              {activeSnapshots.length > 0 ? (
                <div className="divide-y divide-[#EAECF0] rounded-xl border border-[#E4E7EC]">
                  {activeSnapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold text-[#0C192C]">
                          {snap.monthLabel}
                        </span>
                        {snap.note && (
                          <span className="text-[#475467]">{snap.note}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold text-[#0C7A59] tabular-nums">
                          {formatEUR(snap.amountEur)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void onRemoveSnapshot(snap.id)}
                          aria-label={`Eliminar registro de ${snap.monthLabel}`}
                          className="text-[#98A2B3] hover:text-[#B42318]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#667085]">
                  Aún no has guardado registros mensuales de ahorro en este plan.
                </p>
              )}
            </div>
          ) : (
            <div className="ft-card-subtle px-4 py-3 text-xs text-[#475467]">
              Con FinanTool Premium también desbloqueas las curvas de escenario
              conservador (-15 %) y acelerado (+20 %), el historial mensual de ahorros y
              la exportación de tu informe personalizado en PDF.
            </div>
          )}
        </div>
      </section>

      {/* 5. Próximos pasos personalizados (Free 3 básicas / Premium completo) */}
      <section className="ft-card p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0C192C]">
              Próximos pasos recomendados
            </h2>
            <p className="text-xs sm:text-sm text-[#475467]">
              Marca cada hito a medida que avanzas hacia la compra de tu vivienda.
            </p>
          </div>
          <div className="font-mono text-xs font-semibold text-[#0C192C] tabular-nums">
            {canFullTasks
              ? `${completedTotalCount} / ${calc.tasks.length} completadas`
              : `${completedFreeCount} / ${MAX_FREE_COMPLETED_TASKS} tareas básicas (Plan Gratis)`}
          </div>
        </div>

        <div className="space-y-3">
          {calc.tasks.map((task) => {
            const locked = task.tier === 'premium' && !canFullTasks;
            return (
              <div
                key={task.id}
                className={`rounded-xl border p-4 transition-colors ${
                  locked
                    ? 'border-[#E4E7EC] bg-[#F7F8FA]'
                    : task.completed
                      ? 'border-[#BCE3D6] bg-[#ECF7F3]/60'
                      : 'border-[#E4E7EC] bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <label
                    className={`flex items-start gap-3 flex-1 ${
                      locked ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={task.completed}
                      disabled={locked}
                      onChange={() => {
                        const res = onToggleTask(task.id);
                        if (!res.ok && res.reason) {
                          setActionFeedback(res.reason);
                        }
                      }}
                      className="mt-1 h-4 w-4 rounded border-[#D0D5DD] accent-[#0C7A59] focus:ring-[#0C7A59]"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            task.completed
                              ? 'line-through text-[#667085]'
                              : 'text-[#0C192C]'
                          }`}
                        >
                          {task.title}
                        </span>
                        {locked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#667085]">
                            <Lock className="h-3 w-3" />
                            Premium
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#475467] leading-relaxed">
                        {task.description}
                      </p>
                    </div>
                  </label>

                  {task.routeHint && (
                    <button
                      type="button"
                      onClick={() => onNavigate(task.routeHint!)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C7A59] hover:underline whitespace-nowrap shrink-0"
                    >
                      Abrir
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {!canFullTasks && (
          <div className="ft-card-dark p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D9468]">
                <ShieldCheck className="h-4 w-4" />
                FinanTool Premium · 7,99 €/mes
              </div>
              <p className="text-sm font-semibold text-[#0F172A]">
                Desbloquea el seguimiento completo de tareas, múltiples planes comparados,
                historial de ahorro e informe PDF personalizado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('precios')}
              className="ft-btn-accent px-5 py-2.5 text-xs whitespace-nowrap shrink-0"
            >
              Pasar a Premium
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
