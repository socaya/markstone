import React, { useCallback, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  variant?: 'modal' | 'drawer-right';
  hideCloseButton?: boolean;
  initialFocus?: 'first' | 'container';
  overlayClassName?: string;
}

const SIZE_CLASS: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-3xl',
  '2xl': 'max-w-5xl',
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible Dialog / Drawer primitive.
 *
 * - Portal-rendered with `role="dialog"` + `aria-modal="true"`.
 * - Focus trap (Tab / Shift+Tab cycle inside the panel).
 * - Escape key + outside-click close.
 * - Restores focus to the triggering element on close.
 * - Supports modal (center) and right-side drawer variants.
 */
export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  variant = 'modal',
  hideCloseButton = false,
  initialFocus = 'first',
  overlayClassName,
}) => {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  const focusFirst = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (initialFocus === 'container') {
      panel.focus();
      return;
    }
    const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    const first = focusables[0];
    (first ?? panel).focus();
  }, [initialFocus]);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(focusFirst);

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => !el.hasAttribute('data-dialog-focus-skip'));
      if (focusables.length === 0) {
        ev.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (ev.shiftKey) {
        if (active === first || !panel.contains(active)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        ev.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
      if (previouslyFocused.current && document.body.contains(previouslyFocused.current)) {
        previouslyFocused.current.focus();
      }
    };
  }, [open, onClose, focusFirst]);

  if (!open) return null;

  const overlayBase =
    variant === 'drawer-right'
      ? 'fixed inset-0 z-50 flex justify-end'
      : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5';

  const panelClass =
    variant === 'drawer-right'
      ? `w-full ${SIZE_CLASS[size]} h-full bg-[var(--msb-surface)] flex flex-col shadow-xl focus:outline-none`
      : `w-full ${SIZE_CLASS[size]} max-h-[92dvh] flex flex-col bg-[var(--msb-surface)] shadow-xl overflow-hidden focus:outline-none`;

  return createPortal(
    <div
      className={`${overlayBase} bg-[#191F24]/55 no-print ${overlayClassName ?? ''}`}
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={panelClass}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[3px] w-full bg-[#FF6500] shrink-0" aria-hidden="true" />
        <header className="flex items-start justify-between gap-3 px-5 py-3.5 bg-[var(--msb-subtle)] shrink-0">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[15px] font-bold text-[var(--msb-text)] truncate">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-0.5 text-[12px] text-[var(--msb-secondary)]">
                {description}
              </p>
            )}
          </div>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="shrink-0 p-1.5 text-[var(--msb-secondary)] hover:text-[var(--msb-text)] hover:bg-[var(--msb-selected)] cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#FF6500]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </header>

        <div className="flex-1 overflow-y-auto">{children}</div>

        {footer && (
          <footer className="px-5 py-3 bg-[var(--msb-subtle)] flex items-center justify-end gap-2 shrink-0">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
};
