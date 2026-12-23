import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[24px] font-semibold tracking-tight text-[#111827] sm:text-[28px] dark:text-[#F3F4F6]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
