import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { EmptyState } from './EmptyState';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  toolbarEnd?: ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  emptyIcon?: ReactNode;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  loading?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search',
  toolbarEnd,
  emptyTitle,
  emptyDescription,
  emptyIcon,
  emptyActionLabel,
  onEmptyAction,
  loading = false,
}: DataTableProps<T>) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white dark:border-[#272A30] dark:bg-[#181A1D] overflow-hidden">
      {(onSearchChange || toolbarEnd) && (
        <div className="flex flex-col gap-3 border-b border-[#E5E7EB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#272A30]">
          {onSearchChange ? (
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280] dark:text-[#9CA3AF]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#6B7280] transition-colors focus:border-[#0D6E52] focus:bg-white focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:placeholder:text-[#8B929E] dark:focus:border-[#2CA580]"
              />
            </div>
          ) : (
            <div />
          )}
          {toolbarEnd && <div className="flex items-center gap-2 overflow-x-auto">{toolbarEnd}</div>}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#131416]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`h-10 px-4 text-xs font-medium text-[#6B7280] whitespace-nowrap dark:text-[#9CA3AF] ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  } ${col.className ?? ''}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          {loading ? (
            <tbody>
              {[0, 1, 2].map((idx) => (
                <tr
                  key={idx}
                  className="border-b border-[#E5E7EB] last:border-b-0 dark:border-[#272A30]"
                >
                  {columns.map((col) => (
                    <td key={col.key} className="h-11 px-4">
                      <div className="h-4 w-24 rounded bg-[#F3F4F6] dark:bg-[#1F2226]" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ) : rows.length > 0 ? (
            <tbody>
              {rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="border-b border-[#E5E7EB] transition-colors last:border-b-0 hover:bg-[#F7F7F8] dark:border-[#272A30] dark:hover:bg-[#1F2226]"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`h-11 px-4 text-[#111827] dark:text-[#F3F4F6] ${
                        col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                      } ${col.className ?? ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ) : null}
        </table>
      </div>

      {!loading && rows.length === 0 && (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
          actionLabel={emptyActionLabel}
          onAction={onEmptyAction}
        />
      )}
    </div>
  );
}
