import type { CSSProperties } from "react";

/** Shimmering placeholder cards shown while the first data loads; the label stays for screen readers. */
export function SkeletonCards({ count = 3, label, className = "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" }: { count?: number; label: string; className?: string }) {
  return (
    <div className={className}>
      <p role="status" className="sr-only">
        {label}
      </p>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden className="lantern-card lantern-rise flex flex-col gap-3 rounded-2xl p-5" style={{ "--i": i } as CSSProperties}>
          <div className="lantern-shimmer h-5 w-2/3 rounded-md" />
          <div className="lantern-shimmer h-3.5 w-1/3 rounded-md" />
          <div className="lantern-shimmer mt-2 h-9 w-1/2 rounded-lg" />
          <div className="lantern-shimmer h-11 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}
