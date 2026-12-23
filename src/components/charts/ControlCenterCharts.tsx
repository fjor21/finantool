import React, { useState } from 'react';
import { formatCompactEUR, formatEUR } from '../../utils/finance';
import {
  type HomeSavingsGoalMetric,
  type NetWorthMetric,
  type SavingsEvolutionData,
} from '../../utils/controlCenterEngine';

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = (prev.x + curr.x) / 2;
    d += ` C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

interface ControlCenterSavingsChartProps {
  evolution: SavingsEvolutionData;
  onActionClick?: () => void;
  actionLabel?: string;
}

export const ControlCenterSavingsChart: React.FC<
  ControlCenterSavingsChartProps
> = ({ evolution, onActionClick, actionLabel }) => {
  const [hoveredProjIdx, setHoveredProjIdx] = useState<number | null>(null);
  const [hoveredHistIdx, setHoveredHistIdx] = useState<number | null>(null);

  if (evolution.mode === 'empty') {
    return (
      <div className="rounded-2xl bg-[#F6F9F8] border border-dashed border-[#D3E0DB] p-8 sm:p-10 text-center space-y-3">
        <p className="font-display text-sm font-semibold text-[#0F172A]">
          Sin datos de ahorro ni historial registrado todavía
        </p>
        <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
          {evolution.emptyReason}
        </p>
        {onActionClick && actionLabel && (
          <button
            type="button"
            onClick={onActionClick}
            className="ft-btn-accent px-4 py-2 text-xs mt-1"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  }

  // History-only view
  if (evolution.mode === 'history_only') {
    const pts = evolution.historyPoints;
    const width = 680;
    const height = 240;
    const padLeft = 64;
    const padRight = 22;
    const padTop = 20;
    const padBottom = 32;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxVal =
      Math.max(
        ...pts.map((p) => p.amountEur),
        evolution.targetAmountEur ?? 0,
        1000
      ) * 1.1;

    const xForIdx = (i: number) =>
      pts.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (pts.length - 1)) * plotW;
    const yForVal = (v: number) => padTop + plotH - (v / maxVal) * plotH;

    const coords = pts.map((p, i) => ({ x: xForIdx(i), y: yForVal(p.amountEur) }));
    const linePath = smoothPath(coords);
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';
    const activeIdx =
      hoveredHistIdx !== null ? Math.min(pts.length - 1, hoveredHistIdx) : pts.length - 1;
    const activePoint = pts[activeIdx];
    const yTicks = [0, 0.25, 0.5, 0.75, 1];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-[#0D9468]" />
              Histórico real ({pts.length} {pts.length === 1 ? 'foto' : 'fotos'})
            </span>
            {evolution.targetAmountEur ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#D97706]" />
                Objetivo ({formatEUR(evolution.targetAmountEur)})
              </span>
            ) : null}
          </div>
          <div className="font-display tabular-nums text-[#0F172A]">
            {activePoint.label}:{' '}
            <strong className="font-bold text-[#0D9468]">
              {formatEUR(activePoint.amountEur)}
            </strong>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none touch-pan-y"
          role="img"
          aria-label="Evolución histórica real del ahorro registrado"
        >
          <defs>
            <linearGradient id="controlHistArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0D9468" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#0D9468" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const val = maxVal * tick;
            const y = yForVal(val);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke="#EEF3F1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#94A3B8] text-[10px]"
                >
                  {formatCompactEUR(val)}
                </text>
              </g>
            );
          })}

          {evolution.targetAmountEur &&
            yForVal(evolution.targetAmountEur) >= padTop && (
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={yForVal(evolution.targetAmountEur)}
                y2={yForVal(evolution.targetAmountEur)}
                stroke="#D97706"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
            )}

          {areaPath && <path d={areaPath} fill="url(#controlHistArea)" />}
          {pts.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#0D9468"
              strokeWidth={2.25}
              strokeLinecap="round"
            />
          )}

          {pts.map((p, i) => (
            <g
              key={`${p.label}-${i}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredHistIdx(i)}
              onClick={() => setHoveredHistIdx(i)}
            >
              <circle
                cx={xForIdx(i)}
                cy={yForVal(p.amountEur)}
                r={i === activeIdx ? 5.5 : 3.5}
                fill="#0D9468"
                stroke="#FFFFFF"
                strokeWidth={2}
              />
              <text
                x={xForIdx(i)}
                y={height - 10}
                textAnchor="middle"
                className="fill-[#64748B] text-[10px]"
              >
                {p.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    );
  }

  // Smooth projection area chart
  const series = evolution.projectionPoints;
  const width = 700;
  const height = 250;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxCandidate = Math.max(
    evolution.targetAmountEur ?? 0,
    ...series.map((p) => p.projectedBalanceEur),
    ...evolution.historyPoints.map((h) => h.amountEur),
    1000
  );
  const maxVal = maxCandidate * 1.08;
  const maxMonth = series[series.length - 1]?.month || 36;

  const xForMonth = (m: number) => padLeft + (m / maxMonth) * plotW;
  const yForVal = (v: number) => padTop + plotH - (v / maxVal) * plotH;

  const projCoords = series.map((pt) => ({
    x: xForMonth(pt.month),
    y: yForVal(pt.projectedBalanceEur),
  }));
  const contribCoords = series.map((pt) => ({
    x: xForMonth(pt.month),
    y: yForVal(pt.contributedOnlyEur),
  }));

  const projPath = smoothPath(projCoords);
  const contribPath = smoothPath(contribCoords);
  const areaPath = `${projPath} L ${xForMonth(maxMonth).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xForMonth(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const targetY =
    evolution.targetAmountEur && evolution.targetAmountEur > 0
      ? yForVal(evolution.targetAmountEur)
      : null;

  const defaultIdx = Math.min(series.length - 1, 24);
  const activeIdx = hoveredProjIdx !== null ? hoveredProjIdx : defaultIdx;
  const activePoint = series[activeIdx] ?? series[series.length - 1];

  const handlePointerX = (svgEl: SVGSVGElement, clientX: number) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clampedX - padLeft) / plotW;
    const m = Math.round(ratio * maxMonth);
    const idx = series.findIndex((p) => p.month >= m);
    setHoveredProjIdx(idx === -1 ? series.length - 1 : idx);
  };

  const milestoneMonths = [0, 12, 24, 36].filter((m) => m <= maxMonth);
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[#64748B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#0D9468]" />
            Con rentabilidad ({(evolution.annualYieldAssumedPercent ?? 0).toFixed(1)} %)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#64748B]" />
            Solo aportaciones
          </span>
          {evolution.targetAmountEur ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#D97706]" />
              Objetivo ({formatEUR(evolution.targetAmountEur)})
            </span>
          ) : null}
        </div>

        <div className="font-display tabular-nums text-[#0F172A]">
          {activePoint.label}:{' '}
          <strong className="font-bold text-[#0D9468]">
            {formatEUR(activePoint.projectedBalanceEur)}
          </strong>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto cursor-crosshair select-none touch-pan-y"
        onMouseMove={(e) => handlePointerX(e.currentTarget, e.clientX)}
        onTouchStart={(e) => {
          if (e.touches.length > 0) {
            handlePointerX(e.currentTarget, e.touches[0].clientX);
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length > 0) {
            handlePointerX(e.currentTarget, e.touches[0].clientX);
          }
        }}
        onMouseLeave={() => setHoveredProjIdx(null)}
        role="img"
        aria-label="Evolución del ahorro acumulado y trayectoria estimada a 36 meses"
      >
        <defs>
          <linearGradient id="controlCenterSavingsArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0D9468" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0D9468" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const val = maxVal * tick;
          const y = yForVal(val);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#EEF3F1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#94A3B8] text-[10px]"
              >
                {formatCompactEUR(val)}
              </text>
            </g>
          );
        })}

        {milestoneMonths.map((m) => (
          <text
            key={`x-axis-${m}`}
            x={xForMonth(m)}
            y={height - 10}
            textAnchor="middle"
            className="fill-[#64748B] text-[10px]"
          >
            {m === 0 ? 'Hoy' : `Mes ${m}`}
          </text>
        ))}

        {targetY !== null && targetY >= padTop && targetY <= padTop + plotH && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={targetY}
            y2={targetY}
            stroke="#D97706"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
        )}

        <path d={areaPath} fill="url(#controlCenterSavingsArea)" />

        <path
          d={contribPath}
          fill="none"
          stroke="#64748B"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          opacity={0.7}
        />

        <path
          d={projPath}
          fill="none"
          stroke="#0D9468"
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        <line
          x1={xForMonth(activePoint.month)}
          x2={xForMonth(activePoint.month)}
          y1={padTop}
          y2={padTop + plotH}
          stroke="#94A3B8"
          strokeWidth={1}
          strokeDasharray="2 3"
          opacity={0.6}
        />
        <circle
          cx={xForMonth(activePoint.month)}
          cy={yForVal(activePoint.projectedBalanceEur)}
          r={5}
          fill="#0D9468"
          stroke="#FFFFFF"
          strokeWidth={2}
        />
      </svg>

      {evolution.historyPoints.length > 0 && (
        <div className="border-t border-[#EEF3F1] pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#0F172A]">
              Fotos mensuales reales ({evolution.historyPoints.length})
            </span>
            <span className="text-[11px] text-[#64748B]">Dato introducido</span>
          </div>
          <div className="flex items-center gap-3 overflow-x-auto ft-no-scrollbar pb-0.5">
            {evolution.historyPoints.slice(-6).map((h, i) => (
              <div
                key={`${h.label}-${i}`}
                className="shrink-0 rounded-xl bg-[#F5F8F6] border border-[#E6ECE9] px-3 py-1.5 text-xs"
              >
                <div className="text-[10px] text-[#64748B]">{h.label}</div>
                <div className="font-display font-semibold text-[#0F172A] tabular-nums">
                  {formatEUR(h.amountEur)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface ControlCenterStructureBarsProps {
  netWorth: NetWorthMetric;
  homeSavingsGoal: HomeSavingsGoalMetric;
  allocatedSavingsEur: number | null;
}

export const ControlCenterStructureBars: React.FC<
  ControlCenterStructureBarsProps
> = ({ netWorth, homeSavingsGoal, allocatedSavingsEur }) => {
  const hasGoalBreakdown =
    homeSavingsGoal.available &&
    homeSavingsGoal.targetAmountEur !== null &&
    homeSavingsGoal.targetAmountEur > 0 &&
    homeSavingsGoal.downPaymentEur !== null &&
    homeSavingsGoal.closingCostsEur !== null;

  const hasNetWorthBreakdown =
    netWorth.available &&
    netWorth.totalAssetsEur !== null &&
    netWorth.totalAssetsEur > 0;

  if (!hasGoalBreakdown && !hasNetWorthBreakdown) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
      {hasGoalBreakdown && (
        <div className="rounded-2xl bg-white border border-[#E6ECE9] p-5 sm:p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F172A]">
                Capital necesario para comprar
              </h3>
              <p className="text-xs text-[#64748B]">
                Entrada más impuestos y aranceles
              </p>
            </div>
            <span className="font-display text-base font-bold tabular-nums text-[#0F172A]">
              {formatEUR(homeSavingsGoal.targetAmountEur ?? 0)}
            </span>
          </div>

          {(() => {
            const total = Math.max(1, homeSavingsGoal.targetAmountEur ?? 1);
            const downPct = ((homeSavingsGoal.downPaymentEur ?? 0) / total) * 100;
            const costsPct = ((homeSavingsGoal.closingCostsEur ?? 0) / total) * 100;
            const coveredPct =
              allocatedSavingsEur !== null
                ? Math.min(100, (allocatedSavingsEur / total) * 100)
                : 0;

            return (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-[#52606D]">
                    <span>Estructura objetivo</span>
                    <span className="tabular-nums">
                      {downPct.toFixed(0)} % entrada · {costsPct.toFixed(0)} % gastos
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EEF3F1] overflow-hidden flex">
                    <div
                      className="h-full bg-[#0D9468]"
                      style={{ width: `${downPct}%` }}
                    />
                    <div
                      className="h-full bg-[#7EC9B2]"
                      style={{ width: `${costsPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#0D9468]" />
                      Entrada:{' '}
                      <strong className="text-[#0F172A] font-display tabular-nums">
                        {formatEUR(homeSavingsGoal.downPaymentEur ?? 0)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#7EC9B2]" />
                      Gastos:{' '}
                      <strong className="text-[#0F172A] font-display tabular-nums">
                        {formatEUR(homeSavingsGoal.closingCostsEur ?? 0)}
                      </strong>
                    </span>
                  </div>
                </div>

                {allocatedSavingsEur !== null && (
                  <div className="space-y-1.5 pt-3 border-t border-[#EEF3F1]">
                    <div className="flex justify-between text-[11px] text-[#52606D]">
                      <span>Cobertura actual</span>
                      <span className="font-display font-bold text-[#0D9468] tabular-nums">
                        {coveredPct.toFixed(1)} % ({formatEUR(allocatedSavingsEur)})
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EEF3F1] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0D9468] transition-[width] duration-300"
                        style={{ width: `${coveredPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {hasNetWorthBreakdown && (
        <div className="rounded-2xl bg-white border border-[#E6ECE9] p-5 sm:p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F172A]">
                Estructura del patrimonio neto
              </h3>
              <p className="text-xs text-[#64748B]">
                Activos declarados menos pasivos
              </p>
            </div>
            <span className="font-display text-base font-bold tabular-nums text-[#0F172A]">
              {formatEUR(netWorth.valueEur ?? 0)}
            </span>
          </div>

          {(() => {
            const assets = Math.max(1, netWorth.totalAssetsEur ?? 1);
            const cashPct = ((netWorth.liquidCashEur ?? 0) / assets) * 100;
            const invPct = ((netWorth.investmentsEur ?? 0) / assets) * 100;
            const otherPct = Math.max(0, 100 - cashPct - invPct);

            return (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-[#52606D]">
                    <span>Activos declarados</span>
                    <span className="font-display font-bold text-[#0F172A] tabular-nums">
                      {formatEUR(netWorth.totalAssetsEur ?? 0)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EEF3F1] overflow-hidden flex">
                    <div className="h-full bg-[#0D9468]" style={{ width: `${cashPct}%` }} />
                    <div className="h-full bg-[#334155]" style={{ width: `${invPct}%` }} />
                    <div className="h-full bg-[#94A3B8]" style={{ width: `${otherPct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#0D9468]" />
                      Liquidez:{' '}
                      <strong className="font-display text-[#0F172A] tabular-nums">
                        {formatEUR(netWorth.liquidCashEur ?? 0)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#334155]" />
                      Inversiones:{' '}
                      <strong className="font-display text-[#0F172A] tabular-nums">
                        {formatEUR(netWorth.investmentsEur ?? 0)}
                      </strong>
                    </span>
                    {((netWorth.realEstateEur ?? 0) + (netWorth.otherAssetsEur ?? 0)) > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#94A3B8]" />
                        Otros:{' '}
                        <strong className="font-display text-[#0F172A] tabular-nums">
                          {formatEUR((netWorth.realEstateEur ?? 0) + (netWorth.otherAssetsEur ?? 0))}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#EEF3F1] text-xs">
                  <span className="text-[#52606D]">Deudas descontadas</span>
                  <span className="font-display font-semibold tabular-nums text-[#B42318]">
                    −{formatEUR(netWorth.totalDebtEur ?? 0)}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
