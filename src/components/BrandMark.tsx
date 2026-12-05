interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 24, className = '' }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="2"
        y="2"
        width="24"
        height="24"
        rx="6"
        className="fill-[#101828] dark:fill-[#F2F4F7]"
      />
      <path
        d="M14 6.5L21 18.75H7L14 6.5Z"
        className="fill-[#F8F9FA] dark:fill-[#0B0E14]"
      />
      <path
        d="M14 11.4L17.4 18.75H10.6L14 11.4Z"
        className="fill-[#1D4ED8] dark:fill-[#3B82F6]"
      />
    </svg>
  );
}
