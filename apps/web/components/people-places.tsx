"use client";

import { Check, Copy, KeyRound, MapPin, Pencil, Plus, Power, UserPlus, Users, X } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Field, saveError, Select } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { apiFetch, type Role } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { ShelterView } from "@/lib/nearby";
import type { Hotspot } from "@/lib/patrol";

interface Person {
  userId: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
  shelterId: string | null;
  phone: string | null;
  me: boolean;
}
type Place = Hotspot & { active: boolean };
const ROLES: Role[] = ["caretaker", "volunteer", "coordinator"];
const btn = "h-10 px-3.5 text-sm";
const row = "lantern-card flex flex-col gap-2.5 rounded-2xl p-4";

const ROLE_CHIP: Record<Role, string> = {
  caretaker: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  volunteer: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  coordinator: "border-amber-400/30 bg-amber-400/10 text-amber-300",
};

/** Spec 08: accounts and outreach points. The only screen that shows volunteers' phone numbers. */
export function PeoplePlaces({ shelters }: { shelters: ShelterView[] }) {
  const t = useT();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [open, setOpen] = useState<string | null>(null); // which form: a row's id, "new-person" or "new-place"
  const [secret, setSecret] = useState<{ username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      const [u, h] = await Promise.all([apiFetch("/users"), apiFetch("/hotspots")]);
      if (!u.ok || !h.ok) return; // the busy notice covers it
      setPeople((await u.json()).users);
      setPlaces((await h.json()).hotspots);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);
  // Keep trying until it has loaded once; after that, every save reloads it.
  const loaded = people !== null;
  useEffect(() => {
    if (loaded) return;
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, loaded]);

  async function send(method: "POST" | "PUT", path: string, body?: object) {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(path, { method, body: body && JSON.stringify(body) });
      if (!res.ok) return setError(await saveError(t, res));
      const saved = await res.json();
      if (saved.password) {
        setSecret(saved);
        setCopied(false);
      }
      setOpen(null);
      await load();
    } catch {
      setError(t.saveFailed);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) => {
    setError(null);
    setOpen(open === id ? null : id);
  };
  const formButtons = (
    <>
      {error && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className={btn} disabled={busy}>
          {t.save}
        </Button>
        <Button variant="outline" className={btn} disabled={busy} onClick={() => setOpen(null)}>
          {t.cancel}
        </Button>
      </div>
    </>
  );
  const shelterName = (id: string | null) => shelters.find((s) => s.shelterId === id)?.name ?? "";

  return (
    <div className="flex flex-col gap-5">
      {secret && (
        <section
          role="status"
          data-testid="password"
          className="lantern-card flex flex-col gap-3 rounded-2xl border-amber-400/50 bg-amber-500/10 p-5"
        >
          <div className="flex items-center gap-2 text-amber-300">
            <KeyRound className="size-5" aria-hidden />
            <p className="font-semibold">{t.passwordOnce}</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 px-4 py-3">
            <p className="font-mono text-lg font-bold break-all select-all text-white sm:text-xl">
              {secret.username} · {secret.password}
            </p>
            <Button
              variant="outline"
              className="h-9 gap-1.5 px-3 text-xs"
              onClick={() => {
                void navigator.clipboard?.writeText(`${secret.username} ${secret.password}`);
                setCopied(true);
              }}
            >
              {copied ? <Check className="size-3.5 text-emerald-400" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              <span>{copied ? t.copied : t.copy}</span>
            </Button>
          </div>
          <Button className={`${btn} self-start`} onClick={() => setSecret(null)}>
            {t.done}
          </Button>
        </section>
      )}
      {error && !open && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      {(!people || offline) && (
        <p role="status" className="text-sm text-muted-foreground">
          {offline ? t.offline : t.loading}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {people && (
          <section className="flex min-w-0 flex-col gap-3">
            <div className="lantern-card flex items-center justify-between gap-2 rounded-2xl p-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] text-zinc-200">
                  <Users className="size-4.5" aria-hidden />
                </span>
                <h2 className="text-lg font-bold tracking-tight sm:text-xl">{t.people}</h2>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  {people.length}
                </span>
              </div>
              <Button variant={open === "new-person" ? "outline" : "default"} className="h-10 gap-1.5 px-3.5 text-sm" onClick={() => toggle("new-person")}>
                {open === "new-person" ? <X className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
                <span>{open === "new-person" ? t.cancel : t.addPerson}</span>
              </Button>
            </div>

            {open === "new-person" && (
              <div className="lantern-card rounded-2xl p-4">
                <PersonForm shelters={shelters} buttons={formButtons} onSave={(b) => void send("POST", "/users", b)} />
              </div>
            )}

            {people.map((p) => (
              <div key={p.userId} data-person={p.username} className={`${row} ${!p.active ? "opacity-65" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold tracking-tight break-words">
                    {p.name}
                    {p.me && <span className="ml-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-xs font-medium text-amber-300">{t.you}</span>}
                    {!p.active && <span className="ml-2 rounded-full bg-zinc-700 px-2 py-0.5 text-xs font-medium text-zinc-200">{t.off}</span>}
                  </p>
                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${ROLE_CHIP[p.role]}`}>
                    {t[p.role]}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground break-words">
                  {[p.username, shelterName(p.shelterId), p.phone].filter(Boolean).join(" · ")}
                </p>
                {open === p.userId ? (
                  <PersonForm person={p} shelters={shelters} buttons={formButtons} onSave={(b) => void send("PUT", `/users/${p.userId}`, { ...b, active: p.active })} />
                ) : (
                  !p.me && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button variant="outline" className={btn} disabled={busy} onClick={() => toggle(p.userId)}>
                        <Pencil className="size-3.5 text-sky-400" aria-hidden />
                        <span>{t.editDetails}</span>
                      </Button>
                      <Button variant="outline" className={btn} disabled={busy} onClick={() => window.confirm(t.confirmReset(p.name)) && void send("POST", `/users/${p.userId}/password`)}>
                        <KeyRound className="size-3.5 text-amber-400" aria-hidden />
                        <span>{t.resetPassword}</span>
                      </Button>
                      <Button
                        variant="outline"
                        className={btn}
                        disabled={busy}
                        onClick={() => (!p.active || window.confirm(t.confirmOff(p.name))) && void send("PUT", `/users/${p.userId}`, { name: p.name, phone: p.phone, shelterId: p.shelterId, active: !p.active })}
                      >
                        <Power className={`size-3.5 ${p.active ? "text-rose-400" : "text-emerald-400"}`} aria-hidden />
                        <span>{p.active ? t.turnOff : t.turnOn}</span>
                      </Button>
                    </div>
                  )
                )}
              </div>
            ))}
          </section>
        )}

        {places && (
          <section className="flex min-w-0 flex-col gap-3">
            <div className="lantern-card flex items-center justify-between gap-2 rounded-2xl p-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
                  <MapPin className="size-4.5" aria-hidden />
                </span>
                <h2 className="text-lg font-bold tracking-tight sm:text-xl">{t.places}</h2>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  {places.length}
                </span>
              </div>
              <Button variant={open === "new-place" ? "outline" : "default"} className="h-10 gap-1.5 px-3.5 text-sm" onClick={() => toggle("new-place")}>
                {open === "new-place" ? <X className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                <span>{open === "new-place" ? t.cancel : t.addPlace}</span>
              </Button>
            </div>

            {open === "new-place" && (
              <div className="lantern-card rounded-2xl p-4">
                <PlaceForm buttons={formButtons} onSave={(b) => void send("POST", "/hotspots", b)} />
              </div>
            )}

            {places.map((h) => (
              <div key={h.hotspotId} data-place={h.hotspotId} className={`${row} ${!h.active ? "opacity-65" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold tracking-tight break-words">
                    {h.name}
                    {!h.active && <span className="ml-2 rounded-full bg-zinc-700 px-2 py-0.5 text-xs font-medium text-zinc-200">{t.off}</span>}
                  </p>
                  <span className="font-mono text-xs text-muted-foreground">
                    {h.lat.toFixed(4)}, {h.lng.toFixed(4)}
                  </span>
                </div>
                {open === h.hotspotId ? (
                  <PlaceForm place={h} buttons={formButtons} onSave={(b) => void send("PUT", `/hotspots/${h.hotspotId}`, b)} />
                ) : (
                  <Button variant="outline" className={`${btn} self-start`} onClick={() => toggle(h.hotspotId)}>
                    <Pencil className="size-3.5 text-sky-400" aria-hidden />
                    <span>{t.editDetails}</span>
                  </Button>
                )}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

const read = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  return (k: string) => String(f.get(k) ?? "").trim();
};

function PersonForm({ person, shelters, buttons, onSave }: { person?: Person; shelters: ShelterView[]; buttons: React.ReactNode; onSave: (body: object) => void }) {
  const t = useT();
  const [role, setRole] = useState<Role>(person?.role ?? "caretaker");
  return (
    <form
      data-form="person"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        const v = read(e);
        onSave({ ...(person ? {} : { username: v("username"), role }), name: v("name"), phone: v("phone").replace(/\s/g, ""), shelterId: v("shelterId") });
      }}
    >
      {!person && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.username} name="username" required minLength={3} maxLength={31} autoCapitalize="none" autoComplete="off" spellCheck={false} />
          <Select label={t.role} name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t[r]}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.name} name="name" required maxLength={80} autoComplete="off" defaultValue={person?.name} />
        <Field label={t.phone} name="phone" type="tel" autoComplete="off" defaultValue={person?.phone ?? ""} />
      </div>
      {role === "caretaker" && (
        <Select label={t.shelter} name="shelterId" required defaultValue={person?.shelterId ?? ""}>
          <option value="">{t.noShelter}</option>
          {shelters.map((s) => (
            <option key={s.shelterId} value={s.shelterId}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      {buttons}
    </form>
  );
}

function PlaceForm({ place, buttons, onSave }: { place?: Place; buttons: React.ReactNode; onSave: (body: object) => void }) {
  const t = useT();
  return (
    <form
      data-form="place"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        const v = read(e);
        onSave({ name: v("name"), lat: Number(v("lat")), lng: Number(v("lng")), active: v("active") === "on" });
      }}
    >
      <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">{t.placeHint}</p>
      <Field label={t.name} name="name" required maxLength={120} defaultValue={place?.name} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.lat} name="lat" type="number" step="any" required defaultValue={place?.lat} />
        <Field label={t.lng} name="lng" type="number" step="any" required defaultValue={place?.lng} />
      </div>
      <label className="flex h-11 cursor-pointer items-center gap-2.5 text-sm font-medium">
        <input type="checkbox" name="active" defaultChecked={place?.active ?? true} className="size-4.5 accent-amber-400" />
        <span>{t.active}</span>
      </label>
      {buttons}
    </form>
  );
}
