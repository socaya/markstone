import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Check } from 'lucide-react';

export type TableAlign = 'left' | 'right' | 'center';

export interface TableColumn<Row> {
  id: string;
  header: React.ReactNode;
  cell: (row: Row, rowIndex: number) => React.ReactNode;
  align?: TableAlign;
  sortable?: boolean;
  sortKey?: (row: Row) => string | number | null | undefined;
  width?: string;
  minWidth?: string;
  numeric?: boolean;
  headerClassName?: string;
  cellClassName?: string;
  hidden?: boolean;
  /** Hide from the column-visibility menu (e.g., always-visible identifier). */
  alwaysVisible?: boolean;
  /** Label displayed in the column-visibility menu if `header` is a React node. */
  menuLabel?: string;
}

export interface TableProps<Row> {
  rows: Row[];
  columns: TableColumn<Row>[];
  rowKey: (row: Row, rowIndex: number) => string;
  caption?: string;
  dense?: boolean;
  stickyHeader?: boolean;
  onRowClick?: (row: Row, rowIndex: number) => void;
  isRowSelected?: (row: Row) => boolean;
  empty?: React.ReactNode;
  className?: string;
  containerClassName?: string;
  maxHeightClass?: string;

  /** Stable identifier used for persisting column visibility in localStorage. */
  tableId?: string;
  /** Show a "Columns" toolbar button that lets users toggle column visibility. */
  columnVisibilityToggle?: boolean;

  /** Enable multi-row selection via a checkbox column. */
  selectable?: boolean;
  /** Controlled selection set keyed by `rowKey(row)`. Required if `selectable`. */
  selection?: Set<string>;
  onSelectionChange?: (next: Set<string>) => void;
  /** Rendered in the toolbar area when selection size > 0. */
  bulkActions?: (selectedKeys: Set<string>, selectedRows: Row[]) => React.ReactNode;

  /** Optional slot rendered in the toolbar on the left (e.g. a search input). */
  toolbarStart?: React.ReactNode;
  /** Optional slot rendered in the toolbar on the right (e.g. extra buttons). */
  toolbarEnd?: React.ReactNode;

  /**
   * Enable client-side pagination. When set, only the current page is rendered.
   * Use together with `defaultPageSize` and/or `pageSizeOptions`.
   */
  paginate?: boolean;
  /** Initial page size when `paginate` is true. Defaults to 25. */
  defaultPageSize?: number;
  /** Selectable page sizes shown in the pager. Defaults to [10, 25, 50, 100]. */
  pageSizeOptions?: number[];
}

type SortState = { columnId: string; direction: 'asc' | 'desc' } | null;

const ALIGN_CLASS: Record<TableAlign, string> = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
};

const COLUMN_VISIBILITY_STORAGE_PREFIX = 'markstone:table:columns:';

function loadHiddenColumns(tableId: string | undefined): Set<string> {
  if (!tableId || typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(`${COLUMN_VISIBILITY_STORAGE_PREFIX}${tableId}`);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

function persistHiddenColumns(tableId: string, hidden: Set<string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${COLUMN_VISIBILITY_STORAGE_PREFIX}${tableId}`,
      JSON.stringify(Array.from(hidden))
    );
  } catch {
    /* quota or disabled storage — ignore */
  }
}

function columnMenuLabel<Row>(col: TableColumn<Row>): string {
  if (col.menuLabel) return col.menuLabel;
  if (typeof col.header === 'string') return col.header;
  return col.id;
}

const ColumnVisibilityMenu = <Row,>({
  columns,
  hidden,
  onToggle,
  onReset,
}: {
  columns: TableColumn<Row>[];
  hidden: Set<string>;
  onToggle: (columnId: string) => void;
  onReset: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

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

  const configurableColumns = columns.filter((c) => !c.alwaysVisible);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Configure visible columns"
        title="Configure visible columns"
        className="inline-flex items-center gap-1 h-7 px-2 text-[11.5px] font-medium bg-ms-surface border border-ms-border text-ms-ink hover:bg-ms-surface-hover"
      >
        <Columns3 className="w-3.5 h-3.5" />
        Columns
        {hidden.size > 0 && (
          <span className="ml-1 px-1 text-[10px] font-semibold bg-ms-brand text-ms-brand-fg font-semibold">
            {configurableColumns.length - hidden.size}/{configurableColumns.length}
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Column visibility"
          className="absolute right-0 top-full mt-1 z-20 min-w-[200px] bg-ms-surface border border-ms-border shadow-md py-1 text-[12px]"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-ms-muted border-b border-ms-border">
            Visible columns
          </div>
          <ul className="max-h-72 overflow-y-auto">
            {configurableColumns.map((col) => {
              const isHidden = hidden.has(col.id);
              return (
                <li key={col.id}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={!isHidden}
                    onClick={() => onToggle(col.id)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-ms-ink hover:bg-ms-surface-hover"
                  >
                    <span
                      className={`inline-flex items-center justify-center w-3.5 h-3.5 border border-ms-border ${
                        isHidden ? 'bg-ms-surface' : 'bg-ms-brand'
                      }`}
                      aria-hidden
                    >
                      {!isHidden && <Check className="w-2.5 h-2.5 text-white" />}
                    </span>
                    <span className="flex-1 truncate">{columnMenuLabel(col)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {hidden.size > 0 && (
            <div className="border-t border-ms-border px-2.5 py-1.5">
              <button
                type="button"
                onClick={onReset}
                className="text-[11px] text-ms-link hover:underline"
              >
                Reset to default
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export function Table<Row>({
  rows,
  columns,
  rowKey,
  caption,
  dense = false,
  stickyHeader = false,
  onRowClick,
  isRowSelected,
  empty,
  className = '',
  containerClassName = '',
  maxHeightClass,
  tableId,
  columnVisibilityToggle = false,
  selectable = false,
  selection,
  onSelectionChange,
  bulkActions,
  toolbarStart,
  toolbarEnd,
  paginate = false,
  defaultPageSize = 25,
  pageSizeOptions = [10, 25, 50, 100],
}: TableProps<Row>) {
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() =>
    loadHiddenColumns(tableId)
  );
  const [sort, setSort] = useState<SortState>(null);
  const [pageSize, setPageSize] = useState<number>(() =>
    paginate ? defaultPageSize : rows.length || 1
  );
  const [pageIndex, setPageIndex] = useState<number>(0);

  useEffect(() => {
    if (!tableId) return;
    persistHiddenColumns(tableId, hiddenColumns);
  }, [tableId, hiddenColumns]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => !c.hidden && !hiddenColumns.has(c.id)),
    [columns, hiddenColumns]
  );

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const col = visibleColumns.find((c) => c.id === sort.columnId);
    if (!col?.sortKey) return rows;
    const arr = [...rows];
    arr.sort((a, b) => {
      const av = col.sortKey!(a);
      const bv = col.sortKey!(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return av - bv;
      return String(av).localeCompare(String(bv), undefined, { numeric: true });
    });
    if (sort.direction === 'desc') arr.reverse();
    return arr;
  }, [rows, sort, visibleColumns]);

  const toggleSort = (col: TableColumn<Row>) => {
    if (!col.sortable || !col.sortKey) return;
    setSort((current) => {
      if (!current || current.columnId !== col.id) {
        return { columnId: col.id, direction: 'asc' };
      }
      if (current.direction === 'asc') return { columnId: col.id, direction: 'desc' };
      return null;
    });
  };

  const cellPad = dense ? 'px-2.5 py-1.5' : 'px-3 py-2';
  const rowHeight = dense ? 'h-8' : 'h-11';

  // Selection helpers
  const allRowKeys = useMemo(() => rows.map((r, i) => rowKey(r, i)), [rows, rowKey]);
  const selectedCount = selection ? selection.size : 0;
  const rowsSelectedOnPage = useMemo(() => {
    if (!selection) return 0;
    return allRowKeys.reduce((n, k) => (selection.has(k) ? n + 1 : n), 0);
  }, [selection, allRowKeys]);
  const allSelected = selectable && allRowKeys.length > 0 && rowsSelectedOnPage === allRowKeys.length;
  const someSelected = selectable && rowsSelectedOnPage > 0 && !allSelected;

  const toggleSelectAll = () => {
    if (!onSelectionChange) return;
    const next = new Set(selection ?? []);
    if (allSelected) {
      allRowKeys.forEach((k) => next.delete(k));
    } else {
      allRowKeys.forEach((k) => next.add(k));
    }
    onSelectionChange(next);
  };

  const toggleRowSelection = (key: string) => {
    if (!onSelectionChange) return;
    const next = new Set(selection ?? []);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange(next);
  };

  const selectedRows = useMemo(() => {
    if (!selection) return [] as Row[];
    return rows.filter((r, i) => selection.has(rowKey(r, i)));
  }, [rows, rowKey, selection]);

  const showToolbar =
    Boolean(toolbarStart) ||
    Boolean(toolbarEnd) ||
    columnVisibilityToggle ||
    (selectable && selectedCount > 0 && bulkActions);

  const toggleColumn = (columnId: string) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(columnId)) next.delete(columnId);
      else next.add(columnId);
      return next;
    });
  };

  const resetColumns = () => setHiddenColumns(new Set());

  // Pagination (client-side slice)
  const totalRows = sortedRows.length;
  const effectivePageSize = paginate ? Math.max(1, pageSize) : totalRows;
  const totalPages = paginate ? Math.max(1, Math.ceil(totalRows / effectivePageSize)) : 1;

  useEffect(() => {
    if (pageIndex > totalPages - 1) setPageIndex(Math.max(0, totalPages - 1));
  }, [pageIndex, totalPages]);

  const pagedRows = useMemo(() => {
    if (!paginate) return sortedRows;
    const start = pageIndex * effectivePageSize;
    return sortedRows.slice(start, start + effectivePageSize);
  }, [paginate, sortedRows, pageIndex, effectivePageSize]);

  const pageStart = paginate && totalRows > 0 ? pageIndex * effectivePageSize + 1 : 0;
  const pageEnd = paginate ? Math.min(totalRows, (pageIndex + 1) * effectivePageSize) : totalRows;

  const displayRows = pagedRows;

  return (
    <div className="space-y-1.5">
      {showToolbar && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 bg-ms-surface border border-ms-border"
          role="toolbar"
          aria-label="Table actions"
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            {toolbarStart}
            {selectable && selectedCount > 0 && (
              <span
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ms-ink"
                aria-live="polite"
              >
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-ms-brand text-ms-brand-fg font-semibold text-[10.5px] font-semibold">
                  {selectedCount}
                </span>
                selected
                {onSelectionChange && (
                  <button
                    type="button"
                    onClick={() => onSelectionChange(new Set())}
                    className="ml-1 text-[11px] text-ms-secondary hover:text-ms-ink underline"
                  >
                    Clear
                  </button>
                )}
              </span>
            )}
            {selectable && selectedCount > 0 && bulkActions && (
              <div className="flex items-center gap-1.5">
                {bulkActions(selection ?? new Set(), selectedRows)}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {toolbarEnd}
            {columnVisibilityToggle && (
              <ColumnVisibilityMenu<Row>
                columns={columns.filter((c) => !c.hidden)}
                hidden={hiddenColumns}
                onToggle={toggleColumn}
                onReset={resetColumns}
              />
            )}
          </div>
        </div>
      )}

      <div
        className={`overflow-x-auto ${maxHeightClass ? `overflow-y-auto ${maxHeightClass}` : ''} ${containerClassName}`}
      >
        <table
          className={`w-full border-collapse text-[13px] text-ms-ink ${className}`}
          role="grid"
          aria-rowcount={totalRows}
        >
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className={stickyHeader ? 'sticky top-0 z-10 bg-ms-surface-secondary' : 'bg-ms-surface-secondary'}>
            <tr>
              {selectable && (
                <th
                  scope="col"
                  className={`${cellPad} w-8 border-b border-ms-border`}
                  aria-label="Select rows"
                >
                  <input
                    type="checkbox"
                    aria-label={allSelected ? 'Deselect all rows' : 'Select all rows'}
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    onChange={toggleSelectAll}
                    className="cursor-pointer"
                  />
                </th>
              )}
              {visibleColumns.map((col) => {
                const active = sort?.columnId === col.id;
                const dir = active ? sort!.direction : null;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    style={{ width: col.width, minWidth: col.minWidth }}
                    className={`${cellPad} ${ALIGN_CLASS[col.align ?? (col.numeric ? 'right' : 'left')]} text-[11.5px] font-semibold uppercase tracking-wide text-ms-secondary border-b border-ms-border ${col.headerClassName ?? ''}`}
                    aria-sort={
                      active ? (dir === 'asc' ? 'ascending' : 'descending') : col.sortable ? 'none' : undefined
                    }
                  >
                    {col.sortable && col.sortKey ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className="inline-flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-wide text-ms-secondary hover:text-ms-ink focus:outline-none focus:text-ms-ink"
                        aria-label={`Sort by ${columnMenuLabel(col)}`}
                      >
                        <span>{col.header}</span>
                        {dir === 'asc' ? (
                          <ArrowUp className="w-3 h-3" />
                        ) : dir === 'desc' ? (
                          <ArrowDown className="w-3 h-3" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {displayRows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumns.length + (selectable ? 1 : 0)}
                  className="px-3 py-6 text-center text-[12.5px] text-ms-muted"
                >
                  {empty ?? 'No rows to display.'}
                </td>
              </tr>
            ) : (
              displayRows.map((row, rowIndex) => {
                const key = rowKey(row, rowIndex);
                const selectedByProp = isRowSelected?.(row) ?? false;
                const selectedByCheckbox = selection?.has(key) ?? false;
                const selected = selectedByProp || selectedByCheckbox;
                const clickable = Boolean(onRowClick);
                return (
                  <tr
                    key={key}
                    aria-rowindex={rowIndex + 1}
                    aria-selected={selected || undefined}
                    onClick={clickable ? () => onRowClick!(row, rowIndex) : undefined}
                    onKeyDown={
                      clickable
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onRowClick!(row, rowIndex);
                            }
                          }
                        : undefined
                    }
                    tabIndex={clickable ? 0 : -1}
                    className={`${rowHeight} border-b border-ms-border transition-colors ${
                      selected ? 'bg-ms-brand-subtle' : 'hover:bg-ms-surface-hover'
                    } ${clickable ? 'cursor-pointer focus:outline-none focus:bg-ms-surface-hover' : ''}`}
                  >
                    {selectable && (
                      <td
                        className={`${cellPad} align-middle w-8`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select row ${rowIndex + 1}`}
                          checked={selectedByCheckbox}
                          onChange={() => toggleRowSelection(key)}
                          className="cursor-pointer"
                        />
                      </td>
                    )}
                    {visibleColumns.map((col) => (
                      <td
                        key={col.id}
                        className={`${cellPad} align-middle ${ALIGN_CLASS[col.align ?? (col.numeric ? 'right' : 'left')]} ${col.numeric ? 'font-mono tabular-nums' : ''} ${col.cellClassName ?? ''}`}
                      >
                        {col.cell(row, rowIndex)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {paginate && totalRows > 0 && (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 bg-ms-surface border border-ms-border text-[11.5px] text-ms-secondary"
          aria-label="Table pagination"
        >
          <div className="flex items-center gap-2">
            <span className="tabular-nums">
              {pageStart}–{pageEnd} of {totalRows}
            </span>
            <label className="inline-flex items-center gap-1">
              <span className="text-ms-muted">Rows</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPageIndex(0);
                }}
                aria-label="Rows per page"
                className="h-6 px-1.5 text-[11.5px] text-ms-ink"
              >
                {pageSizeOptions.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              disabled={pageIndex === 0}
              aria-label="Previous page"
              className="inline-flex items-center justify-center w-6 h-6 bg-ms-surface border border-ms-border text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 tabular-nums font-medium text-ms-ink" aria-current="page">
              {pageIndex + 1} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
              disabled={pageIndex >= totalPages - 1}
              aria-label="Next page"
              className="inline-flex items-center justify-center w-6 h-6 bg-ms-surface border border-ms-border text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
