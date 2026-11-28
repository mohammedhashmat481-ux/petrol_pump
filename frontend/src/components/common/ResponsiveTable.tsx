import React from 'react';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  hideOnTablet?: boolean;
  render: (row: T) => React.ReactNode;
}

interface ResponsiveTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (row: T) => string;
  renderMobileCard: (row: T) => React.ReactNode;
  emptyState?: React.ReactNode;
  className?: string;
}

/**
 * Renders a full structured table on md+ viewports and clean touch-friendly cards on mobile (<768px).
 */
export function ResponsiveTable<T>({
  data,
  columns,
  keyExtractor,
  renderMobileCard,
  emptyState,
  className = ''
}: ResponsiveTableProps<T>) {
  if (data.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <div className={className}>
      {/* Mobile Card List (< 768px) */}
      <div className="md:hidden space-y-3">
        {data.map((row) => (
          <div
            key={keyExtractor(row)}
            className="bg-white rounded-xl border border-[#E3E8EF] p-3.5 shadow-xs"
          >
            {renderMobileCard(row)}
          </div>
        ))}
      </div>

      {/* Tablet & Desktop Table (>= 768px) */}
      <div className="hidden md:block bg-white rounded-xl border border-[#E3E8EF] overflow-hidden shadow-xs">
        <div className="overflow-x-auto scroll-touch">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5F7FA] border-b border-[#E3E8EF] text-[11px] font-semibold text-[#718096] uppercase tracking-wider">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-3 whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    } ${col.hideOnTablet ? 'hidden lg:table-cell' : ''}`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E8EF] text-sm text-[#243447]">
              {data.map((row) => (
                <tr key={keyExtractor(row)} className="hover:bg-slate-50/70 transition-colors">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                      } ${col.hideOnTablet ? 'hidden lg:table-cell' : ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
