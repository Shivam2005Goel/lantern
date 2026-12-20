"use client";

import { useState, type FormEvent } from "react";
import { Field, saveError } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { ShelterView } from "@/lib/nearby";

const GROUPS = ["men", "women", "family"] as const;

/** Spec 08: add a shelter, or edit its details. Never the bed count. */
export function ShelterForm({ shelter, onDone }: { shelter?: ShelterView; onDone: (saved: boolean) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k)).trim();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(shelter ? `/shelters/${shelter.shelterId}` : "/shelters", {
        method: shelter ? "PUT" : "POST",
        body: JSON.stringify({ name: s("name"), area: s("area"), address: s("address"), lat: Number(s("lat")), lng: Number(s("lng")), serves: f.getAll("serves"), capacity: Number(s("capacity")), caretakerPhone: s("caretakerPhone").replace(/\s/g, "") }),
      });
      if (res.ok) return onDone(true);
      setError(await saveError(t, res));
    } catch {
      setError(t.saveFailed);
    }
    setBusy(false);
  }

  return (
    <form data-form="shelter" onSubmit={onSubmit} className="lantern-card flex flex-col gap-4 rounded-2xl p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.name} name="name" required maxLength={80} defaultValue={shelter?.name} />
        <Field label={t.area} name="area" required maxLength={60} defaultValue={shelter?.area} />
        <Field label={t.address} name="address" required maxLength={200} defaultValue={shelter?.address} />
        <Field label={t.caretakerPhone} name="caretakerPhone" type="tel" required defaultValue={shelter?.caretakerPhone ?? "+91"} />
        <Field label={t.lat} name="lat" type="number" step="any" required defaultValue={shelter?.lat} />
        <Field label={t.lng} name="lng" type="number" step="any" required defaultValue={shelter?.lng} />
        <Field label={t.capacity} name="capacity" type="number" min={1} max={2000} required defaultValue={shelter?.capacity} />
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-medium text-zinc-300">{t.serves}</legend>
          <div className="flex flex-wrap gap-2 pt-1">
            {GROUPS.map((g) => (
              <label key={g} className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/12 bg-white/[0.03] px-3 text-sm font-medium transition-colors hover:border-white/25">
                <input type="checkbox" name="serves" value={g} defaultChecked={shelter?.serves.includes(g)} className="size-4.5 accent-amber-400" />
                <span>{t[g]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="h-11 px-5 text-sm sm:text-base" disabled={busy}>
          {t.save}
        </Button>
        <Button variant="outline" className="h-11 px-4 text-sm sm:text-base" disabled={busy} onClick={() => onDone(false)}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}
