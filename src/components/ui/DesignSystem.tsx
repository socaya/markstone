import React from 'react';

/**
 * Geometric Markstone survey monument emblem.
 * Represents a surveyed hexagonal boundary marker with an exact centre point.
 */
export const MarkstoneLogo: React.FC<{
  collapsed?: boolean;
  inverted?: boolean;
  className?: string;
}> = ({ collapsed = false, inverted = false, className = '' }) => (
  <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        width="24"
        height="24"
        rx="5"
        fill={inverted ? '#1D4ED8' : 'var(--ms-brand)'}
      />
      <path
        d="M12 4.5L18.5 8.75V15.75L12 19.5L5.5 15.75V8.75L12 4.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="#FFFFFF" />
    </svg>
    {!collapsed && (
      <span
        className={`font-display text-[17px] font-bold tracking-[-0.025em] whitespace-nowrap ${
          inverted ? 'text-ms-rail-text' : 'text-ms-ink'
        }`}
      >
        Markstone
      </span>
    )}
  </span>
);

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-ms-brand text-white border border-ms-brand hover:bg-ms-brand-hover hover:border-ms-brand-hover',
  secondary:
    'bg-ms-surface-secondary text-ms-ink border border-ms-border hover:bg-ms-border/60',
  outline:
    'bg-ms-surface text-ms-ink border border-ms-border hover:bg-ms-surface-hover hover:border-ms-border-strong',
  ghost:
    'bg-transparent text-ms-secondary border border-transparent hover:bg-ms-surface-secondary hover:text-ms-ink',
  destructive:
    'bg-ms-surface text-ms-error border border-ms-error/35 hover:bg-ms-error-subtle',
};

const BUTTON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-[13px] gap-1.5',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'outline',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center rounded-[6px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-45 disabled:cursor-not-allowed ${BUTTON_VARIANT_STYLES[variant]} ${BUTTON_SIZE_STYLES[size]} ${className}`}
    {...props}
  />
);

export type OperationalStatus =
  | 'draft'
  | 'planned'
  | 'in_progress'
  | 'review'
  | 'approved'
  | 'active'
  | 'rejected'
  | 'revoked'
  | 'overdue'
  | 'archived';

const STATUS_DOT_COLOR: Record<OperationalStatus, string> = {
  draft: 'bg-ms-muted',
  planned: 'bg-ms-muted',
  in_progress: 'bg-ms-info',
  review: 'bg-ms-warning',
  approved: 'bg-ms-success',
  active: 'bg-ms-success',
  rejected: 'bg-ms-error',
  revoked: 'bg-ms-error',
  overdue: 'bg-ms-error',
  archived: 'bg-ms-muted',
};

const STATUS_TEXT_COLOR: Record<OperationalStatus, string> = {
  draft: 'text-ms-secondary',
  planned: 'text-ms-secondary',
  in_progress: 'text-ms-info',
  review: 'text-ms-warning',
  approved: 'text-ms-success',
  active: 'text-ms-success',
  rejected: 'text-ms-error',
  revoked: 'text-ms-error',
  overdue: 'text-ms-error',
  archived: 'text-ms-muted',
};

/**
 * Compact operational status indicator (dot + plain text, never a coloured capsule pill).
 */
export const StatusIndicator: React.FC<{
  status: OperationalStatus;
  label: string;
  className?: string;
}> = ({ status, label, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${STATUS_TEXT_COLOR[status]} ${className}`}
  >
    <span
      className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT_COLOR[status]}`}
      aria-hidden="true"
    />
    <span>{label}</span>
  </span>
);

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-ms-border">
    <div className="min-w-0 space-y-1">
      <h1 className="font-display text-[26px] leading-[1.2] font-bold tracking-[-0.025em] text-ms-ink">
        {title}
      </h1>
      {description && (
        <p className="text-sm leading-relaxed text-ms-secondary max-w-3xl">{description}</p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const NoticeBanner: React.FC<{
  tone: 'info' | 'warning' | 'error' | 'success';
  children: React.ReactNode;
  onDismiss?: () => void;
}> = ({ tone, children, onDismiss }) => {
  const styles = {
    info: 'bg-ms-info-subtle border-ms-info/25 text-ms-ink',
    warning: 'bg-ms-warning-subtle border-ms-warning/30 text-ms-ink',
    error: 'bg-ms-error-subtle border-ms-error/30 text-ms-error',
    success: 'bg-ms-success-subtle border-ms-success/30 text-ms-ink',
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-start justify-between gap-3 ${styles}`}
    >
      <div className="leading-snug">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-medium text-ms-secondary hover:text-ms-ink underline shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="py-10 px-6 text-center space-y-2">
    <div className="text-sm font-semibold text-ms-ink">{title}</div>
    <p className="text-[13px] text-ms-secondary max-w-md mx-auto">{description}</p>
    {action && <div className="pt-2">{action}</div>}
  </div>
);
