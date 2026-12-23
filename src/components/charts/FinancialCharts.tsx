import React, { useMemo, useState } from 'react';
import {
  AmortizationYearPoint,
  SavingsSeriesPoint,
  formatCompactEUR,
  formatEUR,
} from '../../utils/finance';

function buildSmoothCurve(points: Array<{ x: number; y: number }>): string {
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

interface AmortizationChartProps {
  schedule: AmortizationYearPoint[];
  stressSchedule?: AmortizationYearPoint[];
}

export const AmortizationChart: React.FC<AmortizationChartProps> = ({
  schedule,
  stressSchedule,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const model = useMemo(() => {
    if (!schedule.length) return null;

    const width = 660;
    const height = 250;
    const padLeft = 60;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 32;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    // Build cumulative series so curves read clearly like Aleta/Monexa area charts
    let cumPrincipal = 0;
    let cumInterest = 0;
    let cumStressInterest = 0;

    const series = schedule.map((point, idx) => {
      cumPrincipal += point.principalPaid;
      cumInterest += point.interestPaid;
      const stressPt = stressSchedule?.[idx];
      cumStressInterest += stressPt ? stressPt.interestPaid : point.interestPaid;
      return {
        year: point.year,
        principalAnnual: point.principalPaid,
        interestAnnual: point.interestPaid,
        cumPrincipal,
        cumInterest,
        cumStressInterest,
        remainingBalance: point.remainingBalance,
      };
    });

    const maxVal = Math.max(
      1,
      ...series.map((s) =>
        Math.max(s.cumPrincipal, s.cumInterest, stressSchedule ? s.cumStressInterest : 0)
      )
    ) * 1.08;

    const xForIdx = (i: number) =>
      series.length <= 1 ? padLeft : padLeft + (i / (series.length - 1)) * plotW;
    const yForVal = (v: number) => padTop + plotH - (v / maxVal) * plotH;

    const principalPts = series.map((s, i) => ({ x: xForIdx(i), y: yForVal(s.cumPrincipal) }));
    const interestPts = series.map((s, i) => ({ x: xForIdx(i), y: yForVal(s.cumInterest) }));
    const stressPts = series.map((s, i) => ({ x: xForIdx(i), y: yForVal(s.cumStressInterest) }));

    const baseLineY = (padTop + plotH).toFixed(1);
    const principalPath = buildSmoothCurve(principalPts);
    const interestPath = buildSmoothCurve(interestPts);
    const stressPath = buildSmoothCurve(stressPts);
    const principalArea = `${principalPath} L ${principalPts[principalPts.length - 1].x.toFixed(1)} ${baseLineY} L ${principalPts[0].x.toFixed(1)} ${baseLineY} Z`;
    const interestArea = `${interestPath} L ${interestPts[interestPts.length - 1].x.toFixed(1)} ${baseLineY} L ${interestPts[0].x.toFixed(1)} ${baseLineY} Z`;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      maxVal,
      series,
      xForIdx,
      yForVal,
      principalPath,
      interestPath,
      stressPath,
      principalArea,
      interestArea,
    };
  }, [schedule, stressSchedule]);

  if (!model) return null;

  const activeIndex =
    hoveredIdx !== null
      ? Math.max(0, Math.min(model.series.length - 1, hoveredIdx))
      : Math.floor(model.series.length / 2);
  const active = model.series[activeIndex];

  const handlePointer = (svgEl: SVGSVGElement, clientX: number) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * model.width;
    const clampedX = Math.max(model.padLeft, Math.min(model.width - model.padRight, relX));
    const ratio = (clampedX - model.padLeft) / model.plotW;
    const idx = Math.round(ratio * (model.series.length - 1));
    setHoveredIdx(Math.max(0, Math.min(model.series.length - 1, idx)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#64748B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#0D9468]" />
            Capital amortizado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#64748B]" />
            Intereses acumulados
          </span>
          {stressSchedule && stressSchedule.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#D97706]" />
              Intereses si +2 % TIN
            </span>
          )}
        </div>
        <div className="tabular-nums text-[#475569] text-xs flex flex-wrap items-center gap-x-1.5">
          <span>Año {active.year}:</span>
          <strong className="font-semibold text-[#0D9468]">
            {formatCompactEUR(active.cumPrincipal)}
          </strong>
          <span>cap.</span>
          <span aria-hidden="true">·</span>
          <strong className="font-semibold text-[#0F172A]">
            {formatCompactEUR(active.cumInterest)}
          </strong>
          <span>int.</span>
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${model.width} ${model.height}`}
          className="w-full h-auto cursor-crosshair select-none touch-pan-y"
          onMouseMove={(e) => handlePointer(e.currentTarget, e.clientX)}
          onTouchStart={(e) => {
            if (e.touches.length > 0) handlePointer(e.currentTarget, e.touches[0].clientX);
          }}
          onTouchMove={(e) => {
            if (e.touches.length > 0) handlePointer(e.currentTarget, e.touches[0].clientX);
          }}
          onMouseLeave={() => setHoveredIdx(null)}
          role="img"
          aria-label="Curva acumulada de capital amortizado, intereses y escenario de estrés"
        >
          <defs>
            <linearGradient id="amortPrincipalFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0D9468" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#0D9468" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="amortInterestFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#64748B" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#64748B" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const y = model.padTop + model.plotH * (1 - tick);
            const val = model.maxVal * tick;
            return (
              <g key={tick}>
                <line
                  x1={model.padLeft}
                  x2={model.width - model.padRight}
                  y1={y}
                  y2={y}
                  stroke="#EEF3F1"
                />
                <text
                  x={model.padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#94A3B8] text-[10px]"
                >
                  {formatCompactEUR(val)}
                </text>
              </g>
            );
          })}

          <path d={model.interestArea} fill="url(#amortInterestFill)" />
          <path d={model.principalArea} fill="url(#amortPrincipalFill)" />

          {stressSchedule && stressSchedule.length > 0 && (
            <path
              d={model.stressPath}
              fill="none"
              stroke="#D97706"
              strokeWidth={1.75}
              strokeDasharray="4 4"
              strokeLinecap="round"
            />
          )}

          <path
            d={model.interestPath}
            fill="none"
            stroke="#475569"
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d={model.principalPath}
            fill="none"
            stroke="#0D9468"
            strokeWidth={2.5}
            strokeLinecap="round"
          />

          <line
            x1={model.xForIdx(activeIndex)}
            x2={model.xForIdx(activeIndex)}
            y1={model.padTop}
            y2={model.padTop + model.plotH}
            stroke="#94A3B8"
            strokeWidth={1}
            strokeDasharray="2 3"
            opacity={0.7}
          />
          <circle
            cx={model.xForIdx(activeIndex)}
            cy={model.yForVal(active.cumPrincipal)}
            r={4.5}
            fill="#0D9468"
            stroke="#FFFFFF"
            strokeWidth={2}
          />
          <circle
            cx={model.xForIdx(activeIndex)}
            cy={model.yForVal(active.cumInterest)}
            r={4}
            fill="#475569"
            stroke="#FFFFFF"
            strokeWidth={2}
          />

          {model.series
            .filter(
              (s, i) =>
                i === 0 ||
                i === model.series.length - 1 ||
                (s.year % 5 === 0 && model.series.length - s.year >= 3)
            )
            .map((s) => {
              const i = model.series.findIndex((item) => item.year === s.year);
              return (
                <text
                  key={s.year}
                  x={model.xForIdx(i)}
                  y={model.height - 8}
                  textAnchor="middle"
                  className="fill-[#64748B] text-[10px]"
                >
                  Año {s.year}
                </text>
              );
            })}
        </svg>
      </div>

      {/* Micro-resumen del año enfocado */}
      <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#F6F9F8] px-4 py-3 text-xs">
        <div>
          <span className="text-[#64748B] block">Capital del año {active.year}</span>
          <strong className="font-display text-[#0F172A] tabular-nums">
            {formatEUR(active.principalAnnual)}
          </strong>
        </div>
        <div>
          <span className="text-[#64748B] block">Intereses del año {active.year}</span>
          <strong className="font-display text-[#0F172A] tabular-nums">
            {formatEUR(active.interestAnnual)}
          </strong>
        </div>
        <div>
          <span className="text-[#64748B] block">Deuda pendiente</span>
          <strong className="font-display text-[#0D9468] tabular-nums">
            {formatEUR(active.remainingBalance)}
          </strong>
        </div>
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

  const totalPath = buildSmoothCurve(
    series.map((pt) => ({ x: xForMonth(pt.month), y: yForVal(pt.totalBalance) }))
  );
  const contributedPath = buildSmoothCurve(
    series.map((pt) => ({ x: xForMonth(pt.month), y: yForVal(pt.totalContributed) }))
  );

  const areaPath = `${totalPath} L ${xForMonth(series[series.length - 1].month).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xForMonth(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const targetY = yForVal(targetAmount);
  const selectedX =
    selectedDateMonths > 0 && selectedDateMonths <= maxMonth
      ? xForMonth(selectedDateMonths)
      : null;

  const activeIndex = hoveredIdx !== null ? hoveredIdx : series.length - 1;
  const activePoint = series[activeIndex] ?? series[series.length - 1];

  const updateHoverFromClientX = (svgEl: SVGSVGElement, clientX: number) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clampedX - padLeft) / plotW;
    const targetM = Math.round(ratio * maxMonth);
    const idx = series.findIndex((s) => s.month >= targetM);
    setHoveredIdx(idx === -1 ? series.length - 1 : idx);
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xLabelStep = Math.max(1, Math.floor(maxMonth / 5));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F6F9F8] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#52606D]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#0D9468]" />
            Saldo proyectado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 bg-[#475569]" />
            Aportaciones propias
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-[#D97706]" />
            Objetivo ({formatEUR(targetAmount)})
          </span>
        </div>
        <div className="font-display tabular-nums text-[#0F172A]">
          Mes {activePoint.month} ({activePoint.label}):{' '}
          <span className="font-bold text-[#0D9468]">
            {formatEUR(activePoint.totalBalance)}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto cursor-crosshair select-none touch-pan-y"
        onMouseMove={(e) => updateHoverFromClientX(e.currentTarget, e.clientX)}
        onTouchStart={(e) => {
          if (e.touches.length > 0) updateHoverFromClientX(e.currentTarget, e.touches[0].clientX);
        }}
        onTouchMove={(e) => {
          if (e.touches.length > 0) updateHoverFromClientX(e.currentTarget, e.touches[0].clientX);
        }}
        onMouseLeave={() => setHoveredIdx(null)}
        role="img"
        aria-label="Evolución del ahorro acumulado frente al objetivo"
      >
        <defs>
          <linearGradient id="savingsAreaFill" x1="0" y1="0" x2="0" y2="1">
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
                y={y + 3.5}
                textAnchor="end"
                className="fill-[#94A3B8] text-[10px]"
              >
                {formatCompactEUR(val)}
              </text>
            </g>
          );
        })}

        {targetAmount > 0 && targetY >= padTop && targetY <= padTop + plotH && (
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={targetY}
            y2={targetY}
            stroke="#D97706"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
        )}

        {selectedX !== null && (
          <line
            x1={selectedX}
            x2={selectedX}
            y1={padTop}
            y2={padTop + plotH}
            stroke="#94A3B8"
            strokeWidth={1}
            strokeDasharray="2 3"
          />
        )}

        <path d={areaPath} fill="url(#savingsAreaFill)" />
        <path
          d={contributedPath}
          fill="none"
          stroke="#475569"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        <path
          d={totalPath}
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
          stroke="#CBD5E1"
          strokeWidth={1}
        />
        <circle
          cx={xForMonth(activePoint.month)}
          cy={yForVal(activePoint.totalBalance)}
          r={4.5}
          fill="#0D9468"
          stroke="#FFFFFF"
          strokeWidth={2}
        />
        <circle
          cx={xForMonth(activePoint.month)}
          cy={yForVal(activePoint.totalContributed)}
          r={3.5}
          fill="#475569"
          stroke="#FFFFFF"
          strokeWidth={1.5}
        />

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
              className="fill-[#64748B] text-[10px]"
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
  navy: 'bg-[#0F172A]',
  emerald: 'bg-[#0D9468]',
  slate: 'bg-[#64748B]',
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
        className="h-2.5 w-full overflow-hidden rounded-full bg-[#EEF3F1] flex"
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
                <span className="inline-flex items-center gap-2 text-[#334155] font-medium">
                  <span
                    className={`inline-block h-2 w-2 rounded-full shrink-0 ${SEGMENT_BAR_COLORS[seg.tone]}`}
                  />
                  {seg.label}
                </span>
                <span className="font-display font-semibold tabular-nums text-[#0F172A] whitespace-nowrap">
                  {formatEUR(seg.amount)}{' '}
                  <span className="text-[#94A3B8] font-normal">({pct.toFixed(1)} %)</span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#EEF3F1] overflow-hidden">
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
