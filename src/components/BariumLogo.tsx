export function BariumLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="#0D1219" />
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="7.25" stroke="#183A30" strokeWidth="1.5" />
      <path d="M16 5L25.5 10.5V21.5L16 27L6.5 21.5V10.5L16 5Z" fill="#10B981" />
      <path d="M16 5L25.5 10.5L16 16L6.5 10.5L16 5Z" fill="#4ADE80" />
      <path d="M16 16V27L25.5 21.5V10.5L16 16Z" fill="#057857" />
      <path d="M16 12.2L19.1 15.4L16 18.6L12.9 15.4Z" fill="#ECFDF5" fillOpacity="0.92" />
    </svg>
  );
}
