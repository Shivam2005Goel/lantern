"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
    <main className="flex flex-1 items-center justify-center p-6">
      <p role="status">{offline ? t.offline : t.loading}</p>
    </main>
  );
}
