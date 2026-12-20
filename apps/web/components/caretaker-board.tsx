"use client";

import { AlertTriangle, BedDouble, CheckCircle2, Clock, History, Minus, Plus, Send, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ColdBanner } from "@/components/cold-banner";
import type { HoldView } from "@/components/find-bed";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { apiFetch, SignedOutError, type Me } from "@/lib/api";
import { formatAgo, useT } from "@/lib/i18n";
import type { Status } from "@/lib/nearby";
import { clearPending, flush, isFinal, readPending, setPending, type Pending } from "@/lib/queue";
import { SkeletonCards } from "@/components/skeleton";

type OpenState = "open" | "full" | "closed";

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
const STALE_AFTER_MIN = 180;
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

  if (!snap) {
    return (
      unreachable ? (
        <div className="lantern-card mx-auto w-full max-w-md rounded-2xl p-6 text-center">
          <p role="status" className="text-base text-muted-foreground">
            {t.offline}
          </p>
        </div>
      ) : (
        <SkeletonCards count={1} label={t.loading} className="mx-auto w-full max-w-md" />
      )
    );
  }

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

  const pct = shelter.capacity > 0 ? Math.min(100, Math.round((shown.freeBeds / shelter.capacity) * 100)) : 0;
  const barTone =
    shown.openState === "closed"
      ? "bg-zinc-600"
      : shown.openState === "full" || shown.freeBeds === 0
        ? "bg-rose-500"
        : shown.freeBeds <= 3
          ? "bg-amber-400"
          : "bg-emerald-400";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {/* Header Banner */}
      <div className="lantern-card flex flex-col gap-3 rounded-3xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{shelter.name}</h1>
          <div className="flex flex-wrap items-center gap-2.5 text-sm sm:text-base">
            <StatusChip status={shelter.status} />
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Clock className="size-4" aria-hidden />
              {formatAgo(t, ageMin)}
            </span>
          </div>
          {shelter.openState !== "closed" && (
            <p className={`font-mono text-xs ${ageMin !== null && STALE_AFTER_MIN - ageMin <= 60 ? "text-amber-300" : "text-muted-foreground"}`}>
              {t.staleIn(ageMin === null ? 0 : Math.max(0, STALE_AFTER_MIN - ageMin))}
            </p>
          )}
          {fromCache && <p className="text-sm font-medium text-amber-300">{t.offlineView(time(snap.loadedAt))}</p>}
        </div>

        <div className="flex items-center gap-2.5 self-start rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5 sm:self-center">
          <BedDouble className="size-5 text-amber-400" aria-hidden />
          <div className="font-mono text-sm">
            <span className="text-lg font-bold text-white tabular-nums">{shown.freeBeds}</span>
            <span className="text-muted-foreground"> / {shelter.capacity}</span>
          </div>
        </div>
      </div>

      <ColdBanner role="caretaker" />

      {nudge && (
        <p className="flex items-center gap-2.5 rounded-2xl border border-amber-400/50 bg-amber-400 px-4 py-3 text-base font-bold text-black shadow-[0_0_24px_-6px_rgba(251,191,36,0.65)] sm:text-lg">
          <AlertTriangle className="size-5 shrink-0" aria-hidden />
          <span>{t.nudge}</span>
        </p>
      )}

      {/* Main 2-Column Console on Laptop, Single Stack on Mobile */}
      <div className="grid items-start gap-5 lg:grid-cols-[1.08fr_0.92fr]">
        {/* Left: Primary 2-Tap Bed Control Card */}
        <section className="lantern-card relative flex flex-col gap-5 overflow-hidden rounded-3xl p-5 sm:p-6">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent" />

          {/* Capacity progress */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div className={`h-full rounded-full transition-all duration-300 ${barTone}`} style={{ width: `${pct}%` }} />
          </div>

          {/* Giant + / - Counter */}
          <div className="flex items-center justify-between gap-2 py-2">
            <Button
              variant="outline"
              aria-label={t.less}
              className="size-20 rounded-2xl border-white/15 bg-white/[0.04] text-4xl hover:border-amber-400/40 hover:bg-white/[0.09]"
              disabled={shown.freeBeds <= 0}
              onClick={() => setCount(shown.freeBeds - 1)}
            >
              <Minus className="size-8" aria-hidden />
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
                className="w-32 bg-transparent text-center font-mono text-7xl font-bold tracking-tight text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span className="text-base font-medium text-muted-foreground sm:text-lg">{t.freeBeds}</span>
            </div>

            <Button
              variant="outline"
              aria-label={t.more}
              className="size-20 rounded-2xl border-white/15 bg-white/[0.04] text-4xl hover:border-amber-400/40 hover:bg-white/[0.09]"
              disabled={shown.freeBeds >= shelter.capacity}
              onClick={() => setCount(shown.freeBeds + 1)}
            >
              <Plus className="size-8" aria-hidden />
            </Button>
          </div>

          {/* Quick adjust presets: still one tap to choose, then Send (spec 03) */}
          <div className="grid grid-cols-4 gap-2" role="group" aria-label={t.quickAdjust}>
            {[-5, 0, 5, 10].map((step) => (
              <Button
                key={step}
                variant="outline"
                className="h-11 rounded-xl border-white/12 bg-white/[0.03] font-mono text-sm font-semibold"
                disabled={step === 0 ? shown.freeBeds === 0 : step < 0 ? shown.freeBeds <= 0 : shown.freeBeds >= shelter.capacity}
                onClick={() => setCount(step === 0 ? 0 : shown.freeBeds + step)}
              >
                {step > 0 ? `+${step}` : step}
              </Button>
            ))}
          </div>

          {/* Open / Full / Closed Segmented Control */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1.5" role="group">
            {STATES.map((s) => (
              <Button
                key={s}
                variant={shown.openState === s ? "default" : "ghost"}
                aria-pressed={shown.openState === s}
                className={`h-13 rounded-xl text-base font-semibold sm:text-lg ${shown.openState === s ? "" : "text-zinc-300"}`}
                onClick={() => setDraft({ ...shown, openState: s })}
              >
                {t[s]}
              </Button>
            ))}
          </div>

          {/* Primary Send Button */}
          <Button
            className={`h-16 w-full gap-2.5 rounded-2xl text-lg font-bold sm:text-xl ${
              sentAt !== null && !changed
                ? "bg-emerald-500 text-black hover:bg-emerald-400"
                : "lantern-glow-btn"
            }`}
            onClick={onSend}
          >
            {sentAt !== null && !changed ? (
              <CheckCircle2 className="size-6 shrink-0" aria-hidden />
            ) : (
              <Send className="size-5 shrink-0" aria-hidden />
            )}
            <span>{sentAt !== null && !changed ? t.sent(time(sentAt)) : changed ? t.send(shown.freeBeds) : t.confirmSame(shown.freeBeds)}</span>
          </Button>

          {pending && (
            <p role="status" className="flex items-center gap-2.5 rounded-2xl border border-amber-400/45 bg-amber-500/10 p-3.5 text-base font-medium text-amber-200 sm:text-lg">
              <AlertTriangle className="size-5 shrink-0 text-amber-400" aria-hidden />
              <span>⚠ {t.notSent}</span>
            </p>
          )}
          {rejected && (
            <p role="alert" className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-base font-medium text-rose-300 sm:text-lg">
              {t.rejected}
            </p>
          )}
        </section>

        {/* Right: Incoming Holds + Update History */}
        <div className="flex flex-col gap-5">
          {(snap.incoming ?? []).length > 0 && (
            <section
              className="lantern-card relative flex flex-col gap-3 overflow-hidden rounded-3xl border-emerald-500/50 bg-gradient-to-br from-emerald-950/60 via-card/90 to-card p-5 shadow-[0_0_30px_-10px_rgba(16,185,129,0.45)]"
              data-testid="incoming"
            >
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent" />
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                  <Users className="size-4.5" aria-hidden />
                </span>
                <h2 className="text-lg font-bold tracking-tight text-white">{t.incoming}</h2>
              </div>
              <div className="flex flex-col gap-2.5">
                {snap.incoming!.map((h) => (
                  <div
                    key={h.holdId}
                    data-hold={h.holdId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 p-3"
                  >
                    <span className="text-base font-medium text-zinc-100 sm:text-lg">
                      {t.incomingRow(h.beds, t[h.groupType], Math.max(0, Math.ceil((Date.parse(h.expiresAt) - serverNow) / 60000)))}
                    </span>
                    <Button className="h-12 shrink-0 bg-emerald-500 px-4 text-base font-bold text-black hover:bg-emerald-400 sm:text-lg" disabled={arriving !== null || fromCache} onClick={() => void arrive(h)}>
                      {t.arrived}
                    </Button>
                  </div>
                ))}
              </div>
              {arriveError && (
                <p role="alert" className="text-base text-amber-300">
                  {t.needOnline}
                </p>
              )}
            </section>
          )}

          <section className="lantern-card flex flex-col gap-3 rounded-3xl p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] text-zinc-300">
                <History className="size-4.5" aria-hidden />
              </span>
              <h2 className="text-lg font-bold tracking-tight">{t.history}</h2>
            </div>

            <ul className="flex flex-col divide-y divide-white/[0.07]">
              {snap.updates.map((u) => (
                <li key={u.at} className={`flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm sm:text-base ${u.superseded ? "text-muted-foreground opacity-65" : ""}`}>
                  <span className="font-mono text-xs text-muted-foreground sm:text-sm">{time(u.at)}</span>
                  <span className="font-semibold tabular-nums">
                    {u.freeBeds} · {t[u.openState]}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-xs text-zinc-300">
                    {u.superseded ? t.superseded : u.source === "arrival" ? t.byArrival : u.byMe ? t.byYou : u.byRole === "coordinator" ? t.byCoordinator : t.caretaker}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
