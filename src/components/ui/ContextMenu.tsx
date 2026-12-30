import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

const CONTEXT_MENU_OPEN_EVENT = 'markstone:context-menu-open';

interface MenuPosition {
  x: number;
  y: number;
}

const ContextMenuPortal: React.FC<{
  menuId: string;
  title?: string;
  pos: MenuPosition;
  items: ContextMenuItem[];
  onClose: () => void;
}> = ({ menuId, title, pos, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [adjusted, setAdjusted] = useState<MenuPosition>(pos);

  useEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 10;
    const maxX = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxY = Math.max(pad, window.innerHeight - rect.height - pad);
    setAdjusted({
      x: Math.min(Math.max(pad, pos.x), maxX),
      y: Math.min(Math.max(pad, pos.y), maxY),
    });
  }, [pos]);

  useEffect(() => {
    const handlePointer = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    const handleOther = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail !== menuId) onClose();
    };
    const handleScroll = () => onClose();

    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    window.addEventListener(CONTEXT_MENU_OPEN_EVENT, handleOther);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener(CONTEXT_MENU_OPEN_EVENT, handleOther);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [menuId, onClose]);

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={title || 'Markstone actions'}
      style={{ position: 'fixed', left: adjusted.x, top: adjusted.y, zIndex: 9999 }}
      className="min-w-[210px] max-w-[280px] bg-ms-surface border border-ms-border shadow-lg py-1 text-[12px] text-ms-ink select-none"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {title && (
        <div className="px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted border-b border-ms-border truncate">
          {title}
        </div>
      )}
      {items.map((item) => (
        <React.Fragment key={item.id}>
          {item.dividerBefore && <div className="my-1 border-t border-ms-border" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={(e) => {
              e.stopPropagation();
              if (item.disabled) return;
              onClose();
              item.onSelect();
            }}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              item.danger
                ? 'text-ms-error hover:bg-ms-error-subtle'
                : 'text-ms-ink hover:bg-ms-surface-secondary'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>
            {item.hint && (
              <span className="text-[10px] text-ms-muted shrink-0 font-mono">{item.hint}</span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>,
    document.body
  );
};

/**
 * Compact ⋮ trigger button that opens a Markstone context menu on click.
 */
export const ContextMenuButton: React.FC<{
  title?: string;
  items: ContextMenuItem[];
  ariaLabel?: string;
  size?: 'xs' | 'sm';
  className?: string;
}> = ({ title, items, ariaLabel = 'More actions', size = 'sm', className = '' }) => {
  const menuId = useId();
  const [pos, setPos] = useState<MenuPosition | null>(null);

  const openFromButton = (ev: React.MouseEvent<HTMLButtonElement>) => {
    ev.stopPropagation();
    const rect = ev.currentTarget.getBoundingClientRect();
    window.dispatchEvent(new CustomEvent(CONTEXT_MENU_OPEN_EVENT, { detail: menuId }));
    setPos((curr) => (curr ? null : { x: rect.right - 210, y: rect.bottom + 4 }));
  };

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        onClick={openFromButton}
        title={title ? `${title} actions` : 'Actions'}
        className={`inline-flex items-center justify-center text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover cursor-pointer shrink-0 ${
          size === 'xs' ? 'w-6 h-6' : 'w-7 h-7'
        } ${className}`}
      >
        <MoreVertical className={size === 'xs' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </button>
      {pos && (
        <ContextMenuPortal
          menuId={menuId}
          title={title}
          pos={pos}
          items={items}
          onClose={() => setPos(null)}
        />
      )}
    </>
  );
};

/**
 * Hook enabling right-click (`onContextMenu`) on any table row, card, or list item
 * to summon a Markstone context menu directly at the pointer coordinates.
 */
export function useMarkstoneContextMenu() {
  const menuId = useId();
  const [state, setState] = useState<{
    pos: MenuPosition;
    items: ContextMenuItem[];
    title?: string;
  } | null>(null);

  const openAtEvent = (ev: React.MouseEvent, items: ContextMenuItem[], title?: string) => {
    ev.preventDefault();
    ev.stopPropagation();
    window.dispatchEvent(new CustomEvent(CONTEXT_MENU_OPEN_EVENT, { detail: menuId }));
    setState({ pos: { x: ev.clientX, y: ev.clientY }, items, title });
  };

  const menuElement = state ? (
    <ContextMenuPortal
      menuId={menuId}
      title={state.title}
      pos={state.pos}
      items={state.items}
      onClose={() => setState(null)}
    />
  ) : null;

  return { openAtEvent, menuElement };
}
