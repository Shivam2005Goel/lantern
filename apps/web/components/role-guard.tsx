"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LangToggle } from "@/components/lang-toggle";
import { BUSY_EVENT, getMe, NoAccessError, signOut, SignedOutError, type Me, type Role } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { clearPending, readPending } from "@/lib/queue";

/** Convenience only: the API enforces roles (spec 02). Sends users to sign-in or to their own role's page. */
export function RoleGuard({ role, children }: { role: Role; children: (me: Me) => ReactNode }) {
  const router = useRouter();
  const t = useT();
  const [me, setMe] = useState<Me | null>(null);
  const [problem, setProblem] = useState<"no_access" | "offline" | null>(null);

  const [busy, setBusy] = useState(false);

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
      <header className="flex items-center justify-between gap-2 border-b border-border p-3">
        <span className="text-lg font-semibold">Lantern · {t[role]}</span>
        <div className="flex gap-2">
          <LangToggle />
          {(me || problem === "no_access") && (
            <Button variant="outline" className="min-h-12 px-4 text-base" onClick={onSignOut}>
              {t.signOut}
            </Button>
          )}
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-4 p-4">
        {busy && (
          <p role="status" data-testid="busy" className="rounded-lg border border-amber-400 p-3 text-amber-300">
            {t.busy}
          </p>
        )}
        {me ? children(me) : <p role="status">{problem === "no_access" ? t.noAccess : problem === "offline" ? t.offline : t.loading}</p>}
      </main>
    </div>
  );
}
