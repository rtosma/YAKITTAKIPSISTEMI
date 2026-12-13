import React from 'react';

interface ListSkeletonProps {
  rows?: number;
  columns?: number;
  variant?: 'table' | 'cards';
  testId?: string;
}

export const ListSkeleton: React.FC<ListSkeletonProps> = ({ rows = 5, columns = 4, variant = 'table', testId }) => {
  if (variant === 'cards') {
    return (
      <div data-testid={testId ?? 'list-skeleton'} className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-5 space-y-3 animate-pulse">
            <div className="h-4 bg-surface-container-high rounded w-2/3" />
            <div className="h-3 bg-surface-container-high rounded w-full" />
            <div className="h-3 bg-surface-container-high rounded w-1/2" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div data-testid={testId ?? 'list-skeleton'} className="space-y-2">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 bg-surface-container-low border border-outline-variant/10 rounded-lg p-3.5 animate-pulse">
          {Array.from({ length: columns }).map((_, c) => (
            <div key={c} className="h-3 bg-surface-container-high rounded flex-1" style={{ maxWidth: c === 0 ? '18%' : undefined }} />
          ))}
        </div>
      ))}
    </div>
  );
};
