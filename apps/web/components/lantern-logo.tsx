export function LanternLogo({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-gradient-to-b from-amber-500/20 to-amber-600/5 shadow-[0_0_24px_-4px_rgba(245,158,11,0.45)] ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden
        className="size-[72%]"
      >
        <path
          d="M24 12h16M21 18h22a3 3 0 0 1 3 3v24a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5V21a3 3 0 0 1 3-3Z"
          stroke="#e2e8f0"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M22 54h20"
          stroke="#cbd5e1"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <path
          className="animate-lantern-flame"
          d="M32 23c4.8 5.8 7 9.8 7 13.5a7 7 0 0 1-14 0c0-3.7 2.2-7.7 7-13.5Z"
          fill="#fbbf24"
        />
        <circle cx="32" cy="37" r="2.6" fill="#fffbeb" />
      </svg>
    </span>
  );
}
