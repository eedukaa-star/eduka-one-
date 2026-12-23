interface LogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Original geometric E-Duka brand mark representing a storefront awning and letter E.
 */
export function Logo({ compact = false, className = '' }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="28"
          height="28"
          rx="8"
          className="fill-[#0D6E52] dark:fill-[#2CA580]"
        />
        <path
          d="M7.5 9.5H20.5M7.5 14H17M7.5 18.5H20.5"
          stroke="white"
          strokeWidth="2.2"
          strokeLinecap="round"
          className="dark:stroke-[#0E0F11]"
        />
        <path
          d="M17.5 14L20.5 11.75V16.25L17.5 14Z"
          fill="white"
          className="dark:fill-[#0E0F11]"
        />
      </svg>
      {!compact && (
        <span className="font-display text-[17px] font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6] whitespace-nowrap shrink-0">
          E-Duka
        </span>
      )}
    </span>
  );
}
