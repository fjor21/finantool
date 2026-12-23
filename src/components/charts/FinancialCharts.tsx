import React, { useState } from 'react';
import {
  AmortizationYearPoint,
  SavingsSeriesPoint,
  formatCompactEUR,
  formatEUR,
} from '../../utils/finance';

interface AmortizationChartProps {
  schedule: AmortizationYearPoint[];
}

export const AmortizationChart: React.FC<AmortizationChartProps> = ({
  schedule,
}) => {
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);

  if (!schedule.length) return null;

  const width = 640;
  const height = 220;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxAnnualTotal = Math.max(
    1,
    ...schedule.map((d) => d.principalPaid + d.interestPaid)
  );
  const barGap = schedule.length > 25 ? 2 : 4;
  const barWidth = Math.max(
    4,
    (plotW - barGap * (schedule.length - 1)) / schedule.length
  );

  const activePoint =
    hoveredYear !== null
      ? schedule.find((s) => s.year === hoveredYear) ?? null
      : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] px-3.5 py-2 text-xs text-[#475467]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-[#0C192C]" />
            Capital amortizado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-[#0C7A59]/55" />
            Intereses
          </span>
        </div>
        {activePoint ? (
          <div className="font-mono tabular-nums text-[#0C192C] font-medium">
            Año {activePoint.year}: {formatEUR(activePoint.principalPaid)} capital ·{' '}
            {formatEUR(activePoint.interestPaid)} intereses
          </div>
        ) : (
          <div className="text-[#667085]">
            Pasa el cursor o toca una barra para ver el detalle anual
          </div>
        )}
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label="Gráfico anual de amortización de capital e intereses"
        >
          {[0, 0.5, 1].map((tick) => {
            const y = padTop + plotH * (1 - tick);
            const val = maxAnnualTotal * tick;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke="#EAECF0"
                  strokeWidth={tick === 0 ? 1 : 0.75}
                  strokeDasharray={tick === 0 ? undefined : '2 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#98A2B3] text-[10px] font-mono"
                >
                  {formatCompactEUR(val)}
                </text>
              </g>
            );
          })}

          {schedule.map((point, idx) => {
            const x = padLeft + idx * (barWidth + barGap);
            const totalH =
              ((point.principalPaid + point.interestPaid) / maxAnnualTotal) *
              plotH;
            const principalH = (point.principalPaid / maxAnnualTotal) * plotH;
            const interestH = Math.max(0, totalH - principalH);
            const yPrincipal = padTop + plotH - principalH;
            const yInterest = yPrincipal - interestH;
            const isHovered = hoveredYear === point.year;

            return (
              <g
                key={point.year}
                onMouseEnter={() => setHoveredYear(point.year)}
                onMouseLeave={() => setHoveredYear(null)}
                onClick={() =>
                  setHoveredYear(isHovered ? null : point.year)
                }
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={yInterest}
                  width={barWidth}
                  height={interestH}
                  rx={1.5}
                  fill={isHovered ? '#0C7A59' : 'rgba(12, 122, 89, 0.48)'}
                />
                <rect
                  x={x}
                  y={yPrincipal}
                  width={barWidth}
                  height={principalH}
                  rx={1.5}
                  fill={isHovered ? '#16263E' : '#0C192C'}
                />
                {(point.year === 1 ||
                  point.year === schedule.length ||
                  (point.year % 5 === 0 && schedule.length - point.year >= 2)) && (
                  <text
                    x={x + barWidth / 2}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[#667085] text-[10px] font-mono"
                  >
                    {point.year}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface SavingsProgressionChartProps {
  series: SavingsSeriesPoint[];
  targetAmount: number;
  selectedDateMonths: number;
}

export const SavingsProgressionChart: React.FC<SavingsProgressionChartProps> = ({
  series,
  targetAmount,
  selectedDateMonths,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (series.length < 2) return null;

  const width = 680;
  const height = 260;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxSeriesVal = Math.max(
    targetAmount,
    ...series.map((s) => s.totalBalance),
    1000
  );
  const maxVal = maxSeriesVal * 1.08;
  const maxMonth = series[series.length - 1].month || 1;

  const xForMonth = (m: number) => padLeft + (m / maxMonth) * plotW;
  const yForVal = (v: number) => padTop + plotH - (v / maxVal) * plotH;

  const totalPath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xForMonth(pt.month).toFixed(1)} ${yForVal(pt.totalBalance).toFixed(1)}`)
    .join(' ');

  const contributedPath = series
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xForMonth(pt.month).toFixed(1)} ${yForVal(pt.totalContributed).toFixed(1)}`)
    .join(' ');

  const areaPath = `${totalPath} L ${xForMonth(series[series.length - 1].month).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xForMonth(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const targetY = yForVal(targetAmount);
  const selectedX =
    selectedDateMonths > 0 && selectedDateMonths <= maxMonth
      ? xForMonth(selectedDateMonths)
      : null;

  const activeIndex = hoveredIdx !== null ? hoveredIdx : series.length - 1;
  const activePoint = series[activeIndex] ?? series[series.length - 1];

  const updateHoverFromClientX = (
    svgEl: SVGSVGElement,
    clientX: number
  ) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clampedX - padLeft) / plotW;
    const targetM = Math.round(ratio * maxMonth);
    const idx = series.findIndex((s) => s.month >= targetM);
    setHoveredIdx(idx === -1 ? series.length - 1 : idx);
  };

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    updateHoverFromClientX(e.currentTarget, e.clientX);
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length > 0) {
      updateHoverFromClientX(e.currentTarget, e.touches[0].clientX);
    }
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xLabelStep = Math.max(1, Math.floor(maxMonth / 5));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F7F8FA] border border-[#E4E7EC] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#475467]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-[#0C7A59]" />
            Saldo proyectado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 bg-[#0C192C]" />
            Aportaciones propias
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#B54708]" />
            Objetivo ({formatEUR(targetAmount)})
          </span>
        </div>
        <div className="font-mono tabular-nums text-[#0C192C]">
          Mes {activePoint.month} ({activePoint.label}):{' '}
          <span className="font-semibold text-[#0C7A59]">
            {formatEUR(activePoint.totalBalance)}
          </span>{' '}
          · Intereses: {formatEUR(activePoint.interestEarned)}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto cursor-crosshair select-none touch-pan-y"
        onMouseMove={handlePointerMove}
        onTouchStart={handleTouchMove}
        onTouchMove={handleTouchMove}
        onMouseLeave={() => setHoveredIdx(null)}
        role="img"
        aria-label="Evolución del ahorro acumulado frente al objetivo"
      >
        <defs>
          <linearGradient id="savingsAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0C7A59" stopOpacity="0.14" />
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
                strokeWidth={tick === 0 ? 1 : 0.75}
                strokeDasharray={tick === 0 ? undefined : '2 3'}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[#98A2B3] text-[10px] font-mono"
              >
                {formatCompactEUR(val)}
              </text>
            </g>
          );
        })}

        {/* Línea objetivo */}
        {targetAmount > 0 && targetY >= padTop && targetY <= padTop + plotH && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={targetY}
            y2={targetY}
            stroke="#B54708"
            strokeWidth={1.25}
            strokeDasharray="4 4"
          />
        )}

        {/* Fecha objetivo seleccionada */}
        {selectedX !== null && (
          <line
            x1={selectedX}
            x2={selectedX}
            y1={padTop}
            y2={padTop + plotH}
            stroke="#98A2B3"
            strokeWidth={1}
            strokeDasharray="2 3"
          />
        )}

        <path d={areaPath} fill="url(#savingsAreaFill)" />
        <path
          d={contributedPath}
          fill="none"
          stroke="#0C192C"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        <path
          d={totalPath}
          fill="none"
          stroke="#0C7A59"
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Marcador activo */}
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
          cy={yForVal(activePoint.totalBalance)}
          r={4}
          fill="#0C7A59"
          stroke="#FFFFFF"
          strokeWidth={2}
        />
        <circle
          cx={xForMonth(activePoint.month)}
          cy={yForVal(activePoint.totalContributed)}
          r={3}
          fill="#0C192C"
          stroke="#FFFFFF"
          strokeWidth={1.5}
        />

        {/* Etiquetas eje X */}
        {series
          .filter(
            (pt) =>
              pt.month === 0 ||
              pt.month === maxMonth ||
              (pt.month % xLabelStep === 0 &&
                maxMonth - pt.month >= Math.max(2, Math.round(xLabelStep * 0.5)))
          )
          .map((pt) => (
            <text
              key={pt.month}
              x={xForMonth(pt.month)}
              y={height - 10}
              textAnchor="middle"
              className="fill-[#667085] text-[10px] font-mono"
            >
              M{pt.month}
            </text>
          ))}
      </svg>
    </div>
  );
};

export interface CostBreakdownSegment {
  label: string;
  amount: number;
  tone: 'navy' | 'emerald' | 'slate' | 'muted';
}

interface PurchaseCostsBreakdownChartProps {
  segments: CostBreakdownSegment[];
  total: number;
}

const SEGMENT_BAR_COLORS: Record<CostBreakdownSegment['tone'], string> = {
  navy: 'bg-[#0C192C]',
  emerald: 'bg-[#0C7A59]',
  slate: 'bg-[#667085]',
  muted: 'bg-[#CBD5E1]',
};

export const PurchaseCostsBreakdownChart: React.FC<PurchaseCostsBreakdownChartProps> = ({
  segments,
  total,
}) => {
  const safeTotal = Math.max(1, total);
  const nonZeroSegments = segments.filter((s) => s.amount > 0);

  if (nonZeroSegments.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAECF0] flex"
        role="img"
        aria-label="Distribución proporcional de impuestos y gastos de compraventa"
      >
        {nonZeroSegments.map((seg) => {
          const pct = Math.max(1, (seg.amount / safeTotal) * 100);
          return (
            <div
              key={seg.label}
              className={`h-full ${SEGMENT_BAR_COLORS[seg.tone]} border-r border-white last:border-r-0`}
              style={{ width: `${pct}%` }}
            />
          );
        })}
      </div>

      <div className="space-y-3">
        {nonZeroSegments.map((seg) => {
          const pct = (seg.amount / safeTotal) * 100;
          return (
            <div key={seg.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-[#344054] font-medium">
                  <span
                    className={`inline-block h-2 w-2 rounded-xs shrink-0 ${SEGMENT_BAR_COLORS[seg.tone]}`}
                  />
                  {seg.label}
                </span>
                <span className="font-mono tabular-nums text-[#0C192C] whitespace-nowrap">
                  {formatEUR(seg.amount)}{' '}
                  <span className="text-[#98A2B3]">({pct.toFixed(1)} %)</span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#EAECF0] overflow-hidden">
                <div
                  className={`h-full rounded-full ${SEGMENT_BAR_COLORS[seg.tone]}`}
                  style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

