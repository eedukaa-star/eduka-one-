import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#0D6E52] text-white hover:bg-[#0A5A43] dark:bg-[#2CA580] dark:text-[#0E0F11] dark:hover:bg-[#38B891] border border-transparent',
  secondary:
    'bg-white text-[#111827] border border-[#E5E7EB] hover:bg-[#F3F4F6] dark:bg-[#181A1D] dark:text-[#F3F4F6] dark:border-[#272A30] dark:hover:bg-[#1F2226]',
  ghost:
    'bg-transparent text-[#4B5563] border border-transparent hover:bg-[#F3F4F6] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]',
  danger:
    'bg-[#DC2626] text-white hover:bg-[#B91C1C] border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-[13px] min-h-[36px]',
  md: 'px-4 py-2 text-sm min-h-[40px]',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
