import React, { useState } from 'react';
import { formatEUR } from '../../utils/finance';
import {
  type HomeSavingsGoalMetric,
  type NetWorthMetric,
  type SavingsEvolutionData,
} from '../../utils/controlCenterEngine';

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
      <div className="rounded-xl border border-dashed border-[#D0D5DD] bg-[#F8FAFC] p-6 sm:p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-[#0C192C]">
          Sin datos de ahorro ni historial registrado todavía
        </p>
        <p className="text-xs text-[#667085] max-w-md mx-auto leading-relaxed">
          {evolution.emptyReason}
        </p>
        {onActionClick && actionLabel && (
          <button
            type="button"
            onClick={onActionClick}
            className="ft-btn-accent px-4 py-2 text-xs"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  }

  // History-only view (when user has recorded monthly snapshots without an active projection)
  if (evolution.mode === 'history_only') {
    const pts = evolution.historyPoints;
    const width = 680;
    const height = 240;
    const padLeft = 66;
    const padRight = 24;
    const padTop = 22;
    const padBottom = 34;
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

    const linePath = pts
      .map(
        (p, i) =>
          `${i === 0 ? 'M' : 'L'} ${xForIdx(i).toFixed(1)} ${yForVal(p.amountEur).toFixed(1)}`
      )
      .join(' ');
    const activeIdx =
      hoveredHistIdx !== null ? Math.min(pts.length - 1, hoveredHistIdx) : pts.length - 1;
    const activePoint = pts[activeIdx];
    const yTicks = [0, 0.25, 0.5, 0.75, 1];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-[#475467]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0C192C]" />
              Histórico real ({pts.length} {pts.length === 1 ? 'foto' : 'fotos'})
            </span>
            {evolution.targetAmountEur ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#B54708]" />
                Objetivo ({formatEUR(evolution.targetAmountEur)})
              </span>
            ) : null}
          </div>
          <div className="font-mono tabular-nums text-[#0C192C]">
            {activePoint.label}:{' '}
            <strong className="text-[#0C192C]">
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
                  stroke="#EAECF0"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#98A2B3] text-[10px] font-mono"
                >
                  {formatEUR(val)}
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
                stroke="#B54708"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
            )}

          {pts.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#0C192C"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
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
                r={i === activeIdx ? 6 : 4}
                fill={i === activeIdx ? '#0C7A59' : '#0C192C'}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
              <text
                x={xForIdx(i)}
                y={height - 10}
                textAnchor="middle"
                className="fill-[#667085] text-[10px] font-mono"
              >
                {p.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    );
  }

  // Projection (+ optional real history summary) view
  const series = evolution.projectionPoints;
  const width = 700;
  const height = 265;
  const padLeft = 68;
  const padRight = 22;
  const padTop = 22;
  const padBottom = 36;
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

  const projPath = series
    .map(
      (pt, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${xForMonth(pt.month).toFixed(1)} ${yForVal(pt.projectedBalanceEur).toFixed(1)}`
    )
    .join(' ');
  const contribPath = series
    .map(
      (pt, idx) =>
        `${idx === 0 ? 'M' : 'L'} ${xForMonth(pt.month).toFixed(1)} ${yForVal(pt.contributedOnlyEur).toFixed(1)}`
    )
    .join(' ');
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[#475467]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#0C7A59]" />
            Proyección con rentabilidad ({(evolution.annualYieldAssumedPercent ?? 0).toFixed(1)} %)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#0C192C]" />
            Solo aportaciones
          </span>
          {evolution.targetAmountEur ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#B54708]" />
              Objetivo vivienda ({formatEUR(evolution.targetAmountEur)})
            </span>
          ) : null}
        </div>

        <div className="font-mono tabular-nums text-[#0C192C]">
          {activePoint.label}:{' '}
          <strong className="text-[#0C7A59]">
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
            <stop offset="0%" stopColor="#0C7A59" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0C7A59" stopOpacity="0.01" />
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
                stroke="#EAECF0"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#98A2B3] text-[10px] font-mono"
              >
                {formatEUR(val)}
              </text>
            </g>
          );
        })}

        {milestoneMonths.map((m) => (
          <g key={`x-axis-${m}`}>
            <line
              x1={xForMonth(m)}
              x2={xForMonth(m)}
              y1={padTop}
              y2={padTop + plotH}
              stroke="#F2F4F7"
              strokeWidth={1}
            />
            <text
              x={xForMonth(m)}
              y={height - 10}
              textAnchor="middle"
              className="fill-[#667085] text-[10px] font-mono"
            >
              {m === 0 ? 'Hoy' : `Mes ${m}`}
            </text>
          </g>
        ))}

        {targetY !== null && targetY >= padTop && targetY <= padTop + plotH && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={targetY}
            y2={targetY}
            stroke="#B54708"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
        )}

        <path d={areaPath} fill="url(#controlCenterSavingsArea)" />

        <path
          d={contribPath}
          fill="none"
          stroke="#0C192C"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          opacity={0.7}
        />

        <path
          d={projPath}
          fill="none"
          stroke="#0C7A59"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Active hover cursor */}
        <line
          x1={xForMonth(activePoint.month)}
          x2={xForMonth(activePoint.month)}
          y1={padTop}
          y2={padTop + plotH}
          stroke="#0C192C"
          strokeWidth={1}
          strokeDasharray="2 2"
          opacity={0.45}
        />
        <circle
          cx={xForMonth(activePoint.month)}
          cy={yForVal(activePoint.projectedBalanceEur)}
          r={5}
          fill="#0C7A59"
          stroke="#FFFFFF"
          strokeWidth={2}
        />
      </svg>

      {/* Historical recorded snapshots strip when both real history and projection exist */}
      {evolution.historyPoints.length > 0 && (
        <div className="rounded-lg border border-[#E4E7EC] bg-[#F8FAFC] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0C192C]">
              Fotos mensuales reales registradas ({evolution.historyPoints.length})
            </span>
            <span className="text-[11px] font-medium text-[#475467]">
              Dato introducido
            </span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto ft-no-scrollbar pb-0.5">
            {evolution.historyPoints.slice(-6).map((h, i) => (
              <div
                key={`${h.label}-${i}`}
                className="shrink-0 rounded-md border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs"
              >
                <div className="text-[10px] text-[#667085] font-mono">{h.label}</div>
                <div className="font-mono font-semibold text-[#0C192C] tabular-nums">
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
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {hasGoalBreakdown && (
        <div className="ft-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0C192C]">
                Composición del capital necesario para comprar
              </h3>
              <p className="text-xs text-[#667085]">
                Entrada más impuestos y gastos frente a tu ahorro actual
              </p>
            </div>
            <span className="font-mono text-sm font-bold tabular-nums text-[#0C192C]">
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
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-[#475467]">
                    <span>Estructura objetivo (Entrada vs Impuestos/gastos)</span>
                    <span className="font-mono tabular-nums">
                      {downPct.toFixed(0)} % / {costsPct.toFixed(0)} %
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#EAECF0] overflow-hidden flex">
                    <div
                      className="h-full bg-[#0C192C]"
                      style={{ width: `${downPct}%` }}
                      title={`Entrada: ${formatEUR(homeSavingsGoal.downPaymentEur ?? 0)}`}
                    />
                    <div
                      className="h-full bg-[#B54708]"
                      style={{ width: `${costsPct}%` }}
                      title={`Gastos e impuestos: ${formatEUR(homeSavingsGoal.closingCostsEur ?? 0)}`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#667085]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-xs bg-[#0C192C]" />
                      Entrada: <strong className="text-[#0C192C] font-mono">{formatEUR(homeSavingsGoal.downPaymentEur ?? 0)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-xs bg-[#B54708]" />
                      Gastos e impuestos: <strong className="text-[#0C192C] font-mono">{formatEUR(homeSavingsGoal.closingCostsEur ?? 0)}</strong>
                    </span>
                  </div>
                </div>

                {allocatedSavingsEur !== null && (
                  <div className="space-y-1.5 pt-2 border-t border-[#EAECF0]">
                    <div className="flex justify-between text-[11px] text-[#475467]">
                      <span>Cobertura actual con tus ahorros</span>
                      <span className="font-mono font-semibold text-[#0C7A59] tabular-nums">
                        {coveredPct.toFixed(1)} % ({formatEUR(allocatedSavingsEur)})
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#EAECF0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0C7A59] transition-[width] duration-300"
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
        <div className="ft-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0C192C]">
                Estructura del patrimonio neto
              </h3>
              <p className="text-xs text-[#667085]">
                Activos declarados menos pasivos financieros
              </p>
            </div>
            <span className="font-mono text-sm font-bold tabular-nums text-[#0C192C]">
              {formatEUR(netWorth.valueEur ?? 0)}
            </span>
          </div>

          {(() => {
            const assets = Math.max(1, netWorth.totalAssetsEur ?? 1);
            const cashPct = ((netWorth.liquidCashEur ?? 0) / assets) * 100;
            const invPct = ((netWorth.investmentsEur ?? 0) / assets) * 100;
            const otherPct = Math.max(0, 100 - cashPct - invPct);

            return (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-[#475467]">
                    <span>Activos totales declarados</span>
                    <span className="font-mono font-semibold text-[#0C192C] tabular-nums">
                      {formatEUR(netWorth.totalAssetsEur ?? 0)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#EAECF0] overflow-hidden flex">
                    <div
                      className="h-full bg-[#0C7A59]"
                      style={{ width: `${cashPct}%` }}
                    />
                    <div
                      className="h-full bg-[#0C192C]"
                      style={{ width: `${invPct}%` }}
                    />
                    <div
                      className="h-full bg-[#667085]"
                      style={{ width: `${otherPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#667085]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-xs bg-[#0C7A59]" />
                      Liquidez: <strong className="font-mono text-[#0C192C]">{formatEUR(netWorth.liquidCashEur ?? 0)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-xs bg-[#0C192C]" />
                      Inversiones: <strong className="font-mono text-[#0C192C]">{formatEUR(netWorth.investmentsEur ?? 0)}</strong>
                    </span>
                    {((netWorth.realEstateEur ?? 0) + (netWorth.otherAssetsEur ?? 0)) > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-xs bg-[#667085]" />
                        Otros activos: <strong className="font-mono text-[#0C192C]">{formatEUR((netWorth.realEstateEur ?? 0) + (netWorth.otherAssetsEur ?? 0))}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#EAECF0] text-xs">
                  <span className="text-[#475467]">Deudas pendientes descontadas</span>
                  <span className="font-mono font-semibold tabular-nums text-[#B42318]">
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
