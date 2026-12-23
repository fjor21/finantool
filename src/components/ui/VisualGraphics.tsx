import React, { useState } from 'react';
import { Home } from 'lucide-react';

interface EditorialPhotoFrameProps {
  src: string;
  alt: string;
  aspectClass?: string;
  className?: string;
  imgClassName?: string;
  children?: React.ReactNode;
}

/**
 * Contenedor fotográfico editorial con fallback seguro (Zero-Broken-Image Policy).
 */
export const EditorialPhotoFrame: React.FC<EditorialPhotoFrameProps> = ({
  src,
  alt,
  aspectClass = 'aspect-[4/3]',
  className = '',
  imgClassName = '',
  children,
}) => {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative ft-photo-frame bg-gradient-to-br from-[#EAF5F0] via-[#F2F7F5] to-[#E2EEF4] ${aspectClass} ${className}`}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="eager"
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover ${imgClassName}`}
        />
      ) : (
        <div className="h-full w-full flex flex-col items-center justify-center gap-2 p-6 text-center text-[#0F172A]">
          <span className="h-12 w-12 rounded-2xl ft-icon-tile-mint flex items-center justify-center">
            <Home className="h-5 w-5" />
          </span>
          <span className="text-xs font-medium text-[#52606D] max-w-[20ch]">{alt}</span>
        </div>
      )}
      {children}
    </div>
  );
};

interface RadialProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label: string;
  valueText: string;
  sublabel?: string;
  variant?: 'navy' | 'light';
  accentColor?: string;
}

/**
 * Anillo SVG limpio de progreso o esfuerzo DTI (tabular, sin librerías externas).
 */
export const RadialProgressRing: React.FC<RadialProgressRingProps> = ({
  percent,
  size = 112,
  strokeWidth = 9,
  label,
  valueText,
  sublabel,
  variant = 'navy',
  accentColor,
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const isNavy = variant === 'navy';
  const trackStroke = isNavy ? 'rgba(255, 255, 255, 0.14)' : '#E6ECE9';
  const activeStroke = accentColor ?? (isNavy ? '#34D399' : '#0D9468');
  const valueClass = isNavy ? 'text-white' : 'text-[#0F172A]';
  const subClass = isNavy ? 'text-white/65' : 'text-[#64748B]';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label}: ${valueText}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackStroke}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={activeStroke}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span className={`font-display text-lg font-bold tabular-nums leading-none ${valueClass}`}>
          {valueText}
        </span>
        {sublabel && (
          <span className={`mt-1 text-[11px] font-medium leading-tight ${subClass}`}>
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};

export interface StackedCostSegment {
  label: string;
  amount: number;
  color: string;
}

interface StackedCostBarProps {
  segments: StackedCostSegment[];
  formatValue: (val: number) => string;
}

/**
 * Barra horizontal apilada para visualizar de un vistazo dónde va cada euro.
 */
export const StackedCostBar: React.FC<StackedCostBarProps> = ({
  segments,
  formatValue,
}) => {
  const valid = segments.filter((s) => Number.isFinite(s.amount) && s.amount > 0);
  const total = valid.reduce((acc, s) => acc + s.amount, 0);
  if (total <= 0) return null;

  return (
    <div className="space-y-3">
      <div
        className="h-3 w-full overflow-hidden rounded-full bg-[#EEF3F1] flex gap-[2px]"
        role="img"
        aria-label={valid
          .map((s) => `${s.label}: ${Math.round((s.amount / total) * 100)}%`)
          .join(', ')}
      >
        {valid.map((seg) => {
          const pct = Math.max(2, (seg.amount / total) * 100);
          return (
            <div
              key={seg.label}
              title={`${seg.label}: ${formatValue(seg.amount)} (${Math.round((seg.amount / total) * 100)}%)`}
              style={{ width: `${pct}%`, backgroundColor: seg.color }}
              className="h-full first:rounded-l-full last:rounded-r-full transition-all duration-300"
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#475569]">
        {valid.map((seg) => {
          const pct = Math.round((seg.amount / total) * 100);
          return (
            <div key={seg.label} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: seg.color }}
                aria-hidden="true"
              />
              <span>{seg.label}</span>
              <span className="font-semibold text-[#0F172A] tabular-nums">{pct} %</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
