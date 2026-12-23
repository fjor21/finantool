import React, { useState } from 'react';
import { formatCompactEUR, formatEUR } from '../../utils/finance';
import {
  type PurchasePlanSavingsSnapshot,
  type SavingsProjectionPoint,
} from '../../utils/purchasePlanEngine';

interface PurchasePlanSavingsChartProps {
  series: SavingsProjectionPoint[];
  targetAmount: number;
  canViewAdvanced: boolean;
  snapshots?: PurchasePlanSavingsSnapshot[];
}

export const PurchasePlanSavingsChart: React.FC<
  PurchasePlanSavingsChartProps
> = ({ series, targetAmount, canViewAdvanced, snapshots = [] }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (series.length < 2) return null;

  const width = 700;
  const height = 270;
  const padLeft = 68;
  const padRight = 22;
  const padTop = 22;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxCandidate = Math.max(
    targetAmount,
    ...series.map((p) =>
      canViewAdvanced ? p.acceleratedBalance : p.baselineBalance
    ),
    ...snapshots.map((s) => s.amountEur),
    1000
  );
  const maxVal = maxCandidate * 1.08;
  const maxMonth = series[series.length - 1].month || 36;

  const xForMonth = (m: number) => padLeft + (m / maxMonth) * plotW;
  const yForVal = (v: number) => padTop + plotH - (v / maxVal) * plotH;

  const buildPath = (picker: (pt: SavingsProjectionPoint) => number) =>
    series
      .map(
        (pt, idx) =>
          `${idx === 0 ? 'M' : 'L'} ${xForMonth(pt.month).toFixed(1)} ${yForVal(picker(pt)).toFixed(1)}`
      )
      .join(' ');

  const baselinePath = buildPath((pt) => pt.baselineBalance);
  const contributedPath = buildPath((pt) => pt.contributedBalance);
  const conservativePath = buildPath((pt) => pt.conservativeBalance);
  const acceleratedPath = buildPath((pt) => pt.acceleratedBalance);

  const areaPath = `${baselinePath} L ${xForMonth(maxMonth).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xForMonth(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;
  const targetY = yForVal(targetAmount);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : 36;
  const activePoint =
    series[Math.min(series.length - 1, Math.max(0, activeIdx))] ??
    series[series.length - 1];

  const handlePointerX = (svgEl: SVGSVGElement, clientX: number) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clampedX - padLeft) / plotW;
    const m = Math.round(ratio * maxMonth);
    const idx = series.findIndex((p) => p.month >= m);
    setHoveredIdx(idx === -1 ? series.length - 1 : idx);
  };

  const milestoneMonths = [0, 12, 24, 36].filter((m) => m <= maxMonth);
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#475467]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#0C7A59]" />
            Ritmo actual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 bg-[#0C192C]" />
            Sin rentabilidad
          </span>
          {canViewAdvanced && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3.5 border-t-2 border-dotted border-sky-600" />
                Acelerado (+20 %)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3.5 border-t-2 border-dotted border-[#98A2B3]" />
                Conservador (-15 %)
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#B54708]" />
            Objetivo ({formatEUR(targetAmount)})
          </span>
        </div>

        <div className="font-mono tabular-nums text-[#0C192C]">
          Mes {activePoint.month} ({activePoint.label}):{' '}
          <span className="font-semibold text-[#0C7A59]">
            {formatEUR(activePoint.baselineBalance)}
          </span>
          {canViewAdvanced && (
            <span className="text-[#667085]">
              {' '}
              · +20 %: {formatEUR(activePoint.acceleratedBalance)}
            </span>
          )}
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
        onMouseLeave={() => setHoveredIdx(null)}
        role="img"
        aria-label="Proyección de ahorro a 12, 24 y 36 meses frente al capital necesario"
      >
        <defs>
          <linearGradient id="planSavingsArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0C7A59" stopOpacity="0.16" />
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
                {formatCompactEUR(val)}
              </text>
            </g>
          );
        })}

        {milestoneMonths.map((m) => (
          <line
            key={`milestone-${m}`}
            x1={xForMonth(m)}
            x2={xForMonth(m)}
            y1={padTop}
            y2={padTop + plotH}
            stroke="#F2F4F7"
            strokeWidth={1}
          />
        ))}

        {targetAmount > 0 && targetY >= padTop && targetY <= padTop + plotH && (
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

        <path d={areaPath} fill="url(#planSavingsArea)" />

        {canViewAdvanced && (
          <>
            <path
              d={conservativePath}
              fill="none"
              stroke="#98A2B3"
              strokeWidth={1.6}
              strokeDasharray="3 3"
            />
            <path
              d={acceleratedPath}
              fill="none"
              stroke="#0284C7"
              strokeWidth={1.8}
              strokeDasharray="3 3"
            />
          </>
        )}

        <path
          d={contributedPath}
          fill="none"
          stroke="#0C192C"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        <path
          d={baselinePath}
          fill="none"
          stroke="#0C7A59"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Puntos de hitos 12, 24 y 36 meses */}
        {[12, 24, 36].map((m) => {
          const pt = series[m];
          if (!pt) return null;
          return (
            <circle
              key={`pt-${m}`}
              cx={xForMonth(m)}
              cy={yForVal(pt.baselineBalance)}
              r={3.5}
              fill="#0C7A59"
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          );
        })}

        {/* Indicador interactivo */}
        <line
          x1={xForMonth(activePoint.month)}
          x2={xForMonth(activePoint.month)}
          y1={padTop}
          y2={padTop + plotH}
          stroke="#D0D5DD"
          strokeWidth={1}
        />
        <circle
          cx={xForMonth(activePoint.month)}
          cy={yForVal(activePoint.baselineBalance)}
          r={4.5}
          fill="#0C7A59"
          stroke="#FFFFFF"
          strokeWidth={2}
        />

        {milestoneMonths.map((m) => (
          <text
            key={`xlabel-${m}`}
            x={xForMonth(m)}
            y={height - 10}
            textAnchor="middle"
            className="fill-[#667085] text-[10px] font-mono"
          >
            {m === 0 ? 'Hoy' : `${m} m`}
          </text>
        ))}
      </svg>
    </div>
  );
};
