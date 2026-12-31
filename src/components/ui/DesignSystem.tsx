import React, { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
export {
  MarkstoneLogo,
  resolveLogoLayout,
  resolveLogoTreatment,
  LOGO_MIN_WIDTH_PX,
  LOGO_INTRINSIC,
  type LogoLayout,
  type LogoTreatment,
  type LogoBackground,
  type MarkstoneLogoProps,
} from './MarkstoneLogo';

/**
 * Accessible contextual information hint (`ⓘ`).
 * - Reserved 20px slot prevents layout shift.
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
        className={`inline-flex items-center justify-center w-4 h-4 rounded text-ms-secondary hover:text-ms-ink focus:text-ms-ink transition-opacity cursor-pointer ${
          revealOnActive && !open
            ? 'opacity-50 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100'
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
          className={`absolute top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-[6px] bg-ms-surface text-ms-ink text-[12px] leading-snug p-3 shadow-lg border border-ms-border ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="font-bold text-ms-ink mb-0.5">{label}</div>
          <div className="text-ms-secondary font-normal">{content}</div>
        </div>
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
  primary:
    'bg-[var(--msb-action)] text-[var(--msb-on-action)] border border-[var(--msb-action-edge)] font-bold hover:bg-[var(--msb-hover)] active:bg-[var(--msb-pressed)] disabled:bg-[var(--msb-disabled)] disabled:text-[var(--msb-on-disabled)] disabled:border-[var(--msb-divider)]',
  secondary:
    'bg-[var(--msb-surface)] text-[var(--msb-text)] border border-[var(--msb-outline)] font-semibold hover:bg-[var(--msb-subtle)]',
  outline:
    'bg-[var(--msb-surface)] text-[var(--msb-text)] border border-[var(--msb-divider)] font-semibold hover:border-[var(--msb-outline)] hover:bg-[var(--msb-subtle)]',
  ghost:
    'bg-transparent text-[var(--msb-secondary)] border border-transparent font-medium hover:bg-[var(--msb-subtle)] hover:text-[var(--msb-text)]',
  destructive:
    'bg-[var(--msb-danger)] text-[var(--msb-on-danger)] border border-transparent font-bold hover:opacity-90',
};

// Button heights match the canonical object scale: 36px / 40px — no other
// sizes are allowed. Keep text sizing at 13px/14px so a sm button is
// readable next to body copy without shrinking the interface.
const BUTTON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-[13px] gap-1.5 rounded-[6px]',
  md: 'h-10 px-4 text-[14px] gap-2 rounded-[6px]',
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
    className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${BUTTON_VARIANT_STYLES[variant]} ${BUTTON_SIZE_STYLES[size]} ${className}`}
    {...props}
  />
);

export type BadgeTone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'error';

// A Badge renders as a flat text label preceded by a small colored dot.
// Pill/chip styling was removed on 2026-12-31 — product rule: routine data
// should read as plain text, not as a decorative chip. Semantic tone drives
// the dot color only; the label picks up the ambient text style so Badges
// slot cleanly into tables, forms and inline captions without a shape.
const BADGE_DOT_COLOR: Record<BadgeTone, string> = {
  neutral: 'bg-ms-muted',
  brand: 'bg-ms-brand',
  info: 'bg-ms-info',
  success: 'bg-ms-success',
  warning: 'bg-ms-warning',
  error: 'bg-ms-error',
};

export const Badge: React.FC<{
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 whitespace-nowrap text-inherit ${className}`}
  >
    <span
      aria-hidden="true"
      className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${BADGE_DOT_COLOR[tone]}`}
    />
    <span>{children}</span>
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
  draft: 'bg-ms-warning',
  planned: 'bg-ms-secondary',
  pending: 'bg-ms-warning',
  in_progress: 'bg-ms-info',
  review: 'bg-ms-warning',
  approved: 'bg-ms-success',
  active: 'bg-ms-success',
  rejected: 'bg-ms-error',
  revoked: 'bg-ms-error',
  overdue: 'bg-ms-error',
  archived: 'bg-ms-secondary',
};

const STATUS_TEXT_COLOR: Record<OperationalStatus, string> = {
  draft: 'text-ms-warning',
  planned: 'text-ms-secondary',
  pending: 'text-ms-warning',
  in_progress: 'text-ms-info',
  review: 'text-ms-warning',
  approved: 'text-ms-success',
  active: 'text-ms-success',
  rejected: 'text-ms-error',
  revoked: 'text-ms-error',
  overdue: 'text-ms-error',
  archived: 'text-ms-secondary',
};

// StatusIndicator — dot + plain text, 13px body size, no pill shape, no
// uppercase, no emphasis weight. Matches the Badge visual so lists carry a
// single quiet status language across every workspace.
export const StatusIndicator: React.FC<{
  status: OperationalStatus;
  label: string;
  className?: string;
}> = ({ status, label, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap text-ms-ink ${className}`}
  >
    <span
      className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_MARK_COLOR[status]}`}
      aria-hidden="true"
    />
    <span className={STATUS_TEXT_COLOR[status]}>{label}</span>
  </span>
);

interface PageHeaderProps {
  title: string;
  description?: string;
  hint?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, hint, actions }) => {
  const effectiveHint = hint ?? (description && description.length > 72 ? description : undefined);
  const inlineSub = !effectiveHint ? description : undefined;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-ms-surface border border-ms-border rounded-[6px] px-4 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h1 className="font-display text-[20px] leading-snug font-bold tracking-[-0.01em] text-ms-ink truncate">
            {title}
          </h1>
          {effectiveHint && <InfoHint label={title} content={effectiveHint} />}
        </div>
        {inlineSub && (
          <p className="text-[13px] leading-snug text-ms-secondary truncate max-w-3xl mt-0.5">
            {inlineSub}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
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
      className={`bg-ms-surface border border-ms-border rounded-[6px] ${noPadding ? '' : 'p-4 space-y-3'} ${className}`}
    >
      {(title || actions) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            noPadding ? 'px-4 pt-3.5 pb-2 border-b border-ms-border' : ''
          }`}
        >
          <div className="min-w-0">
            {title && (
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-[15px] font-bold text-ms-ink leading-tight truncate">
                  {title}
                </h2>
                {effectiveHint && <InfoHint label={title} content={effectiveHint} />}
              </div>
            )}
            {inlineSub && <p className="text-[12px] text-ms-secondary mt-0.5">{inlineSub}</p>}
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
    <div
      className={`flex flex-wrap items-center gap-1 bg-ms-surface border border-ms-border rounded-[6px] p-1 ${className}`}
    >
      {tabs.map((tab) => {
        const tabId = tab.id ?? tab.key ?? tab.label;
        const active = tabId === current;
        return (
          <button
            key={tabId}
            type="button"
            onClick={() => onChange(tabId)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] text-[13px] transition-colors cursor-pointer ${
              active
                ? 'bg-[var(--msb-action)] text-[var(--msb-on-action)] border border-[var(--msb-action-edge)] font-bold'
                : 'bg-transparent text-ms-secondary border border-transparent font-medium hover:bg-ms-surface-secondary hover:text-ms-ink'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono text-[11px] px-1.5 py-0.25 rounded-full ${
                  active
                    ? 'bg-black/15 text-[var(--msb-on-action)]'
                    : 'bg-ms-surface-secondary text-ms-secondary'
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

// A NoticeBanner is a thin inline notice — one line of text with a single
// 2px left-border accent in the tone's semantic color. No card surface, no
// rounded corners, no emoji, no bold title block. Multi-line callers can
// still pass `description` or `children` which render underneath in the
// same type scale; nothing is ever elevated off the page.
export const NoticeBanner: React.FC<{
  tone: 'info' | 'warning' | 'error' | 'success';
  title?: string;
  description?: string;
  children?: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}> = ({ tone, title, description, children, onDismiss, className = '' }) => {
  const accent = {
    info: 'border-l-ms-info',
    warning: 'border-l-ms-warning',
    error: 'border-l-ms-error',
    success: 'border-l-ms-success',
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 border-l-2 pl-3 py-1.5 text-[13px] text-ms-ink ${accent} ${className}`}
    >
      <div className="flex-1 min-w-0 leading-snug">
        {title && <span className="text-ms-ink">{title}</span>}
        {title && (description || children) && ' — '}
        {description && <span className="text-ms-secondary">{description}</span>}
        {children}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="text-[12px] text-ms-secondary hover:text-ms-ink shrink-0 cursor-pointer"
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
  <div className="py-8 px-6 text-center space-y-2 bg-ms-surface border border-ms-border rounded-[6px]">
    {icon && <div className="flex justify-center text-ms-secondary mb-1">{icon}</div>}
    <div className="font-display text-[15px] font-bold text-ms-ink">{title}</div>
    <p className="text-[13px] text-ms-secondary max-w-md mx-auto">{description}</p>
    {action && <div className="pt-2">{action}</div>}
  </div>
);
