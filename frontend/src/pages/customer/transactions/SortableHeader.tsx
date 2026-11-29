import React from 'react';

export type SortColumn = 'created_at' | 'site_name' | 'vehicle_plate' | 'driver_name' | 'tank_name' | 'amount_liters' | 'pump_status' | 'type';

// FE-812 AC: "sütun sıralama." Backend'in izin verdiği kolon kümesiyle
// BİREBİR aynı (bkz. backend transactionSchema.ts TRANSACTION_SORT_COLUMNS).
export const SortableHeader: React.FC<{
  column: SortColumn;
  label: string;
  sortBy: SortColumn;
  sortDir: 'asc' | 'desc';
  onSort: (column: SortColumn) => void;
  align?: 'left' | 'right';
}> = ({ column, label, sortBy, sortDir, onSort, align = 'left' }) => {
  const isActive = sortBy === column;
  return (
    <th
      data-testid={`sort-header-${column}`}
      onClick={() => onSort(column)}
      className={`py-3.5 px-4 cursor-pointer select-none hover:text-[#ffdca1] transition-colors ${align === 'right' ? 'text-right' : ''}`}
    >
      <span className={`inline-flex items-center gap-1 ${align === 'right' ? 'flex-row-reverse' : ''}`}>
        {label}
        <span className={`material-symbols-outlined text-sm ${isActive ? 'text-[#ffdca1]' : 'text-[#514532]/60'}`}>
          {isActive && sortDir === 'asc' ? 'arrow_upward' : 'arrow_downward'}
        </span>
      </span>
    </th>
  );
};
