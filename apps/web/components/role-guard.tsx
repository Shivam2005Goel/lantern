"use client";

import { Loader2, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LangToggle } from "@/components/lang-toggle";
import { LanternLogo } from "@/components/lantern-logo";
import { RedLightToggle } from "@/components/red-light-toggle";
import { Button } from "@/components/ui/button";
import { BUSY_EVENT, getMe, NoAccessError, signOut, SignedOutError, type Me, type Role } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { clearPending, readPending } from "@/lib/queue";

const ROLE_BADGE: Record<Role, string> = {
  caretaker: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  volunteer: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  coordinator: "border-amber-400/30 bg-amber-400/10 text-amber-300",
};

/** Convenience only: the API enforces roles (spec 02). Sends users to sign-in or to their own role's page. */
export function RoleGuard({ role, children }: { role: Role; children: (me: Me) => ReactNode }) {
  const router = useRouter();
  const t = useT();
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState<"no_access" | "offline" | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  useEffect(() => {
    const on = (e: Event) => setBusy((e as CustomEvent<boolean>).detail);
    window.addEventListener(BUSY_EVENT, on);
    return () => window.removeEventListener(BUSY_EVENT, on);
  }, []);

  useEffect(() => {
    let live = true;
    getMe()
      .then((m) => {
        if (!live) return;
        if (m.role !== role) router.replace(`/${m.role}`);
        else setMe(m);
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof SignedOutError) router.replace("/sign-in");
        else setProblem(e instanceof NoAccessError ? "no_access" : "offline");
      });
    return () => {
      live = false;
    };
  }, [role, router]);

  async function onSignOut() {
    // Spec 03: an unsent caretaker update is discarded only after asking.
    if (readPending()) {
      if (!window.confirm(t.signOutUnsent)) return;
      clearPending();
    }
    await signOut();
    router.replace("/sign-in");
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060911]/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <LanternLogo size={34} />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-lg font-bold tracking-tight">Lantern</span>
              <span className="hidden text-muted-foreground sm:inline" aria-hidden>
                ·
              </span>
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold sm:text-sm ${ROLE_BADGE[role]}`}>
                {t[role]}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-medium md:inline-flex ${
                online
                  ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-400/35 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span aria-hidden className={`size-1.5 rounded-full ${online ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
              {online ? t.liveSync : t.offlineBadge}
            </span>
            <RedLightToggle />
            <LangToggle />
            {(me || problem === "no_access") && (
              <Button variant="outline" className="min-h-11 gap-2 px-3.5 text-sm sm:text-base" onClick={onSignOut}>
                <LogOut className="size-4 text-muted-foreground" aria-hidden />
                <span>{t.signOut}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-3 py-4 sm:px-6 sm:py-6">
        {busy && (
          <p
            role="status"
            data-testid="busy"
            className="flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-200 backdrop-blur-md"
          >
            <Loader2 className="size-4 shrink-0 animate-spin text-amber-400" aria-hidden />
            <span>{t.busy}</span>
          </p>
        )}
        {me ? (
          children(me)
        ) : (
          <div className="lantern-card mx-auto my-auto flex w-full max-w-md flex-col items-center gap-3 rounded-3xl p-8 text-center">
            {!problem && <Loader2 className="size-7 animate-spin text-amber-400" aria-hidden />}
            <p role="status" className="text-base text-muted-foreground">
              {problem === "no_access" ? t.noAccess : problem === "offline" ? t.offline : t.loading}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
