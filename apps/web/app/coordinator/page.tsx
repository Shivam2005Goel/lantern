"use client";

import { AlertsFeed } from "@/components/alerts-feed";
import { ColdBanner } from "@/components/cold-banner";
import { RoleGuard } from "@/components/role-guard";
import { useT } from "@/lib/i18n";

export default function CoordinatorPage() {
  const t = useT();
  return (
    <RoleGuard role="coordinator">
      {(me) => (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <h1 className="text-2xl font-semibold">{me.name}</h1>
          <ColdBanner role="coordinator" />
          <AlertsFeed />
          <p className="text-muted-foreground">{t.comingSoon}</p>
        </div>
      )}
    </RoleGuard>
  );
}
