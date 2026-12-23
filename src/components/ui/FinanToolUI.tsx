import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
} from 'lucide-react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  inverted?: boolean;
}

/**
 * Refined geometric monogram for FinanTool:
 * Emerald-accent roofline + ledger columns on slate or white.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  showWordmark = false,
  subtitle,
  inverted = false,
}) => {
  const boxClass =
    size === 'sm'
      ? 'h-6 w-6 rounded-lg'
      : size === 'lg'
        ? 'h-9 w-9 rounded-xl'
        : 'h-7 w-7 rounded-lg';

  const svgClass =
    size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  const titleClass =
    size === 'sm'
      ? 'text-sm'
      : size === 'lg'
        ? 'text-lg'
        : 'text-[15px]';

  return (
    <span className="inline-flex items-center gap-2.5 min-w-0 select-none">
      <span
        aria-hidden="true"
        className={`${boxClass} inline-flex items-center justify-center shrink-0 ${
          inverted
            ? 'bg-white text-[#0F172A]'
            : 'bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white shadow-sm'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={svgClass}
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M4.5 11.2L12 5.2L19.5 11.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="6.5" y="13.5" width="2.4" height="5.5" rx="0.8" fill="currentColor" fillOpacity="0.55" />
          <rect x="10.8" y="11" width="2.4" height="8" rx="0.8" fill="currentColor" />
          <rect x="15.1" y="12.2" width="2.4" height="6.8" rx="0.8" fill="#34D399" />
        </svg>
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-none min-w-0">
          <span
            className={`font-display ${titleClass} font-bold tracking-[-0.03em] whitespace-nowrap ${
              inverted ? 'text-white' : 'text-[#0F172A]'
            }`}
          >
            FinanTool
          </span>
          {subtitle && (
            <span
              className={`mt-0.5 text-[10px] font-medium tracking-[0.02em] ${
                inverted ? 'text-slate-300' : 'text-[#64748B]'
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
};

interface PageHeaderProps {
  kicker?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  kicker,
  title,
  description,
  actions,
  className = '',
}) => (
  <header
    className={`flex flex-col md:flex-row md:items-end justify-between gap-5 pb-2 ${className}`}
  >
    <div className="space-y-1.5 max-w-2xl">
      {kicker && <p className="ft-kicker">{kicker}</p>}
      <h1 className="font-display text-2xl sm:text-[32px] font-bold tracking-[-0.035em] text-[#0F172A] leading-[1.12] text-balance">
        {title}
      </h1>
      {description && (
        <p className="text-sm sm:text-[15px] text-[#475569] leading-relaxed">{description}</p>
      )}
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
    )}
  </header>
);

export type StatusTone = 'info' | 'success' | 'warning' | 'error' | 'loading';

interface StatusBannerProps {
  tone: StatusTone;
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}

const STATUS_STYLES: Record<
  StatusTone,
  { box: string; icon: string; title: string; close: string }
> = {
  info: {
    box: 'border-[#E6ECE9] bg-[#F4F7F6] text-[#334155]',
    icon: 'text-[#0F172A]',
    title: 'text-[#0F172A]',
    close: 'text-[#64748B] hover:bg-[#E6ECE9] hover:text-[#0F172A]',
  },
  success: {
    box: 'border-[#CBECE0] bg-[#ECFDF5] text-[#064E3B]',
    icon: 'text-[#0D9468]',
    title: 'text-[#064E3B]',
    close: 'text-[#0D9468] hover:bg-[#D1FAE5]',
  },
  warning: {
    box: 'border-[#F5D6A7] bg-[#FFFBEB] text-[#78350F]',
    icon: 'text-[#B45309]',
    title: 'text-[#78350F]',
    close: 'text-[#B45309] hover:bg-[#FEF3C7]',
  },
  error: {
    box: 'border-[#FECACA] bg-[#FEF2F2] text-[#7F1D1D]',
    icon: 'text-[#DC2626]',
    title: 'text-[#7F1D1D]',
    close: 'text-[#DC2626] hover:bg-[#FEE2E2]',
  },
  loading: {
    box: 'border-[#E6ECE9] bg-white text-[#475569]',
    icon: 'text-[#0D9468]',
    title: 'text-[#0F172A]',
    close: 'text-[#64748B] hover:bg-[#F3F6F5]',
  },
};

export const StatusBanner: React.FC<StatusBannerProps> = ({
  tone,
  title,
  children,
  action,
  onDismiss,
  dismissLabel = 'Cerrar aviso',
  className = '',
}) => {
  const styles = STATUS_STYLES[tone];
  const role = tone === 'error' || tone === 'warning' ? 'alert' : 'status';

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'error'
          ? AlertCircle
          : tone === 'loading'
            ? Loader2
            : Info;

  return (
    <div
      role={role}
      className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-[13px] ${styles.box} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon
          className={`h-4 w-4 shrink-0 mt-0.5 ${styles.icon} ${
            tone === 'loading' ? 'animate-spin' : ''
          }`}
        />
        <div className="space-y-0.5 min-w-0 leading-relaxed">
          {title && <div className={`font-semibold ${styles.title}`}>{title}</div>}
          <div>{children}</div>
        </div>
      </div>

      {(action || onDismiss) && (
        <div className="flex items-center gap-2 shrink-0">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={dismissLabel}
              className={`rounded-lg p-1 transition-colors ${styles.close}`}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
