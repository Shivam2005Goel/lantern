"use client";

import type { ComponentProps, ReactNode } from "react";
import { useT } from "@/lib/i18n";

const box =
  "h-12 w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-base text-foreground outline-none transition-all placeholder:text-muted-foreground/60 focus:border-amber-400/60 focus:bg-white/[0.06] focus:ring-3 focus:ring-amber-400/20";

export function Field({ label, ...props }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-zinc-300">
      <span>{label}</span>
      <input {...props} className={box} />
    </label>
  );
}

export function Select({ label, children, ...props }: { label: string; children: ReactNode } & ComponentProps<"select">) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-zinc-300">
      <span>{label}</span>
      <select {...props} className={`${box} [&>option]:bg-slate-900 [&>option]:text-white`}>
        {children}
      </select>
    </label>
  );
}

type Strings = ReturnType<typeof useT>;
/** What went wrong, in words: names the field the server rejected (spec 08). */
export async function saveError(t: Strings, res: Response): Promise<string> {
  const { error, field } = (await res.json().catch(() => ({}))) as { error?: string; field?: string };
  if (error === "username_taken") return t.usernameTaken;
  if (error === "capacity_below_free_beds") return t.capacityLow;
  const names: Record<string, string> = { name: t.name, area: t.area, address: t.address, position: `${t.lat}, ${t.lng}`, serves: t.serves, capacity: t.capacity, caretakerPhone: t.caretakerPhone, phone: t.phone, username: t.username, shelterId: t.shelter, role: t.role };
  return field && names[field] ? t.invalidField(names[field]) : t.saveFailed;
}
