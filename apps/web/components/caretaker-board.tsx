"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch, SignedOutError, type Me } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { clearPending, flush, isFinal, readPending, setPending, type Pending } from "@/lib/queue";

type OpenState = "open" | "full" | "closed";
type Status = "beds_free" | "few_left" | "full" | "closed" | "stale";

interface ShelterView {
  shelterId: string;
  name: string;
  status: Status;
  openState: OpenState;
  lastFreeBeds: number;
  capacity: number;
  ageMinutes: number | null;
}

interface Update {
  at: string;
  freeBeds: number;
  openState: OpenState;
  byRole: string;
  byMe: boolean;
  superseded: boolean;
}

interface Snapshot {
  shelterId: string;
  shelter: ShelterView;
  updates: Update[];
  loadedAt: number;
}

const VIEW_KEY = "lantern.caretaker.view";
const REFRESH_MS = 15_000;
const NUDGE_AFTER_MIN = 120;
const STATES: OpenState[] = ["open", "full", "closed"];
const CHIP: Record<Status, string> = {
  beds_free: "bg-emerald-500 text-black",
  few_left: "bg-amber-400 text-black",
  full: "bg-red-500 text-white",
  closed: "bg-zinc-600 text-white",
  stale: "bg-zinc-700 text-zinc-300",
};

function cachedView(shelterId: string): Snapshot | null {
  try {
    const s = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "null") as Snapshot | null;
    return s?.shelterId === shelterId ? s : null;
  } catch {
    return null;
  }
}

function pendingFor(userId: string): Pending | null {
  const p = readPending();
  return p && p.userId === userId ? p : null;
}

/** Spec 03: the caretaker's one screen. Every change is at most 2 taps: choose, then Send. */
export function CaretakerBoard({ me }: { me: Me }) {
  const t = useT();
  const router = useRouter();
  const shelterId = me.shelterId ?? "";
  const [snap, setSnap] = useState<Snapshot | null>(() => cachedView(shelterId));
  const [fromCache, setFromCache] = useState(true);
  const [pending, setPendingState] = useState<Pending | null>(() => pendingFor(me.userId));
  const [draft, setDraft] = useState<{ freeBeds: number; openState: OpenState } | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [rejected, setRejected] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const time = (when: string | number) =>
    new Date(when).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/shelters/${shelterId}/updates`);
      if (!res.ok) return;
      const body = await res.json();
      const s: Snapshot = { shelterId, shelter: body.shelter, updates: body.updates, loadedAt: Date.now() };
      localStorage.setItem(VIEW_KEY, JSON.stringify(s));
      setSnap(s);
      setFromCache(false);
    } catch (e) {
      if (e instanceof SignedOutError) router.replace("/sign-in");
      else setFromCache(true);
    }
  }, [shelterId, router]);

  /** Send whatever is queued, then reload the screen. */
  const sync = useCallback(async () => {
    const res = await flush((p) =>
      apiFetch(`/shelters/${p.shelterId}/beds`, {
        method: "PUT",
        body: JSON.stringify({ freeBeds: p.freeBeds, openState: p.openState, tappedAt: p.tappedAt, clientUpdateId: p.clientUpdateId }),
      }),
    );
    setPendingState(pendingFor(me.userId));
    if (res?.ok) setSentAt(Date.now());
    else if (res && isFinal(res.status)) setRejected(true);
    await load();
  }, [load, me.userId]);

  useEffect(() => {
    // An update queued by someone else on this phone is not theirs to send.
    if (readPending() && !pendingFor(me.userId)) clearPending();
    const tick = () => {
      setNow(Date.now());
      void sync();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && tick();
    window.addEventListener("online", tick);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("online", tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sync, me.userId]);

  useEffect(() => {
    if (sentAt === null) return;
    const hide = setTimeout(() => setSentAt(null), 3000);
    return () => clearTimeout(hide);
  }, [sentAt]);

  if (!snap) return <p role="status">{fromCache ? t.loading : t.offline}</p>;

  const { shelter } = snap;
  const base = pending ? { freeBeds: pending.freeBeds, openState: pending.openState } : { freeBeds: shelter.lastFreeBeds, openState: shelter.openState };
  const shown = draft ?? base;
  const changed = shown.freeBeds !== base.freeBeds || shown.openState !== base.openState;
  const ageMin = shelter.ageMinutes === null ? null : shelter.ageMinutes + Math.max(0, Math.floor((now - snap.loadedAt) / 60000));
  const nudge = !pending && shelter.openState !== "closed" && (ageMin === null || ageMin >= NUDGE_AFTER_MIN);
  const setCount = (n: number) => setDraft({ ...shown, freeBeds: Math.min(shelter.capacity, Math.max(0, n)) });

  function onSend() {
    const p: Pending = { shelterId, userId: me.userId, ...shown, tappedAt: new Date().toISOString(), clientUpdateId: crypto.randomUUID() };
    setPending(p);
    setPendingState(p);
    setDraft(null);
    setRejected(false);
    void sync();
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{shelter.name}</h1>
        <p className="flex flex-wrap items-center gap-2 text-lg">
          <span className={`rounded-full px-3 py-1 font-semibold ${CHIP[shelter.status]}`}>{t.status[shelter.status]}</span>
          <span className="text-muted-foreground">
            {ageMin === null ? "" : ageMin < 1 ? t.justNow : t.ago(Math.floor(ageMin / 60), ageMin % 60)}
          </span>
        </p>
        {fromCache && <p className="text-base text-amber-300">{t.offlineView(time(snap.loadedAt))}</p>}
      </div>

      {nudge && <p className="rounded-lg bg-amber-400 p-3 text-lg font-medium text-black">{t.nudge}</p>}

      <div className="flex items-center justify-between gap-3">
        <Button variant="outline" aria-label={t.less} className="size-20 text-4xl" disabled={shown.freeBeds <= 0} onClick={() => setCount(shown.freeBeds - 1)}>
          −
        </Button>
        <div className="flex flex-col items-center">
          <input
            aria-label={t.countLabel}
            type="number"
            inputMode="numeric"
            min={0}
            max={shelter.capacity}
            value={shown.freeBeds}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setCount(Number.parseInt(e.currentTarget.value || "0", 10))}
            className="w-32 bg-transparent text-center text-7xl font-bold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="text-lg text-muted-foreground">{t.freeBeds}</span>
        </div>
        <Button variant="outline" aria-label={t.more} className="size-20 text-4xl" disabled={shown.freeBeds >= shelter.capacity} onClick={() => setCount(shown.freeBeds + 1)}>
          +
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2" role="group">
        {STATES.map((s) => (
          <Button
            key={s}
            variant={shown.openState === s ? "default" : "outline"}
            aria-pressed={shown.openState === s}
            className="h-14 text-lg"
            onClick={() => setDraft({ ...shown, openState: s })}
          >
            {t[s]}
          </Button>
        ))}
      </div>

      <Button className="h-16 w-full text-xl" onClick={onSend}>
        {sentAt !== null && !changed ? t.sent(time(sentAt)) : changed ? t.send(shown.freeBeds) : t.confirmSame(shown.freeBeds)}
      </Button>

      {pending && (
        <p role="status" className="rounded-lg border border-amber-400 p-3 text-lg text-amber-300">
          ⚠ {t.notSent}
        </p>
      )}
      {rejected && (
        <p role="alert" className="text-lg text-destructive">
          {t.rejected}
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t.history}</h2>
        <ul className="flex flex-col divide-y divide-border">
          {snap.updates.map((u) => (
            <li key={u.at} className={`flex justify-between gap-2 py-2 text-base ${u.superseded ? "text-muted-foreground" : ""}`}>
              <span>{time(u.at)}</span>
              <span>
                {u.freeBeds} · {t[u.openState]}
              </span>
              <span>{u.superseded ? t.superseded : u.byMe ? t.byYou : u.byRole === "coordinator" ? t.byCoordinator : t.caretaker}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
