"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ColdBanner } from "@/components/cold-banner";
import type { HoldView } from "@/components/find-bed";
import { Button } from "@/components/ui/button";
import { apiFetch, SignedOutError, type Me } from "@/lib/api";
import { StatusChip } from "@/components/status-chip";
import { formatAgo, useT } from "@/lib/i18n";
import { clearPending, flush, isFinal, readPending, setPending, type Pending } from "@/lib/queue";

type OpenState = "open" | "full" | "closed";
import type { Status } from "@/lib/nearby";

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
  source?: "caretaker" | "arrival";
}

interface Snapshot {
  shelterId: string;
  shelter: ShelterView;
  updates: Update[];
  incoming?: HoldView[];
  serverNow?: number;
  loadedAt: number;
}

const VIEW_KEY = "lantern.caretaker.view";
const REFRESH_MS = 15_000;
const NUDGE_AFTER_MIN = 120;
const STATES: OpenState[] = ["open", "full", "closed"];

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
  const [unreachable, setUnreachable] = useState(false);
  const [pending, setPendingState] = useState<Pending | null>(() => pendingFor(me.userId));
  const [draft, setDraft] = useState<{ freeBeds: number; openState: OpenState } | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [rejected, setRejected] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [arriving, setArriving] = useState<string | null>(null);
  const [arriveError, setArriveError] = useState(false);
  const seenHolds = useRef<Set<string> | null>(null);

  const time = (when: string | number) =>
    new Date(when).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/shelters/${shelterId}/updates`);
      if (!res.ok) return;
      const body = await res.json();
      const s: Snapshot = { shelterId, shelter: body.shelter, updates: body.updates, incoming: body.incoming ?? [], serverNow: Date.parse(body.now), loadedAt: Date.now() };
      localStorage.setItem(VIEW_KEY, JSON.stringify(s));
      setSnap(s);
      setFromCache(false);
    } catch (e) {
      if (e instanceof SignedOutError) router.replace("/sign-in");
      else {
        setFromCache(true);
        setUnreachable(true);
      }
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
    if (res?.ok) {
      // Show the saved state at once: until the reload below, the old count would come back and the next tap would be judged against it.
      const { shelter } = await res.clone().json(); // clone: overlapping syncs share one response
      const at = Date.now();
      setSnap((old) => old && { ...old, shelter, serverNow: (old.serverNow ?? old.loadedAt) + (at - old.loadedAt), loadedAt: at });
      setSentAt(at);
    }
    setPendingState(pendingFor(me.userId));
    if (res && !res.ok && isFinal(res.status)) setRejected(true);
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
    const ids = (snap?.incoming ?? []).map((h) => h.holdId);
    if (seenHolds.current && ids.some((id) => !seenHolds.current!.has(id))) navigator.vibrate?.(300);
    if (snap && !fromCache) seenHolds.current = new Set(ids);
  }, [snap, fromCache]);

  useEffect(() => {
    if (sentAt === null) return;
    const hide = setTimeout(() => setSentAt(null), 3000);
    return () => clearTimeout(hide);
  }, [sentAt]);

  if (!snap) return <p role="status">{unreachable ? t.offline : t.loading}</p>;

  const { shelter } = snap;
  const base = pending ? { freeBeds: pending.freeBeds, openState: pending.openState } : { freeBeds: shelter.lastFreeBeds, openState: shelter.openState };
  const shown = draft ?? base;
  const changed = shown.freeBeds !== base.freeBeds || shown.openState !== base.openState;
  const ageMin = shelter.ageMinutes === null ? null : shelter.ageMinutes + Math.max(0, Math.floor((now - snap.loadedAt) / 60000));
  const nudge = !pending && shelter.openState !== "closed" && (ageMin === null || ageMin >= NUDGE_AFTER_MIN);
  const setCount = (n: number) => setDraft({ ...shown, freeBeds: Math.min(shelter.capacity, Math.max(0, n)) });

  async function arrive(h: HoldView) {
    setArriving(h.holdId);
    setArriveError(false);
    try {
      const res = await apiFetch(`/holds/${h.holdId}/arrive`, { method: "POST" });
      if (!res.ok && res.status !== 409) setArriveError(true);
    } catch {
      setArriveError(true);
    } finally {
      setArriving(null);
      await load();
    }
  }
  const serverNow = (snap.serverNow ?? snap.loadedAt) + (now - snap.loadedAt);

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
          <StatusChip status={shelter.status} />
          <span className="text-muted-foreground">{formatAgo(t, ageMin)}</span>
        </p>
        {fromCache && <p className="text-base text-amber-300">{t.offlineView(time(snap.loadedAt))}</p>}
      </div>

      <ColdBanner role="caretaker" />

      {(snap.incoming ?? []).length > 0 && (
        <section className="flex flex-col gap-2 rounded-lg border-2 border-emerald-500 p-3" data-testid="incoming">
          <h2 className="text-lg font-semibold">{t.incoming}</h2>
          {snap.incoming!.map((h) => (
            <div key={h.holdId} data-hold={h.holdId} className="flex items-center justify-between gap-2">
              <span className="text-lg">{t.incomingRow(h.beds, t[h.groupType], Math.max(0, Math.ceil((Date.parse(h.expiresAt) - serverNow) / 60000)))}</span>
              <Button className="h-12 shrink-0 px-4 text-lg" disabled={arriving !== null || fromCache} onClick={() => void arrive(h)}>
                {t.arrived}
              </Button>
            </div>
          ))}
          {arriveError && <p role="alert" className="text-base text-amber-300">{t.needOnline}</p>}
        </section>
      )}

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
              <span>{u.superseded ? t.superseded : u.source === "arrival" ? t.byArrival : u.byMe ? t.byYou : u.byRole === "coordinator" ? t.byCoordinator : t.caretaker}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
