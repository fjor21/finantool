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
 * Geometric European fintech monogram for FinanTool:
 * Architectural precision bars + clean ascending roofline stroke.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  showWordmark = false,
  subtitle,
  inverted = false,
}) => {
  const boxClass =
    size === 'sm'
      ? 'h-6 w-6 rounded-md'
      : size === 'lg'
        ? 'h-9 w-9 rounded-lg'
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
            ? 'bg-white text-[#0C192C]'
            : 'bg-[#0C192C] text-white ring-1 ring-inset ring-white/10'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={svgClass}
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Architectural roofline / precision equity curve */}
          <path
            d="M4.5 11.2L12 5.2L19.5 11.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Precision vertical ledger columns */}
          <rect x="6.5" y="13.5" width="2.4" height="5.5" rx="0.7" fill="currentColor" fillOpacity="0.65" />
          <rect x="10.8" y="11" width="2.4" height="8" rx="0.7" fill="currentColor" />
          <rect x="15.1" y="12.2" width="2.4" height="6.8" rx="0.7" fill="#10B981" />
        </svg>
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-none min-w-0">
          <span
            className={`font-display ${titleClass} font-bold tracking-[-0.025em] whitespace-nowrap ${
              inverted ? 'text-white' : 'text-[#0C192C]'
            }`}
          >
            FinanTool
          </span>
          {subtitle && (
            <span
              className={`mt-0.5 text-[10px] font-medium tracking-[0.02em] ${
                inverted ? 'text-slate-300' : 'text-[#667085]'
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
    className={`flex flex-col md:flex-row md:items-end justify-between gap-5 border-b border-[#EAECEF] pb-6 ${className}`}
  >
    <div className="space-y-2 max-w-2xl">
      {kicker && <p className="ft-kicker">{kicker}</p>}
      <h1 className="font-display text-2xl sm:text-[32px] font-bold tracking-[-0.03em] text-[#0A1628] leading-[1.12] text-balance">
        {title}
      </h1>
      {description && (
        <p className="text-sm sm:text-[15px] text-[#475467] leading-relaxed">{description}</p>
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
    box: 'border-[#E4E7EC] bg-[#F7F8FA] text-[#344054]',
    icon: 'text-[#0C192C]',
    title: 'text-[#0C192C]',
    close: 'text-[#667085] hover:bg-[#E4E7EC]/60 hover:text-[#0C192C]',
  },
  success: {
    box: 'border-[#BCE3D6] bg-[#ECF7F3] text-[#0B3B2C]',
    icon: 'text-[#0C7A59]',
    title: 'text-[#0C192C]',
    close: 'text-[#0C7A59] hover:bg-[#D5EFE6]',
  },
  warning: {
    box: 'border-[#F5D6A7] bg-[#FFFAEB] text-[#7A2E0E]',
    icon: 'text-[#B54708]',
    title: 'text-[#0C192C]',
    close: 'text-[#B54708] hover:bg-[#FEF0C7]',
  },
  error: {
    box: 'border-[#F4C7C3] bg-[#FEF3F2] text-[#7A271A]',
    icon: 'text-[#B42318]',
    title: 'text-[#0C192C]',
    close: 'text-[#B42318] hover:bg-[#FEE4E2]',
  },
  loading: {
    box: 'border-[#E4E7EC] bg-white text-[#475467]',
    icon: 'text-[#0C7A59]',
    title: 'text-[#0C192C]',
    close: 'text-[#667085] hover:bg-[#F2F4F7]',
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
