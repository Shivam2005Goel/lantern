"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LanternLogo } from "@/components/lantern-logo";
import { getMe, SignedOutError } from "@/lib/api";
import { hasSession } from "@/lib/auth";
import { useT } from "@/lib/i18n";

/** Sends a signed-in user to their role's page, everyone else to sign-in (spec 02). */
export default function Home() {
  const router = useRouter();
  const t = useT();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!hasSession()) {
      router.replace("/sign-in");
      return;
    }
    getMe()
      // A full navigation, not router.replace: it goes through the service worker, so it works offline (spec 03).
      .then((me) => window.location.replace(`/${me.role}`))
      .catch((e) => (e instanceof SignedOutError ? router.replace("/sign-in") : setOffline(true)));
  }, [router]);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 p-6">
      <div className="relative flex items-center justify-center">
        <div aria-hidden className="absolute size-28 rounded-full bg-amber-500/20 blur-2xl animate-pulse" />
        <LanternLogo size={64} />
      </div>
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="text-xl font-bold tracking-tight">Lantern</span>
        <p role="status" className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-sm text-muted-foreground">
          {offline ? t.offline : t.loading}
        </p>
      </div>
    </main>
  );
}
