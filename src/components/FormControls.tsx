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
          aria-describedby={describedBy}
          className={`w-full min-h-[42px] rounded-lg border bg-white px-3.5 py-2 pr-14 font-mono text-sm font-medium text-[#0C192C] tabular-nums transition-colors focus:outline-none focus-visible:ring-2 ${
            isOutOfRange
              ? 'border-[#D92D20] focus:border-[#B42318] focus-visible:ring-[#D92D20]/15'
              : 'border-[#D0D5DD] hover:border-[#98A2B3] focus:border-[#0C192C] focus-visible:ring-[#0C7A59]/15'
          }`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-2.5 rounded-md bg-[#F7F8FA] px-2 py-0.5 font-mono text-[11px] font-medium text-[#667085]">
            {unit === 'EUR' ? '€' : unit}
          </span>
        )}
      </div>

      {withSlider && (
        <div className="pt-0.5">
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
        </div>
      )}

      {helper && (
        <p id={helperId} className="text-xs text-[#667085] leading-relaxed">
          {helper}
        </p>
      )}
      {isOutOfRange && (
        <p id={errorId} role="alert" className="text-xs text-[#B42318] font-medium">
          Introduce un valor entre {min.toLocaleString('es-ES')} y{' '}
          {max.toLocaleString('es-ES')}.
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
      ? 'text-[#0C7A59] font-semibold'
      : emphasis === 'warning'
        ? 'text-[#B54708] font-semibold'
        : emphasis === 'negative'
          ? 'text-[#B42318] font-semibold'
          : emphasis === 'strong'
            ? 'text-[#0C192C] font-semibold'
            : 'text-[#0C192C] font-medium';

  return (
    <div className="flex items-baseline justify-between gap-4 py-3 px-2 -mx-2 rounded-md border-b border-[#EAECF0] last:border-b-0 hover:bg-[#F7F8FA]/80 transition-colors">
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
