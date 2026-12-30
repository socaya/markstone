import React from 'react';

/**
 * Geometric Markstone survey monument emblem.
 * Sharp 0px architectural square housing a hexagonal boundary marker.
 */
export const MarkstoneLogo: React.FC<{
  collapsed?: boolean;
  inverted?: boolean;
  className?: string;
}> = ({ collapsed = false, inverted = false, className = '' }) => (
  <span className={`inline-flex items-center gap-2 select-none ${className}`}>
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        width="24"
        height="24"
        rx="0"
        fill={inverted ? '#2451A6' : 'var(--ms-brand)'}
      />
      <path
        d="M12 4.5L18.5 8.75V15.75L12 19.5L5.5 15.75V8.75L12 4.5Z"
        stroke="#FFFFFF"
        strokeWidth="1.65"
        strokeLinejoin="miter"
      />
      <rect x="10.2" y="10.2" width="3.6" height="3.6" fill="#FFFFFF" />
    </svg>
    {!collapsed && (
      <span
        className={`font-display text-[15px] font-bold tracking-[-0.025em] whitespace-nowrap ${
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
  primary: 'bg-ms-brand text-white hover:bg-ms-brand-hover',
  secondary: 'bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover',
  outline: 'bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover',
  ghost: 'bg-transparent text-ms-secondary hover:bg-ms-surface-secondary hover:text-ms-ink',
  destructive: 'bg-ms-error-subtle text-ms-error hover:bg-ms-error hover:text-white',
};

const BUTTON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-[12px] gap-1.5',
  md: 'h-8 px-3 text-[12.5px] gap-1.5',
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
    className={`inline-flex items-center justify-center font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${BUTTON_VARIANT_STYLES[variant]} ${BUTTON_SIZE_STYLES[size]} ${className}`}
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

const STATUS_MARK_COLOR: Record<OperationalStatus, string> = {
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
 * Compact operational status indicator (sharp 6px square mark + plain text).
 */
export const StatusIndicator: React.FC<{
  status: OperationalStatus;
  label: string;
  className?: string;
}> = ({ status, label, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap ${STATUS_TEXT_COLOR[status]} ${className}`}
  >
    <span
      className={`w-1.5 h-1.5 shrink-0 ${STATUS_MARK_COLOR[status]}`}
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
  <div className="flex flex-wrap items-center justify-between gap-3 bg-ms-surface px-3.5 py-2.5">
    <div className="min-w-0">
      <h1 className="font-display text-[19px] leading-tight font-bold tracking-[-0.025em] text-ms-ink">
        {title}
      </h1>
      {description && (
        <p className="text-[12px] leading-snug text-ms-secondary truncate max-w-3xl mt-0.5">
          {description}
        </p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-1.5 shrink-0">{actions}</div>}
  </div>
);

export const NoticeBanner: React.FC<{
  tone: 'info' | 'warning' | 'error' | 'success';
  children: React.ReactNode;
  onDismiss?: () => void;
}> = ({ tone, children, onDismiss }) => {
  const styles = {
    info: 'bg-ms-info-subtle text-ms-ink',
    warning: 'bg-ms-warning-subtle text-ms-ink',
    error: 'bg-ms-error-subtle text-ms-error',
    success: 'bg-ms-success-subtle text-ms-ink',
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-3 py-2 text-[12px] flex items-center justify-between gap-3 ${styles}`}
    >
      <div className="leading-snug">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-[11.5px] font-medium text-ms-secondary hover:text-ms-ink px-1.5 py-0.5 hover:bg-black/5 shrink-0"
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
  <div className="py-7 px-5 text-center space-y-1.5">
    <div className="text-[13px] font-semibold text-ms-ink">{title}</div>
    <p className="text-[12px] text-ms-secondary max-w-md mx-auto">{description}</p>
    {action && <div className="pt-1.5">{action}</div>}
  </div>
);
