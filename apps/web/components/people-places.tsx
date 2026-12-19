"use client";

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
const btn = "h-12 px-4 text-base";
const row = "flex flex-col gap-2 rounded-lg border border-border p-3";

/** Spec 08: accounts and outreach points. The only screen that shows volunteers' phone numbers. */
export function PeoplePlaces({ shelters }: { shelters: ShelterView[] }) {
  const t = useT();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [open, setOpen] = useState<string | null>(null); // which form: a row's id, "new-person" or "new-place"
  const [secret, setSecret] = useState<{ username: string; password: string } | null>(null);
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
      if (saved.password) setSecret(saved);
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
        <p role="alert" className="text-red-400">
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
    <>
      {secret && (
        <section role="status" data-testid="password" className="flex flex-col gap-2 rounded-lg border-2 border-amber-400 p-3">
          <p>{t.passwordOnce}</p>
          <p className="font-mono text-xl break-all select-all">
            {secret.username} · {secret.password}
          </p>
          <Button className={`${btn} self-start`} onClick={() => setSecret(null)}>
            {t.done}
          </Button>
        </section>
      )}
      {error && !open && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {(!people || offline) && <p role="status">{offline ? t.offline : t.loading}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {people && (
          <section className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{t.people}</h2>
              <Button variant="outline" className={btn} onClick={() => toggle("new-person")}>
                {t.addPerson}
              </Button>
            </div>
            {open === "new-person" && <PersonForm shelters={shelters} buttons={formButtons} onSave={(b) => void send("POST", "/users", b)} />}
            {people.map((p) => (
              <div key={p.userId} data-person={p.username} className={row}>
                <p className="font-semibold break-words">
                  {p.name}
                  {p.me && ` (${t.you})`}
                  {!p.active && <span className="ml-2 rounded bg-zinc-600 px-1.5 text-sm">{t.off}</span>}
                </p>
                <p className="text-muted-foreground break-words">{[p.username, t[p.role], shelterName(p.shelterId), p.phone].filter(Boolean).join(" · ")}</p>
                {open === p.userId ? (
                  <PersonForm person={p} shelters={shelters} buttons={formButtons} onSave={(b) => void send("PUT", `/users/${p.userId}`, { ...b, active: p.active })} />
                ) : (
                  !p.me && (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className={btn} disabled={busy} onClick={() => toggle(p.userId)}>
                        {t.editDetails}
                      </Button>
                      <Button variant="outline" className={btn} disabled={busy} onClick={() => window.confirm(t.confirmReset(p.name)) && void send("POST", `/users/${p.userId}/password`)}>
                        {t.resetPassword}
                      </Button>
                      <Button
                        variant="outline"
                        className={btn}
                        disabled={busy}
                        onClick={() => (!p.active || window.confirm(t.confirmOff(p.name))) && void send("PUT", `/users/${p.userId}`, { name: p.name, phone: p.phone, shelterId: p.shelterId, active: !p.active })}
                      >
                        {p.active ? t.turnOff : t.turnOn}
                      </Button>
                    </div>
                  )
                )}
              </div>
            ))}
          </section>
        )}
        {places && (
          <section className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{t.places}</h2>
              <Button variant="outline" className={btn} onClick={() => toggle("new-place")}>
                {t.addPlace}
              </Button>
            </div>
            {open === "new-place" && <PlaceForm buttons={formButtons} onSave={(b) => void send("POST", "/hotspots", b)} />}
            {places.map((h) => (
              <div key={h.hotspotId} data-place={h.hotspotId} className={row}>
                <p className="font-semibold break-words">
                  {h.name}
                  {!h.active && <span className="ml-2 rounded bg-zinc-600 px-1.5 text-sm">{t.off}</span>}
                </p>
                {open === h.hotspotId ? (
                  <PlaceForm place={h} buttons={formButtons} onSave={(b) => void send("PUT", `/hotspots/${h.hotspotId}`, b)} />
                ) : (
                  <Button variant="outline" className={`${btn} self-start`} onClick={() => toggle(h.hotspotId)}>
                    {t.editDetails}
                  </Button>
                )}
              </div>
            ))}
          </section>
        )}
      </div>
    </>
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
        <>
          <Field label={t.username} name="username" required minLength={3} maxLength={31} autoCapitalize="none" autoComplete="off" spellCheck={false} />
          <Select label={t.role} name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t[r]}
              </option>
            ))}
          </Select>
        </>
      )}
      <Field label={t.name} name="name" required maxLength={80} autoComplete="off" defaultValue={person?.name} />
      <Field label={t.phone} name="phone" type="tel" autoComplete="off" defaultValue={person?.phone ?? ""} />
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
      <p className="text-amber-300">{t.placeHint}</p>
      <Field label={t.name} name="name" required maxLength={120} defaultValue={place?.name} />
      <Field label={t.lat} name="lat" type="number" step="any" required defaultValue={place?.lat} />
      <Field label={t.lng} name="lng" type="number" step="any" required defaultValue={place?.lng} />
      <label className="flex h-12 items-center gap-2">
        <input type="checkbox" name="active" defaultChecked={place?.active ?? true} className="size-5" />
        {t.active}
      </label>
      {buttons}
    </form>
  );
}
