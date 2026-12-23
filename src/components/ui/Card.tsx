import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({ children, className = '', padding = 'md' }: CardProps) {
  return (
    <div
      className={`rounded-xl border border-[#E5E7EB] bg-white dark:border-[#272A30] dark:bg-[#181A1D] ${PADDING_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
}
