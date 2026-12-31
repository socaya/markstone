import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Check, ChevronDown, Pencil, Trash2, X } from 'lucide-react';

/**
 * Generic saved-view (named filter preset) primitive.
 *
 * Workspaces own the shape of their filter state (`State`) and the two
 * callbacks that serialise and restore it. This component handles the UI,
 * localStorage persistence and dirty-state detection.
 *
 * Usage:
 *
 *   <SavedViews
 *     viewsId="landregister.parcels"
 *     currentState={{ search, methodFilter, showArchived }}
 *     onApply={(s) => { setSearch(s.search); setMethodFilter(s.methodFilter); setShowArchived(s.showArchived); }}
 *     isEmpty={(s) => !s.search && s.methodFilter === 'all' && !s.showArchived}
 *   />
 */

export interface SavedView<State> {
  id: string;
  name: string;
  state: State;
  createdAt: string;
}

export interface SavedViewsProps<State> {
  /** Stable identifier keying localStorage persistence (e.g., "landregister.parcels"). */
  viewsId: string;
  /** Current filter state in the workspace. */
  currentState: State;
  /** Apply a saved view's state back into the workspace filters. */
  onApply: (state: State) => void;
  /** Return true if the state matches the workspace default (no filters active). */
  isEmpty: (state: State) => boolean;
  /** Optional label shown in the dropdown trigger when no view is active. */
  placeholder?: string;
  className?: string;
}

const SAVED_VIEWS_PREFIX = 'markstone:table:views:';

function loadViews<State>(viewsId: string): SavedView<State>[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${SAVED_VIEWS_PREFIX}${viewsId}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (v): v is SavedView<State> =>
        v &&
        typeof v === 'object' &&
        typeof v.id === 'string' &&
        typeof v.name === 'string' &&
        'state' in v
    );
  } catch {
    return [];
  }
}

function persistViews<State>(viewsId: string, views: SavedView<State>[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${SAVED_VIEWS_PREFIX}${viewsId}`, JSON.stringify(views));
  } catch {
    /* quota / disabled storage — ignore */
  }
}

function statesEqual<State>(a: State, b: State): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function newId() {
  return `view_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function SavedViews<State>({
  viewsId,
  currentState,
  onApply,
  isEmpty,
  placeholder = 'All records',
  className = '',
}: SavedViewsProps<State>) {
  const [views, setViews] = useState<SavedView<State>[]>(() => loadViews<State>(viewsId));
  const [open, setOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    persistViews(viewsId, views);
  }, [viewsId, views]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const activeView = useMemo(
    () => views.find((v) => statesEqual(v.state, currentState)) ?? null,
    [views, currentState]
  );

  const stateIsEmpty = isEmpty(currentState);
  const canSave = !stateIsEmpty && !activeView;

  const handleSave = (evt?: React.FormEvent) => {
    evt?.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    const next: SavedView<State> = {
      id: newId(),
      name,
      state: currentState,
      createdAt: new Date().toISOString(),
    };
    setViews((prev) => [...prev, next]);
    setNameDraft('');
  };

  const handleDelete = (id: string) => {
    setViews((prev) => prev.filter((v) => v.id !== id));
    if (renamingId === id) {
      setRenamingId(null);
      setRenameDraft('');
    }
  };

  const handleStartRename = (v: SavedView<State>) => {
    setRenamingId(v.id);
    setRenameDraft(v.name);
  };

  const handleCommitRename = (evt?: React.FormEvent) => {
    evt?.preventDefault();
    if (!renamingId) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    setViews((prev) => prev.map((v) => (v.id === renamingId ? { ...v, name: trimmed } : v)));
    setRenamingId(null);
    setRenameDraft('');
  };

  const triggerLabel = activeView ? activeView.name : stateIsEmpty ? placeholder : 'Custom filter';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setTimeout(() => nameInputRef.current?.focus(), 30);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Saved filter views"
        className="inline-flex items-center gap-1.5 h-7 px-2 text-[11.5px] font-medium bg-ms-surface border border-ms-border text-ms-ink hover:bg-ms-surface-hover whitespace-nowrap"
      >
        <BookmarkPlus className="w-3.5 h-3.5 text-ms-link" />
        <span className="max-w-[160px] truncate">{triggerLabel}</span>
        <ChevronDown className="w-3 h-3 text-ms-muted" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Saved views"
          className="absolute right-0 top-full mt-1 z-20 w-[260px] bg-ms-surface border border-ms-border shadow-md py-1 text-[12px]"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted border-b border-ms-border">
            Saved views
          </div>
          {views.length === 0 ? (
            <div className="px-2.5 py-2 text-ms-muted text-[11.5px]">
              No saved views yet.
            </div>
          ) : (
            <ul className="max-h-64 overflow-y-auto">
              {views.map((v) => {
                const isActive = activeView?.id === v.id;
                const isRenaming = renamingId === v.id;
                return (
                  <li key={v.id} className="group">
                    {isRenaming ? (
                      <form
                        onSubmit={handleCommitRename}
                        className="flex items-center gap-1 px-2 py-1.5"
                      >
                        <input
                          autoFocus
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setRenamingId(null);
                            }
                          }}
                          maxLength={60}
                          aria-label="Rename view"
                          className="flex-1 h-6 px-1.5 text-[11.5px] text-ms-ink border border-ms-border"
                        />
                        <button
                          type="submit"
                          aria-label="Save new name"
                          className="p-1 text-ms-link hover:bg-ms-surface-hover"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          aria-label="Cancel rename"
                          className="p-1 text-ms-muted hover:text-ms-ink hover:bg-ms-surface-hover"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div
                        className={`flex items-center gap-1 px-1 py-0.5 ${
                          isActive ? 'bg-ms-brand-subtle' : ''
                        }`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onApply(v.state);
                            setOpen(false);
                          }}
                          className="flex-1 flex items-center gap-1.5 px-1.5 py-1 text-left text-ms-ink hover:bg-ms-surface-hover"
                        >
                          <Check
                            className={`w-3 h-3 ${isActive ? 'text-ms-link' : 'opacity-0'}`}
                            aria-hidden
                          />
                          <span className="flex-1 truncate">{v.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartRename(v)}
                          aria-label={`Rename "${v.name}"`}
                          title="Rename"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-ms-muted hover:text-ms-ink hover:bg-ms-surface-hover"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(v.id)}
                          aria-label={`Delete "${v.name}"`}
                          title="Delete"
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-ms-muted hover:text-ms-error hover:bg-ms-surface-hover"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <form
            onSubmit={handleSave}
            className="border-t border-ms-border p-2 space-y-1.5"
            aria-label="Save current filters as new view"
          >
            <label className="block text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted">
              Save current filters as…
            </label>
            <div className="flex items-center gap-1">
              <input
                ref={nameInputRef}
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder={canSave ? 'View name' : 'No filters to save'}
                maxLength={60}
                disabled={!canSave}
                aria-label="New saved-view name"
                className="flex-1 h-7 px-1.5 text-[11.5px] text-ms-ink border border-ms-border disabled:opacity-50 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={!canSave || nameDraft.trim().length === 0}
                className="inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium bg-ms-brand text-ms-brand-fg font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <BookmarkPlus className="w-3 h-3" />
                Save
              </button>
            </div>
            {activeView && (
              <div className="text-[10.5px] text-ms-muted">
                Current filters match the saved view <strong>{activeView.name}</strong>.
              </div>
            )}
            {!activeView && stateIsEmpty && (
              <div className="text-[10.5px] text-ms-muted">
                Apply a search or filter first, then save as a view.
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
