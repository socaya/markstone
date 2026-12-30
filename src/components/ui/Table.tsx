import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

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
}

type SortState = { columnId: string; direction: 'asc' | 'desc' } | null;

const ALIGN_CLASS: Record<TableAlign, string> = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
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
}: TableProps<Row>) {
  const visibleColumns = useMemo(() => columns.filter((c) => !c.hidden), [columns]);
  const [sort, setSort] = useState<SortState>(null);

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

  return (
    <div
      className={`overflow-x-auto ${maxHeightClass ? `overflow-y-auto ${maxHeightClass}` : ''} ${containerClassName}`}
    >
      <table
        className={`w-full border-collapse text-[13px] text-ms-ink ${className}`}
        role="grid"
        aria-rowcount={sortedRows.length}
      >
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className={stickyHeader ? 'sticky top-0 z-10 bg-ms-surface-secondary' : 'bg-ms-surface-secondary'}>
          <tr>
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
                      aria-label={`Sort by ${typeof col.header === 'string' ? col.header : col.id}`}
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
          {sortedRows.length === 0 ? (
            <tr>
              <td
                colSpan={visibleColumns.length}
                className="px-3 py-6 text-center text-[12.5px] text-ms-muted"
              >
                {empty ?? 'No rows to display.'}
              </td>
            </tr>
          ) : (
            sortedRows.map((row, rowIndex) => {
              const selected = isRowSelected?.(row) ?? false;
              const clickable = Boolean(onRowClick);
              return (
                <tr
                  key={rowKey(row, rowIndex)}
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
  );
}
