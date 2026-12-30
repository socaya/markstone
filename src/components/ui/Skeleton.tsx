import React from 'react';

/**
 * Loading skeleton primitives. Use these instead of blank renders or spinners
 * during initial data fetch to preserve layout stability.
 *
 * All variants respect `prefers-reduced-motion`.
 */

interface SkeletonBaseProps {
  className?: string;
  style?: React.CSSProperties;
}

export const Skeleton: React.FC<SkeletonBaseProps> = ({ className = '', style }) => (
  <span
    aria-hidden
    style={style}
    className={`block bg-ms-surface-hover motion-safe:animate-pulse ${className}`}
  />
);

export interface SkeletonTextProps {
  lines?: number;
  className?: string;
  lineHeight?: string;
  lastLineWidth?: string;
}

export const SkeletonText: React.FC<SkeletonTextProps> = ({
  lines = 3,
  className = '',
  lineHeight = 'h-3',
  lastLineWidth = 'w-2/3',
}) => (
  <div className={`space-y-2 ${className}`} role="status" aria-live="polite" aria-label="Loading content">
    {Array.from({ length: lines }).map((_, i) => (
      <Skeleton
        key={i}
        className={`${lineHeight} ${i === lines - 1 ? lastLineWidth : 'w-full'}`}
      />
    ))}
  </div>
);

export interface SkeletonRowsProps {
  rows?: number;
  columns?: number;
  dense?: boolean;
  className?: string;
}

/**
 * Table-row skeleton that matches the <Table/> primitive's density.
 * Render inside the same wrapper you'd use for a Table to preserve layout.
 */
export const SkeletonRows: React.FC<SkeletonRowsProps> = ({
  rows = 5,
  columns = 4,
  dense = false,
  className = '',
}) => {
  const rowHeight = dense ? 'h-8' : 'h-11';
  const cellPad = dense ? 'px-2.5 py-1.5' : 'px-3 py-2';
  return (
    <div
      className={`divide-y divide-ms-border border border-ms-border ${className}`}
      role="status"
      aria-live="polite"
      aria-label="Loading records"
    >
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className={`grid ${rowHeight}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }).map((__, c) => (
            <div key={c} className={`${cellPad} flex items-center`}>
              <Skeleton className="h-3 w-3/4" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

export interface SkeletonPanelProps {
  rows?: number;
  showHeading?: boolean;
  className?: string;
}

export const SkeletonPanel: React.FC<SkeletonPanelProps> = ({
  rows = 4,
  showHeading = true,
  className = '',
}) => (
  <div
    className={`bg-ms-surface border border-ms-border p-4 space-y-3 ${className}`}
    role="status"
    aria-live="polite"
    aria-label="Loading panel"
  >
    {showHeading && (
      <div className="space-y-2">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
    )}
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={`h-3 ${i === rows - 1 ? 'w-3/5' : 'w-full'}`} />
      ))}
    </div>
  </div>
);
