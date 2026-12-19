"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { NightChart } from "@/components/night-chart";
import { PeoplePlaces } from "@/components/people-places";
import { ShelterForm } from "@/components/shelter-form";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { apiFetch, SignedOutError } from "@/lib/api";
import { formatAgo, useT } from "@/lib/i18n";
import type { ShelterView } from "@/lib/nearby";
import { summarise } from "@/lib/network";

const REFRESH_MS = 15_000;
const TABS = ["tonight", "shelters", "peoplePlaces"] as const;
const STATES = ["open", "full", "closed"] as const;

/** Spec 08: network totals and every shelter, problems first, refreshed every 15 s. `children` is the alerts feed. */
export function NetworkBoard({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [snap, setSnap] = useState<{ shelters: ShelterView[]; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [offline, setOffline] = useState(false);
  const [only, setOnly] = useState<"full" | "stale" | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("tonight");
  const [editing, setEditing] = useState<{ id: string; what: "count" | "details" } | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setNow(Date.now());
    try {
      const res = await apiFetch("/shelters");
      if (!res.ok) throw new Error(String(res.status));
      setSnap({ shelters: (await res.json()).shelters, at: Date.now() });
      setNow(Date.now());
      setOffline(false);
    } catch (e) {
      if (e instanceof SignedOutError) router.replace("/sign-in");
      else setOffline(true);
    }
  }, [router]);

  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void load();
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  if (!snap)
    return (
      <>
        <p role="status">{offline ? t.offline : t.loading}</p>
        {children}
      </>
    );

  const net = summarise(snap.shelters, Math.floor((now - snap.at) / 60000));
  const Edit = editing?.what === "details" ? ShelterForm : EditCount;
  const rows = only ? net.rows.filter((s) => s.shown === only) : net.rows;
  const figure = "flex flex-col items-start rounded-lg border border-border p-3 text-left";
  const filterTile = (key: "full" | "stale", label: string, n: number) => (
    <button type="button" data-total={key} className={`${figure} hover:bg-muted`} onClick={() => {
        setOnly(key);
        setTab("shelters");
      }}>
      <span className="text-3xl font-bold">{n}</span>
      <span className="text-muted-foreground">{label}</span>
    </button>
  );

  return (
    <>
      {offline && <p className="text-amber-300">{t.offline}</p>}
      <nav className="flex flex-wrap gap-2">
        {TABS.map((k) => (
          <Button key={k} data-tab={k} variant={tab === k ? "default" : "outline"} aria-pressed={tab === k} className="h-12 px-4 text-base" onClick={() => setTab(k)}>
            {t[k]}
          </Button>
        ))}
      </nav>
      {tab === "tonight" && (
        <>
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="totals">
            <div className={figure} data-total="total">
              <span className="text-3xl font-bold">{net.total}</span>
              <span className="text-muted-foreground">{t.totalBeds}</span>
            </div>
            <div className={figure} data-total="free">
              <span className="text-3xl font-bold">{net.free}</span>
              <span className="text-muted-foreground">{t.free}</span>
              {net.stale > 0 && <span className="text-sm text-amber-300">{t.notCounted(net.stale)}</span>}
            </div>
            <div className={figure} data-total="held">
              <span className="text-3xl font-bold">{net.held}</span>
              <span className="text-muted-foreground">{t.held}</span>
            </div>
            {filterTile("full", t.full, net.full)}
            {filterTile("stale", t.staleShort, net.stale)}
          </section>
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
            <NightChart />
            <div className="min-w-0">{children}</div>
          </div>
        </>
      )}
      {tab === "peoplePlaces" && <PeoplePlaces shelters={snap.shelters} />}
      {tab === "shelters" && (
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex min-h-12 items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{t.shelters}</h2>
            {only ? (
              <Button variant="outline" className="h-12 px-4 text-base" onClick={() => setOnly(null)}>
                {t.showAll}
              </Button>
            ) : (
              <Button variant="outline" className="h-12 px-4 text-base" onClick={() => setAdding(!adding)}>
                {t.addShelter}
              </Button>
            )}
          </div>
          {adding && (
            <ShelterForm
              onDone={(saved) => {
                setAdding(false);
                if (saved) void load();
              }}
            />
          )}
          <ul className="flex flex-col gap-2">
            {rows.map((s) => (
              <li key={s.shelterId} data-shelter={s.shelterId} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{s.name}</span>
                  {s.demo && <span className="rounded bg-amber-400 px-1.5 text-sm text-black">{t.demo}</span>}
                  <StatusChip status={s.shown} />
                </div>
                <p className="text-muted-foreground">
                  {s.shown === "stale"
                    ? (s.age === null ? t.noRecent : t.lastSaid(s.lastFreeBeds, formatAgo(t, s.age)))
                    : `${s.shown === "closed" ? "" : `${s.availableBeds ?? 0} / ${s.capacity} ${t.free} · `}${formatAgo(t, s.age)}`}
                  {s.heldBeds > 0 && ` · ${s.heldBeds} ${t.held}`}
                </p>
                {editing?.id === s.shelterId ? (
                  <Edit
                    shelter={s}
                    onDone={(saved) => {
                      setEditing(null);
                      if (saved) void load();
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <a href={`tel:${s.caretakerPhone}`} className="inline-flex h-12 items-center rounded-lg border border-border px-4 hover:bg-muted">
                      {t.call}
                    </a>
                    <Button variant="outline" className="h-12 px-4 text-base" onClick={() => setEditing({ id: s.shelterId, what: "count" })}>
                      {t.editCount}
                    </Button>
                    <Button variant="outline" className="h-12 px-4 text-base" onClick={() => setEditing({ id: s.shelterId, what: "details" })}>
                      {t.editDetails}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function EditCount({ shelter, onDone }: { shelter: ShelterView; onDone: (saved: boolean) => void }) {
  const t = useT();
  const [beds, setBeds] = useState(String(shelter.lastFreeBeds));
  const [state, setState] = useState(shelter.openState);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await apiFetch(`/shelters/${shelter.shelterId}/beds`, { method: "PUT", body: JSON.stringify({ freeBeds: Number(beds), openState: state }) });
      // applied: false means a caretaker's newer update won; reloading shows it.
      if (res.ok) return onDone(true);
    } catch {
      // shown below
    }
    setFailed(true);
    setBusy(false);
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input
          type="number"
          required
          min={0}
          max={shelter.capacity}
          step={1}
          value={beds}
          onChange={(e) => setBeds(e.target.value)}
          aria-label={t.countLabel}
          className="h-12 w-24 rounded-lg border border-border bg-background px-3 text-lg"
        />
        {STATES.map((o) => (
          <Button key={o} variant={state === o ? "default" : "outline"} aria-pressed={state === o} className="h-12 px-4 text-base" onClick={() => setState(o)}>
            {t[o]}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="h-12 px-4 text-base" disabled={busy}>
          {t.save}
        </Button>
        <Button variant="outline" className="h-12 px-4 text-base" disabled={busy} onClick={() => onDone(false)}>
          {t.cancel}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-red-400">
          {t.saveFailed}
        </p>
      )}
    </form>
  );
}
