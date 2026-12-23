import React, { useState } from 'react';
import { formatCompactEUR, formatEUR, formatPercentES } from '../../utils/finance';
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] px-4 py-2.5 text-xs">
        <div className="font-medium text-[#0C192C] truncate max-w-md">
          Detalle seleccionado:{' '}
          <span className="font-semibold">{activeItem.record.input.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[#0C192C]">
          <span>
            Cuota:{' '}
            <strong className="text-[#0C7A59]">
              {formatEUR(activeItem.result.monthlyPayment, 2)}/mes
            </strong>
          </span>
          <span>
            Coste total:{' '}
            <strong>{formatEUR(activeItem.result.totalEstimatedCost)}</strong>
          </span>
          <span>
            Intereses:{' '}
            <span className="text-[#475467]">
              {formatEUR(activeItem.result.totalInterestPaid)}
            </span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gráfico 1: Cuota mensual */}
        <div className="ft-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0C192C]">
              Cuota mensual estimada (€/mes)
            </h3>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#0C7A59] font-medium">
              <span className="inline-block h-2 w-2 rounded-xs bg-[#0C7A59]" />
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
                    rx={3}
                    fill={isBest ? '#0C7A59' : '#0C192C'}
                    opacity={isSelected ? 1 : 0.84}
                    stroke={isSelected ? '#0C192C' : 'none'}
                    strokeWidth={isSelected ? 1.5 : 0}
                  />
                  <text
                    x={cx}
                    y={Math.max(12, y - 5)}
                    textAnchor="middle"
                    className="fill-[#0C192C] text-[10px] font-mono font-semibold"
                  >
                    {formatEUR(item.result.monthlyPayment, 0)}
                  </text>
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-[#475467] text-[10px] font-medium"
                  >
                    {shortLabel(item.record.input.name, idx)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Gráfico 2: Desglose de coste total estimado */}
        <div className="ft-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#0C192C]">
              Coste total estimado de la operación (€)
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475467]">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-xs bg-[#667085]" />
                Entrada + gastos
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-xs bg-[#0C192C]" />
                Hipoteca
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-xs bg-[#0C7A59]/75" />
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
                    fill="rgba(12, 122, 89, 0.68)"
                    opacity={isSelected ? 1 : 0.88}
                  />
                  <rect
                    x={x}
                    y={yLoan}
                    width={barWidth}
                    height={Math.max(0, loanH)}
                    fill="#0C192C"
                    opacity={isSelected ? 1 : 0.88}
                  />
                  <rect
                    x={x}
                    y={yCash}
                    width={barWidth}
                    height={Math.max(2, cashH)}
                    rx={2}
                    fill="#667085"
                    opacity={isSelected ? 1 : 0.88}
                  />
                  <text
                    x={cx}
                    y={Math.max(12, yInterest - 5)}
                    textAnchor="middle"
                    className={`text-[10px] font-mono font-semibold ${
                      isLowestTotal ? 'fill-[#0C7A59]' : 'fill-[#0C192C]'
                    }`}
                  >
                    {formatCompactEUR(item.result.totalEstimatedCost)}
                  </text>
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-[#475467] text-[10px] font-medium"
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
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                activeItem.record.id === item.record.id
                  ? 'border-[#0C192C] bg-[#F7F8FA]'
                  : 'border-[#E4E7EC] bg-white hover:bg-[#F7F8FA]/80 hover:border-[#D0D5DD]'
              }`}
            >
              <div className="text-xs font-semibold text-[#0C192C] truncate">
                {item.record.input.name}
              </div>
              <div className="mt-1 font-mono text-xs text-[#475467] tabular-nums">
                Peso intereses: {formatPercentES(interestWeight, 1)}
              </div>
              {isBestTotal && (
                <div className="mt-1 text-[11px] font-semibold text-[#0C7A59]">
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
