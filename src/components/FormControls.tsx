import React, { useId } from 'react';
import { formatNumberES } from '../utils/finance';

interface NumericInputFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: 'EUR' | '%' | 'años';
  helper?: string;
  withSlider?: boolean;
  sliderMin?: number;
  sliderMax?: number;
  sliderStep?: number;
  isAssumption?: boolean;
}

const SLIDER_BRACKETS = [
  10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000,
  250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000, 25_000_000,
  50_000_000, 100_000_000, 250_000_000,
];

function computeAdaptiveSliderMax(
  baseMax: number,
  hardMax: number,
  currentValue: number
): number {
  if (currentValue <= baseMax) return baseMax;
  const target = Math.min(hardMax, Math.max(baseMax, currentValue * 1.25));
  const bracket = SLIDER_BRACKETS.find((b) => b >= target && b <= hardMax);
  return bracket ?? Math.min(hardMax, Math.ceil(target));
}

function computeAdaptiveSliderStep(baseStep: number, adaptiveMax: number, baseMax: number): number {
  if (adaptiveMax <= baseMax) return baseStep;
  const scaled = Math.pow(10, Math.max(0, Math.floor(Math.log10(adaptiveMax)) - 2));
  return Math.max(baseStep, scaled);
}

export function parseSpanishNumericInput(
  raw: string,
  unit?: 'EUR' | '%' | 'años'
): number | null {
  const cleaned = raw.replace(/[€%\s\u00A0]/g, '').trim();
  if (cleaned === '' || cleaned === '-' || cleaned === ',' || cleaned === '.') {
    return null;
  }

  let normalized = cleaned;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    if (commaCount > 1) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  } else if (hasDot) {
    if (unit !== '%' && unit !== 'años' && /^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return null;
  }
  return parsed;
}

function formatDisplayNumber(val: number, step: number, unit?: 'EUR' | '%' | 'años'): string {
  const safe = Number.isFinite(val) ? val : 0;
  const hasDecimals = Math.abs(safe % 1) > 1e-6;
  const maxFrac = hasDecimals ? (step < 0.1 ? 3 : 2) : unit === '%' && step < 1 ? 2 : 0;
  return new Intl.NumberFormat('es-ES', {
    useGrouping: (unit === 'años' ? false : 'always') as unknown as boolean,
    minimumFractionDigits: unit === '%' && step < 1 && !hasDecimals ? 2 : 0,
    maximumFractionDigits: maxFrac,
  }).format(safe);
}

export const NumericInputField: React.FC<NumericInputFieldProps> = ({
  label,
  value,
  onChange,
  min = 0,
  max = 250_000_000,
  step = 1,
  unit,
  helper,
  withSlider = false,
  sliderMin,
  sliderMax,
  sliderStep,
  isAssumption = false,
}) => {
  const inputId = useId();
  const safeValue = Number.isFinite(value) ? value : 0;

  const baseSliderMin = sliderMin ?? min;
  const baseSliderMax = sliderMax ?? max;
  const baseSliderStep = sliderStep ?? step;
  const effectiveSliderMax = computeAdaptiveSliderMax(baseSliderMax, max, safeValue);
  const effectiveSliderStep = computeAdaptiveSliderStep(
    baseSliderStep,
    effectiveSliderMax,
    baseSliderMax
  );
  const sliderExpanded = effectiveSliderMax > baseSliderMax;

  const [isFocused, setIsFocused] = React.useState(false);
  const [draft, setDraft] = React.useState<string>(() =>
    formatDisplayNumber(safeValue, step, unit)
  );

  React.useEffect(() => {
    if (!isFocused) {
      setDraft(formatDisplayNumber(safeValue, step, unit));
    }
  }, [safeValue, isFocused, step, unit]);

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    if (
      raw.trim() === '' ||
      raw.trim() === '-' ||
      raw.endsWith('.') ||
      raw.endsWith(',')
    ) {
      return;
    }
    const parsed = parseSpanishNumericInput(raw, unit);
    if (parsed !== null) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (draft.trim() === '') {
      onChange(0);
      setDraft(formatDisplayNumber(0, step, unit));
      return;
    }
    const parsed = parseSpanishNumericInput(draft, unit);
    if (parsed === null) {
      setDraft(formatDisplayNumber(safeValue, step, unit));
    } else {
      onChange(parsed);
      setDraft(formatDisplayNumber(parsed, step, unit));
    }
  };

  const isEmptyDraft = isFocused && draft.trim() === '';
  const isOutOfRange = isEmptyDraft || safeValue < min || safeValue > max;
  const helperId = helper ? `${inputId}-helper` : undefined;
  const errorId = isOutOfRange ? `${inputId}-error` : undefined;
  const describedBy = [helperId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-[13px] font-medium text-[#0C192C] leading-snug"
        >
          {label}
          {isAssumption && (
            <span className="ml-2 text-xs font-normal text-[#667085]">
              · Supuesto
            </span>
          )}
        </label>
        {withSlider && sliderExpanded && (
          <span className="font-display text-[10px] font-medium text-[#0D9468] tabular-nums">
            Escala hasta {formatNumberES(effectiveSliderMax)}
          </span>
        )}
      </div>

      <div className="relative flex items-center">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          value={isFocused ? draft : formatDisplayNumber(safeValue, step, unit)}
          onFocus={(e) => {
            setIsFocused(true);
            const rawEditable =
              Math.abs(safeValue % 1) > 1e-6
                ? String(safeValue).replace('.', ',')
                : String(safeValue);
            setDraft(rawEditable);
            requestAnimationFrame(() => {
              try {
                e.target.select();
              } catch {
                // ignore selection error on detached input
              }
            });
          }}
          onBlur={handleBlur}
          onChange={handleNumberChange}
          aria-invalid={isOutOfRange}
          aria-describedby={describedBy}
          className={`w-full min-h-[42px] rounded-xl border bg-white px-3.5 py-2 pr-14 font-display text-sm font-semibold text-[#0F172A] tabular-nums transition-colors focus:outline-none focus-visible:ring-2 ${
            isOutOfRange
              ? 'border-[#D92D20] focus:border-[#B42318] focus-visible:ring-[#D92D20]/15'
              : 'border-[#DCE5E1] hover:border-[#B8CEC5] focus:border-[#0D9468] focus-visible:ring-[#0D9468]/15'
          }`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-2.5 rounded-md bg-[#F2F6F4] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
            {unit === 'EUR' ? '€' : unit}
          </span>
        )}
      </div>

      {withSlider && (
        <div className="pt-0.5">
          <input
            type="range"
            aria-label={label}
            min={baseSliderMin}
            max={effectiveSliderMax}
            step={effectiveSliderStep}
            value={Math.min(effectiveSliderMax, Math.max(baseSliderMin, safeValue))}
            onChange={(e) => onChange(Number(e.target.value))}
            className="fintech-slider w-full"
          />
        </div>
      )}

      {helper && (
        <p id={helperId} className="text-xs text-[#667085] leading-relaxed">
          {helper}
        </p>
      )}
      {isOutOfRange && (
        <p id={errorId} role="alert" className="text-xs text-[#B42318] font-medium">
          Introduce un valor entre {formatNumberES(min)} y {formatNumberES(max)}.
        </p>
      )}
    </div>
  );
};

interface BreakdownRowProps {
  label: string;
  value: string;
  sublabel?: string;
  emphasis?: 'default' | 'positive' | 'warning' | 'negative' | 'strong';
}

export const BreakdownRow: React.FC<BreakdownRowProps> = ({
  label,
  value,
  sublabel,
  emphasis = 'default',
}) => {
  const valueClass =
    emphasis === 'positive'
      ? 'text-[#0A7B59] font-semibold'
      : emphasis === 'warning'
        ? 'text-[#B54708] font-semibold'
        : emphasis === 'negative'
          ? 'text-[#B42318] font-semibold'
          : emphasis === 'strong'
            ? 'text-[#0A1628] font-semibold'
            : 'text-[#0A1628] font-medium';

  return (
    <div className="flex items-baseline justify-between gap-4 py-3 border-b border-[#F1F3F6] last:border-b-0">
      <div className="min-w-0">
        <div className="text-[13.5px] text-[#344054]">{label}</div>
        {sublabel && (
          <div className="text-xs text-[#667085] mt-0.5 leading-relaxed">{sublabel}</div>
        )}
      </div>
      <div className={`font-mono text-[13.5px] tabular-nums whitespace-nowrap shrink-0 ${valueClass}`}>
        {value}
      </div>
    </div>
  );
};
