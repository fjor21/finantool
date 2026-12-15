import React, { useState } from 'react';
import { formatEUR, formatPercentES } from '../../utils/finance';
import {
  CalculatedPropertyScenario,
  SavedScenarioRecord,
} from '../../utils/scenarios';

export interface ComparedScenarioItem {
  record: SavedScenarioRecord;
  result: CalculatedPropertyScenario;
}

interface ScenarioComparisonChartProps {
  items: ComparedScenarioItem[];
}

function shortLabel(name: string, index: number): string {
  const cleaned = name.trim();
  if (cleaned.length > 0 && cleaned.length <= 11) return cleaned;
  if (cleaned.length > 11) return `${index + 1}. ${cleaned.slice(0, 8)}…`;
  return `Opción ${index + 1}`;
}

export const ScenarioComparisonChart: React.FC<ScenarioComparisonChartProps> = ({
  items,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (items.length === 0) return null;

  const lowestMonthly = Math.min(...items.map((i) => i.result.monthlyPayment));
  const lowestTotalCost = Math.min(
    ...items.map((i) => i.result.totalEstimatedCost)
  );

  const activeItem =
    (selectedId ? items.find((i) => i.record.id === selectedId) : null) ??
    items[0];

  const width = 460;
  const height = 220;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxMonthly = Math.max(100, ...items.map((i) => i.result.monthlyPayment)) * 1.12;
  const maxTotalCost =
    Math.max(10000, ...items.map((i) => i.result.totalEstimatedCost)) * 1.1;

  const slotWidth = plotW / items.length;
  const barWidth = Math.min(54, Math.max(24, slotWidth * 0.56));

  return (
    <div className="space-y-4">
      {/* Barra de inspección interactiva */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
        <div className="font-medium text-[#0B1B32] truncate max-w-md">
          Detalle seleccionado:{' '}
          <span className="font-semibold">{activeItem.record.input.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[#0B1B32]">
          <span>
            Cuota:{' '}
            <strong className="text-[#0E7C5B]">
              {formatEUR(activeItem.result.monthlyPayment, 2)}/mes
            </strong>
          </span>
          <span>
            Coste total:{' '}
            <strong>{formatEUR(activeItem.result.totalEstimatedCost)}</strong>
          </span>
          <span>
            Intereses:{' '}
            <span className="text-slate-600">
              {formatEUR(activeItem.result.totalInterestPaid)}
            </span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gráfico 1: Cuota mensual */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
              Cuota mensual estimada (€/mes)
            </h3>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#0E7C5B] font-medium">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#0E7C5B]" />
              Menor cuota
            </span>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            role="img"
            aria-label="Comparativa visual de cuota mensual por vivienda"
          >
            {[0, 0.5, 1].map((tick) => {
              const y = padTop + plotH * (1 - tick);
              const val = maxMonthly * tick;
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {formatEUR(val, 0)}
                  </text>
                </g>
              );
            })}

            {items.map((item, idx) => {
              const cx = padLeft + slotWidth * idx + slotWidth / 2;
              const x = cx - barWidth / 2;
              const h = (item.result.monthlyPayment / maxMonthly) * plotH;
              const y = padTop + plotH - h;
              const isBest =
                Math.abs(item.result.monthlyPayment - lowestMonthly) < 0.01;
              const isSelected = activeItem.record.id === item.record.id;

              return (
                <g
                  key={item.record.id}
                  onMouseEnter={() => setSelectedId(item.record.id)}
                  onClick={() => setSelectedId(item.record.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(2, h)}
                    rx={4}
                    fill={isBest ? '#0E7C5B' : '#0B1B32'}
                    opacity={isSelected ? 1 : 0.85}
                    stroke={isSelected ? '#0B1B32' : 'none'}
                    strokeWidth={isSelected ? 1.5 : 0}
                  />
                  <text
                    x={cx}
                    y={Math.max(12, y - 5)}
                    textAnchor="middle"
                    className="fill-[#0B1B32] text-[10px] font-mono font-semibold"
                  >
                    {formatEUR(item.result.monthlyPayment, 0)}
                  </text>
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-slate-600 text-[10px] font-medium"
                  >
                    {shortLabel(item.record.input.name, idx)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Gráfico 2: Desglose de coste total estimado */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0B1B32]">
              Coste total estimado de la operación (€)
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-xs bg-slate-500" />
                Entrada + gastos
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-xs bg-[#0B1B32]" />
                Hipoteca
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-xs bg-[#0E7C5B]/75" />
                Intereses
              </span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            role="img"
            aria-label="Comparativa visual de coste total estimado desglosado"
          >
            {[0, 0.5, 1].map((tick) => {
              const y = padTop + plotH * (1 - tick);
              const val = maxTotalCost * tick;
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {`${Math.round(val / 1000)}k €`}
                  </text>
                </g>
              );
            })}

            {items.map((item, idx) => {
              const cx = padLeft + slotWidth * idx + slotWidth / 2;
              const x = cx - barWidth / 2;

              const cashH =
                (item.result.totalInitialCashNeeded / maxTotalCost) * plotH;
              const loanH = (item.result.loanAmount / maxTotalCost) * plotH;
              const interestH =
                (item.result.totalInterestPaid / maxTotalCost) * plotH;

              const yCash = padTop + plotH - cashH;
              const yLoan = yCash - loanH;
              const yInterest = yLoan - interestH;

              const isLowestTotal =
                Math.abs(item.result.totalEstimatedCost - lowestTotalCost) < 1;
              const isSelected = activeItem.record.id === item.record.id;

              return (
                <g
                  key={item.record.id}
                  onMouseEnter={() => setSelectedId(item.record.id)}
                  onClick={() => setSelectedId(item.record.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={yInterest}
                    width={barWidth}
                    height={Math.max(0, interestH)}
                    rx={2}
                    fill="rgba(14, 124, 91, 0.72)"
                    opacity={isSelected ? 1 : 0.88}
                  />
                  <rect
                    x={x}
                    y={yLoan}
                    width={barWidth}
                    height={Math.max(0, loanH)}
                    fill="#0B1B32"
                    opacity={isSelected ? 1 : 0.88}
                  />
                  <rect
                    x={x}
                    y={yCash}
                    width={barWidth}
                    height={Math.max(2, cashH)}
                    rx={2}
                    fill="#64748B"
                    opacity={isSelected ? 1 : 0.88}
                  />
                  <text
                    x={cx}
                    y={Math.max(12, yInterest - 5)}
                    textAnchor="middle"
                    className={`text-[10px] font-mono font-semibold ${
                      isLowestTotal ? 'fill-[#0E7C5B]' : 'fill-[#0B1B32]'
                    }`}
                  >
                    {`${Math.round(item.result.totalEstimatedCost / 1000)}k €`}
                  </text>
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-slate-600 text-[10px] font-medium"
                  >
                    {shortLabel(item.record.input.name, idx)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Línea comparativa de % intereses sobre coste total */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {items.map((item) => {
          const interestWeight =
            item.result.totalEstimatedCost > 0
              ? (item.result.totalInterestPaid / item.result.totalEstimatedCost) *
                100
              : 0;
          const isBestTotal =
            Math.abs(item.result.totalEstimatedCost - lowestTotalCost) < 1;
          return (
            <button
              key={item.record.id}
              type="button"
              onClick={() => setSelectedId(item.record.id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                activeItem.record.id === item.record.id
                  ? 'border-[#0B1B32] bg-slate-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50/70'
              }`}
            >
              <div className="text-xs font-semibold text-[#0B1B32] truncate">
                {item.record.input.name}
              </div>
              <div className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                Peso intereses: {formatPercentES(interestWeight, 1)}
              </div>
              {isBestTotal && (
                <div className="mt-1 text-[11px] font-semibold text-[#0E7C5B]">
                  Menor coste total
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
