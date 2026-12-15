import React, { useEffect, useMemo, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowRight,
  CheckSquare,
  Cloud,
  CloudOff,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  Square,
} from 'lucide-react';
import {
  saveKitProgressInCloud,
  syncKitProgressFromCloud,
} from '../lib/firestoreSync';
import { FinanToolPersistedState } from '../hooks/useFinanToolState';
import {
  AppRoute,
  formatEUR,
  formatMonthsDuration,
  formatPercentES,
} from '../utils/finance';
import { SavedScenarioRecord } from '../utils/scenarios';
import {
  KIT_CHECKLIST_SECTIONS,
  buildDownPaymentSavingsPlan,
  buildPropertyComparisonTemplateRows,
  buildPurchaseBudgetTemplateRows,
  downloadHomebuyerKitCsvTemplates,
  downloadHomebuyerKitPdf,
  downloadHomebuyerKitTxt,
} from '../utils/homebuyerKit';

interface HomebuyerKitPageProps {
  state: FinanToolPersistedState;
  comparedScenarios: SavedScenarioRecord[];
  onNavigate: (route: AppRoute) => void;
  user?: User | null;
  authReady?: boolean;
  onOpenAuth?: () => void;
}

const KIT_CHECKLIST_STORAGE_KEY = 'finantool_kit_checklists_v1';

function loadCheckedIds(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(KIT_CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const HomebuyerKitPage: React.FC<HomebuyerKitPageProps> = ({
  state,
  comparedScenarios,
  onNavigate,
  user = null,
  authReady = true,
  onOpenAuth,
}) => {
  const [checkedIds, setCheckedIds] =
    useState<Record<string, boolean>>(loadCheckedIds);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [kitSyncStatus, setKitSyncStatus] = useState<
    'local' | 'unverified' | 'syncing' | 'synced' | 'error'
  >('local');

  const checkedIdsRef = useRef<Record<string, boolean>>(checkedIds);
  checkedIdsRef.current = checkedIds;
  const lastKitSyncKeyRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        KIT_CHECKLIST_STORAGE_KEY,
        JSON.stringify(checkedIds)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [checkedIds]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      lastKitSyncKeyRef.current = null;
      setKitSyncStatus('local');
      return;
    }
    if (!user.emailVerified) {
      lastKitSyncKeyRef.current = null;
      setKitSyncStatus('unverified');
      return;
    }

    const sessionKey = `${user.uid}:verified`;
    if (lastKitSyncKeyRef.current === sessionKey) return;

    let cancelled = false;
    lastKitSyncKeyRef.current = sessionKey;
    setKitSyncStatus('syncing');

    syncKitProgressFromCloud(user, checkedIdsRef.current)
      .then((merged) => {
        if (cancelled) return;
        setCheckedIds(merged);
        setKitSyncStatus('synced');
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn('Error sincronizando checklists del Kit:', error);
        setKitSyncStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [user, user?.uid, user?.emailVerified, authReady]);

  const persistKitToCloud = (nextChecked: Record<string, boolean>) => {
    if (!user || !user.emailVerified) return;
    setKitSyncStatus('syncing');
    saveKitProgressInCloud(user, nextChecked)
      .then(() => setKitSyncStatus('synced'))
      .catch((error) => {
        console.warn('Error guardando checklists en Firestore:', error);
        setKitSyncStatus('error');
      });
  };

  const toggleItem = (id: string) => {
    const next = { ...checkedIdsRef.current, [id]: !checkedIdsRef.current[id] };
    setCheckedIds(next);
    persistKitToCloud(next);
  };

  const handleResetChecklist = () => {
    setCheckedIds({});
    persistKitToCloud({});
  };

  const totalChecklistItems = useMemo(
    () =>
      KIT_CHECKLIST_SECTIONS.reduce((acc, sec) => acc + sec.items.length, 0),
    []
  );
  const completedChecklistItems = useMemo(
    () =>
      KIT_CHECKLIST_SECTIONS.reduce(
        (acc, sec) =>
          acc + sec.items.filter((item) => Boolean(checkedIds[item.id])).length,
        0
      ),
    [checkedIds]
  );

  const comparisonRows = useMemo(
    () => buildPropertyComparisonTemplateRows(comparedScenarios),
    [comparedScenarios]
  );
  const budgetRows = useMemo(
    () => buildPurchaseBudgetTemplateRows(state),
    [state]
  );
  const savingsPlan = useMemo(
    () => buildDownPaymentSavingsPlan(state),
    [state]
  );

  const handleDownloadPdf = () => {
    downloadHomebuyerKitPdf(state, comparedScenarios);
    setDownloadNotice(
      'Kit completo descargado en PDF con los 7 módulos y tus datos actuales.'
    );
  };

  const handleDownloadCsv = () => {
    downloadHomebuyerKitCsvTemplates(state, comparedScenarios);
    setDownloadNotice(
      'Plantillas de comparación, presupuesto y plan de ahorro descargadas en CSV para Excel.'
    );
  };

  const handleDownloadTxt = () => {
    downloadHomebuyerKitTxt(state, comparedScenarios);
    setDownloadNotice(
      'Resumen completo de checklists y plantillas descargado en texto plano (.txt).'
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#0E7C5B]">
            Kit de Compra (29 €) · Disponible en acceso abierto previo a Stripe
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1B32] text-balance">
            Paquete completo de checklists, plantillas y plan de compra
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Incluye las 7 herramientas operativas desde la preparación financiera hasta la firma en
            notaría, pre-rellenadas con tus simulaciones actuales y descargables al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0E7C5B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B664B] transition-colors whitespace-nowrap min-h-[42px]"
          >
            <FileDown className="h-4 w-4" />
            Descargar Kit PDF completo
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[42px]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#0E7C5B]" />
            Plantillas Excel (CSV)
          </button>
          <button
            type="button"
            onClick={handleDownloadTxt}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[42px]"
          >
            <FileText className="h-4 w-4 text-slate-600" />
            Checklists (.txt)
          </button>
        </div>
      </div>

      {downloadNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm text-emerald-950"
        >
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-[#0E7C5B] shrink-0" />
            <span>{downloadNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setDownloadNotice(null)}
            className="text-xs font-medium underline shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Barra de progreso de checklists */}
      <section className="rounded-2xl bg-[#0B1B32] text-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-300">
              Progreso en tus checklists interactivos (
              {kitSyncStatus === 'synced'
                ? 'sincronizado con tu cuenta y copia local'
                : kitSyncStatus === 'syncing'
                  ? 'sincronizando con tu cuenta...'
                  : 'guardado local automático'}
              )
            </div>
            <div className="font-display text-lg font-bold">
              {completedChecklistItems} de {totalChecklistItems} comprobaciones marcadas
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="w-40 h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{
                  width: `${
                    totalChecklistItems > 0
                      ? Math.round((completedChecklistItems / totalChecklistItems) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <button
              type="button"
              onClick={handleResetChecklist}
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reiniciar
            </button>
          </div>
        </div>

        <div className="border-t border-white/10 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            {kitSyncStatus === 'synced' || kitSyncStatus === 'syncing' ? (
              <Cloud className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            )}
            <span>
              {kitSyncStatus === 'synced' &&
                'Progreso conservado en tu cuenta de FinanTool.'}
              {kitSyncStatus === 'syncing' && 'Guardando progreso en la nube...'}
              {kitSyncStatus === 'unverified' &&
                'Verifica tu correo para conservar el progreso en la nube.'}
              {kitSyncStatus === 'error' &&
                'No se pudo sincronizar con la nube; el progreso sigue guardado en este navegador.'}
              {kitSyncStatus === 'local' &&
                'Guardado solo en este navegador. Inicia sesión para conservar tu progreso entre dispositivos.'}
            </span>
          </div>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="self-start sm:self-auto font-semibold text-emerald-300 hover:text-emerald-200 underline whitespace-nowrap shrink-0"
            >
              {kitSyncStatus === 'local'
                ? 'Iniciar sesión'
                : kitSyncStatus === 'unverified'
                  ? 'Verificar correo'
                  : 'Mi cuenta'}
            </button>
          )}
        </div>
      </section>

      {/* Checklists 01, 02 y 03 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {KIT_CHECKLIST_SECTIONS.slice(0, 3).map((section) => {
          const doneCount = section.items.filter((i) => checkedIds[i.id]).length;
          return (
            <section
              key={section.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-3 space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono text-[#0E7C5B]">
                    <span>MÓDULO {section.number}</span>
                    <span>
                      {doneCount}/{section.items.length}
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-[#0B1B32]">
                    {section.title}
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {section.subtitle}
                  </p>
                </div>

                <ul className="space-y-3">
                  {section.items.map((item) => {
                    const checked = Boolean(checkedIds[item.id]);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleItem(item.id)}
                          aria-pressed={checked}
                          className="w-full text-left flex items-start gap-2.5 group"
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-[#0E7C5B] shrink-0 mt-0.5" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400 group-hover:text-[#0B1B32] shrink-0 mt-0.5" />
                          )}
                          <div className="space-y-0.5">
                            <div
                              className={`text-xs sm:text-sm font-medium leading-snug ${
                                checked
                                  ? 'line-through text-slate-400'
                                  : 'text-[#0B1B32]'
                              }`}
                            >
                              {item.title}
                            </div>
                            <p className="text-xs text-slate-500 leading-relaxed">
                              {item.detail}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          );
        })}
      </div>

      {/* MÓDULO 04: Plantilla de comparación de inmuebles */}
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono text-[#0E7C5B]">MÓDULO 04</p>
            <h2 className="font-display text-lg font-bold text-[#0B1B32]">
              Plantilla de comparación de inmuebles
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Se rellena automáticamente con tus viviendas comparadas y deja huecos editables en
              CSV/PDF para completar hasta 5 opciones en visita.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('comparador')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7C5B] hover:underline shrink-0"
          >
            Editar en el comparador
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-5">Inmueble / Escenario</th>
                <th className="py-3 px-4">Precio</th>
                <th className="py-3 px-4">Entrada</th>
                <th className="py-3 px-4">Gastos</th>
                <th className="py-3 px-4">Hipoteca</th>
                <th className="py-3 px-4">Cuota/mes</th>
                <th className="py-3 px-4">Coste total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparisonRows.map((row) => (
                <tr key={row.label} className={row.isBlank ? 'text-slate-400' : ''}>
                  <td className="py-3 px-5 font-medium text-[#0B1B32]">
                    {row.label}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    {row.propertyPrice !== null ? formatEUR(row.propertyPrice) : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    {row.downPayment !== null ? formatEUR(row.downPayment) : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    {row.expenses !== null ? formatEUR(row.expenses) : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">
                    {row.loanAmount !== null ? formatEUR(row.loanAmount) : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0E7C5B]">
                    {row.monthlyPayment !== null
                      ? `${formatEUR(row.monthlyPayment, 2)}/mes`
                      : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0B1B32]">
                    {row.totalCost !== null ? formatEUR(row.totalCost) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* MÓDULO 05 y MÓDULO 06 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Plantilla de presupuesto de compraventa */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-mono text-[#0E7C5B]">MÓDULO 05</p>
              <h2 className="font-display text-lg font-bold text-[#0B1B32]">
                Plantilla de presupuesto de compraventa
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('gastos')}
              className="text-xs font-semibold text-[#0E7C5B] hover:underline shrink-0"
            >
              Ajustar gastos
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {budgetRows.map((row) => (
              <div
                key={row.concept}
                className={`px-6 py-3 flex items-baseline justify-between gap-4 ${
                  row.category === 'Resumen liquidez' ? 'bg-slate-50 font-semibold' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm text-[#0B1B32]">
                    {row.concept}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {row.notes}
                  </div>
                </div>
                <div className="font-mono text-xs sm:text-sm tabular-nums text-[#0B1B32] whitespace-nowrap shrink-0">
                  {formatEUR(row.estimatedEur)}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Plan de ahorro para la entrada */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-mono text-[#0E7C5B]">MÓDULO 06</p>
                <h2 className="font-display text-lg font-bold text-[#0B1B32]">
                  Plan de ahorro para la entrada
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ahorro')}
                className="text-xs font-semibold text-[#0E7C5B] hover:underline shrink-0"
              >
                Ajustar ahorro
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
              <div>
                <div className="text-slate-500">Liquidez objetivo</div>
                <div className="font-mono font-bold text-[#0B1B32] tabular-nums mt-0.5">
                  {formatEUR(savingsPlan.targetCashNeededEur)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Pendiente por reunir</div>
                <div className="font-mono font-bold text-[#0E7C5B] tabular-nums mt-0.5">
                  {formatEUR(savingsPlan.remainingToSaveEur)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Horizonte estimado</div>
                <div className="font-semibold text-[#0B1B32] mt-0.5">
                  {savingsPlan.monthsToTarget !== null
                    ? formatMonthsDuration(savingsPlan.monthsToTarget)
                    : savingsPlan.estimatedCompletionLabel}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  Meta {savingsPlan.targetDate}
                </div>
                <div className="font-mono font-semibold text-[#0B1B32] tabular-nums mt-0.5">
                  {formatEUR(savingsPlan.requiredMonthlyForDateEur, 0)}/mes
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#0B1B32]">
                Hitos de acumulación ({formatPercentES(
                  savingsPlan.targetCashNeededEur > 0
                    ? Math.min(
                        100,
                        (savingsPlan.currentSavingsEur /
                          savingsPlan.targetCashNeededEur) *
                          100
                      )
                    : 0,
                  0
                )}{' '}
                cubierto)
              </div>
              {savingsPlan.milestones.map((ms) => (
                <div
                  key={ms.percent}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-[#0B1B32]">{ms.label}</div>
                    <div
                      className={
                        ms.status === 'Alcanzado'
                          ? 'text-[#0E7C5B] font-semibold'
                          : 'text-slate-500'
                      }
                    >
                      {ms.status}
                    </div>
                  </div>
                  <div className="font-mono font-semibold tabular-nums text-[#0B1B32] shrink-0">
                    {formatEUR(ms.targetBalanceEur)}
                  </div>
                </div>
              ))}
            </div>

            <ul className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 list-disc pl-4">
              {savingsPlan.practicalRules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* MÓDULO 07: Lista de comprobaciones antes de firmar */}
      {(() => {
        const signingSection = KIT_CHECKLIST_SECTIONS[3];
        const doneCount = signingSection.items.filter(
          (i) => checkedIds[i.id]
        ).length;
        return (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-mono text-[#0E7C5B]">
                  MÓDULO {signingSection.number}
                </p>
                <h2 className="font-display text-xl font-bold text-[#0B1B32]">
                  {signingSection.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  {signingSection.subtitle}
                </p>
              </div>
              <div className="font-mono text-xs font-semibold text-[#0E7C5B] shrink-0">
                {doneCount}/{signingSection.items.length} completadas
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {signingSection.items.map((item) => {
                const checked = Boolean(checkedIds[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    aria-pressed={checked}
                    className={`text-left rounded-xl border p-4 flex items-start gap-3 transition-colors ${
                      checked
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-[#0E7C5B] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <div
                        className={`text-sm font-semibold ${
                          checked ? 'line-through text-slate-400' : 'text-[#0B1B32]'
                        }`}
                      >
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })()}
    </div>
  );
};
