import React, { useId } from 'react';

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

export const NumericInputField: React.FC<NumericInputFieldProps> = ({
  label,
  value,
  onChange,
  min = 0,
  max = 10000000,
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
  const effectiveSliderMin = sliderMin ?? min;
  const effectiveSliderMax = sliderMax ?? max;
  const effectiveSliderStep = sliderStep ?? step;
  const safeValue = Number.isFinite(value) ? value : 0;

  const [isFocused, setIsFocused] = React.useState(false);
  const [draft, setDraft] = React.useState<string>(() => String(safeValue));

  React.useEffect(() => {
    if (!isFocused) {
      setDraft(String(safeValue));
    }
  }, [safeValue, isFocused]);

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    if (raw === '' || raw === '-' || raw.endsWith('.')) {
      return;
    }
    const parsed = Number(raw);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      onChange(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (draft.trim() === '') {
      onChange(0);
      setDraft('0');
      return;
    }
    const parsed = Number(draft);
    if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
      setDraft(String(safeValue));
    } else {
      onChange(parsed);
      setDraft(String(parsed));
    }
  };

  const isEmptyDraft = isFocused && draft.trim() === '';
  const isOutOfRange = isEmptyDraft || safeValue < min || safeValue > max;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-sm font-medium text-[#0B1B32] leading-snug"
        >
          {label}
          {isAssumption && (
            <span className="ml-2 text-xs font-normal text-slate-500">
              · Supuesto configurable
            </span>
          )}
        </label>
      </div>

      <div className="relative flex items-center">
        <input
          id={inputId}
          type="number"
          inputMode="decimal"
          value={isFocused ? draft : String(safeValue)}
          min={min}
          max={max}
          step={step}
          onFocus={() => {
            setIsFocused(true);
            setDraft(String(safeValue));
          }}
          onBlur={handleBlur}
          onChange={handleNumberChange}
          aria-invalid={isOutOfRange}
          className={`w-full rounded-lg border bg-white px-3.5 py-2.5 pr-14 font-mono text-sm font-medium text-[#0B1B32] tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/30 ${
            isOutOfRange
              ? 'border-red-500 focus:border-red-600'
              : 'border-slate-200 hover:border-slate-300 focus:border-[#0E7C5B]'
          }`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-3.5 text-xs font-medium text-slate-500">
            {unit === 'EUR' ? '€' : unit}
          </span>
        )}
      </div>

      {withSlider && (
        <input
          type="range"
          aria-label={label}
          min={effectiveSliderMin}
          max={effectiveSliderMax}
          step={effectiveSliderStep}
          value={Math.min(effectiveSliderMax, Math.max(effectiveSliderMin, safeValue))}
          onChange={(e) => onChange(Number(e.target.value))}
          className="fintech-slider w-full"
        />
      )}

      {helper && (
        <p className="text-xs text-slate-500 leading-relaxed">{helper}</p>
      )}
      {isOutOfRange && (
        <p className="text-xs text-red-600 font-medium">
          Introduce un valor entre {min} y {max}.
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
      ? 'text-[#0E7C5B] font-semibold'
      : emphasis === 'warning'
        ? 'text-amber-700 font-semibold'
        : emphasis === 'negative'
          ? 'text-red-700 font-semibold'
          : emphasis === 'strong'
            ? 'text-[#0B1B32] font-semibold'
            : 'text-[#0B1B32] font-medium';

  return (
    <div className="flex items-baseline justify-between gap-4 py-3 border-b border-slate-100 last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm text-slate-700">{label}</div>
        {sublabel && (
          <div className="text-xs text-slate-500 mt-0.5">{sublabel}</div>
        )}
      </div>
      <div className={`font-mono text-sm tabular-nums whitespace-nowrap shrink-0 ${valueClass}`}>
        {value}
      </div>
    </div>
  );
};
