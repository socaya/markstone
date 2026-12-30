import React, { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';

/**
 * Accessible contextual information hint (`ⓘ`) — V3.0 Priority 3 / G15.
 * - Reserved 18px slot prevents layout shift.
 * - Accessible via click, tap, Enter, or Space (never hover-only).
 * - Opens at most one viewport-safe popover at a time across the app.
 * - Escape or outside click dismisses and restores focus to the trigger.
 */
const INFO_HINT_OPEN_EVENT = 'markstone:info-hint-open';

export const InfoHint: React.FC<{
  label: string;
  content: React.ReactNode;
  align?: 'left' | 'right';
  revealOnActive?: boolean;
  className?: string;
}> = ({ label, content, align = 'left', revealOnActive = false, className = '' }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onOtherOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail !== id) setOpen(false);
    };
    window.addEventListener(INFO_HINT_OPEN_EVENT, onOtherOpen);
    return () => window.removeEventListener(INFO_HINT_OPEN_EVENT, onOtherOpen);
  }, [id]);

  useEffect(() => {
    if (!open) return;
    const onDocPointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggle = (ev: React.MouseEvent | React.KeyboardEvent) => {
    ev.stopPropagation();
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        window.dispatchEvent(new CustomEvent(INFO_HINT_OPEN_EVENT, { detail: id }));
      }
      return next;
    });
  };

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center justify-center w-5 h-5 align-middle shrink-0 ${className}`}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={`More information: ${label}`}
        aria-expanded={open}
        aria-controls={open ? `hint-pop-${id}` : undefined}
        onClick={toggle}
        className={`inline-flex items-center justify-center w-4 h-4 text-ms-muted hover:text-ms-ink focus:text-ms-ink focus:outline-none focus:ring-1 focus:ring-ms-brand transition-opacity cursor-pointer ${
          revealOnActive && !open
            ? 'opacity-40 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100'
            : 'opacity-85 hover:opacity-100'
        }`}
      >
        <Info className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={`hint-pop-${id}`}
          role="dialog"
          aria-label={label}
          className={`absolute top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-2rem)] bg-ms-surface text-ms-ink text-[11.5px] leading-snug p-2.5 shadow-md ring-1 ring-ms-border ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="font-semibold text-ms-ink mb-0.5">{label}</div>
          <div className="text-ms-secondary font-normal">{content}</div>
        </div>
      )}
    </span>
  );
};

/**
 * Geometric Markstone survey monument emblem.
 * Sharp 0px architectural square housing a hexagonal boundary marker.
 */
export const MarkstoneLogo: React.FC<{
  collapsed?: boolean;
  compact?: boolean;
  size?: 'sm' | 'md';
  inverted?: boolean;
  className?: string;
}> = ({ collapsed = false, compact = false, size = 'md', inverted = false, className = '' }) => {
  const isCollapsed = collapsed || compact;
  const dim = size === 'sm' ? 20 : 22;
  return (
    <span className={`inline-flex items-center gap-2 select-none ${className}`}>
      <svg
        width={dim}
        height={dim}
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
      {!isCollapsed && (
        <span
          className={`font-display text-[15px] font-bold tracking-normal whitespace-nowrap ${
            inverted ? 'text-ms-rail-text' : 'text-ms-ink'
          }`}
        >
          Markstone
        </span>
      )}
    </span>
  );
};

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

export type BadgeTone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'error';

const BADGE_STYLES: Record<BadgeTone, string> = {
  neutral: 'bg-ms-surface-secondary text-ms-secondary',
  brand: 'bg-ms-brand-subtle text-ms-brand',
  info: 'bg-ms-info-subtle text-ms-info',
  success: 'bg-ms-success-subtle text-ms-success',
  warning: 'bg-ms-warning-subtle text-ms-warning',
  error: 'bg-ms-error-subtle text-ms-error',
};

/**
 * Compact 0px architectural label chip (zero pill radius, zero borders).
 */
export const Badge: React.FC<{
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap ${BADGE_STYLES[tone]} ${className}`}
  >
    {children}
  </span>
);

export type OperationalStatus =
  | 'draft'
  | 'planned'
  | 'pending'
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
  pending: 'bg-ms-warning',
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
  pending: 'text-ms-warning',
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
  hint?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, hint, actions }) => {
  // V3.0 Priority 3: Automatically collapse verbose page descriptions (>72 chars) into compact InfoHint (ⓘ)
  const effectiveHint = hint ?? (description && description.length > 72 ? description : undefined);
  const inlineSub = !effectiveHint ? description : undefined;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-ms-surface px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h1 className="font-display text-[19px] leading-snug font-bold tracking-[-0.005em] text-ms-ink truncate">
            {title}
          </h1>
          {effectiveHint && <InfoHint label={title} content={effectiveHint} />}
        </div>
        {inlineSub && (
          <p className="text-[12px] leading-snug text-ms-secondary truncate max-w-3xl mt-0.5">
            {inlineSub}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
  );
};

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  description?: string;
  hint?: string;
  actions?: React.ReactNode;
  noPadding?: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({
  title,
  subtitle,
  description,
  hint,
  actions,
  noPadding = false,
  children,
  className = '',
}) => {
  const rawSub = subtitle ?? description;
  const effectiveHint = hint ?? (rawSub && rawSub.length > 72 ? rawSub : undefined);
  const inlineSub = !effectiveHint ? rawSub : undefined;
  return (
    <section
      className={`bg-ms-surface ${noPadding ? '' : 'p-3.5 space-y-2.5'} ${className}`}
    >
      {(title || actions) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            noPadding ? 'px-3.5 pt-3 pb-2' : ''
          }`}
        >
          <div className="min-w-0">
            {title && (
              <div className="flex items-center gap-1">
                <h2 className="font-display text-[13.5px] font-semibold text-ms-ink leading-tight truncate">
                  {title}
                </h2>
                {effectiveHint && <InfoHint label={title} content={effectiveHint} />}
              </div>
            )}
            {inlineSub && <p className="text-[11.5px] text-ms-secondary mt-0.5">{inlineSub}</p>}
          </div>
          {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
};

export const TabsBar: React.FC<{
  tabs: Array<{ id?: string; key?: string; label: string; icon?: React.ReactNode; count?: number }>;
  activeId?: string;
  activeKey?: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ tabs, activeId, activeKey, onChange, className = '' }) => {
  const current = activeId ?? activeKey ?? '';
  return (
    <div className={`flex flex-wrap items-center gap-1 bg-ms-surface p-1 ${className}`}>
      {tabs.map((tab) => {
        const tabId = tab.id ?? tab.key ?? tab.label;
        const active = tabId === current;
        return (
          <button
            key={tabId}
            type="button"
            onClick={() => onChange(tabId)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              active
                ? 'bg-ms-brand text-white'
                : 'bg-ms-surface-secondary text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono text-[10.5px] px-1 ${
                  active ? 'bg-white/20 text-white' : 'bg-ms-surface text-ms-muted'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export const NoticeBanner: React.FC<{
  tone: 'info' | 'warning' | 'error' | 'success';
  title?: string;
  description?: string;
  children?: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}> = ({ tone, title, description, children, onDismiss, className = '' }) => {
  const styles = {
    info: 'bg-ms-info-subtle text-ms-ink',
    warning: 'bg-ms-warning-subtle text-ms-ink',
    error: 'bg-ms-error-subtle text-ms-error',
    success: 'bg-ms-success-subtle text-ms-ink',
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-3 py-2 text-[12px] flex items-center justify-between gap-3 ${styles} ${className}`}
    >
      <div className="leading-snug flex-1 min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {description && <div className="text-ms-secondary">{description}</div>}
        {children}
      </div>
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
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="py-7 px-5 text-center space-y-1.5 bg-ms-surface">
    {icon && <div className="flex justify-center text-ms-muted mb-1">{icon}</div>}
    <div className="text-[13px] font-semibold text-ms-ink">{title}</div>
    <p className="text-[12px] text-ms-secondary max-w-md mx-auto">{description}</p>
    {action && <div className="pt-1.5">{action}</div>}
  </div>
);
