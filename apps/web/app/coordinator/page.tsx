"use client";

import { RoleGuard } from "@/components/role-guard";
import { useT } from "@/lib/i18n";

export default function CoordinatorPage() {
  const t = useT();
  return (
    <RoleGuard role="coordinator">
      {(me) => (
        <>
          <h1 className="text-2xl font-semibold">{me.name}</h1>
          <p className="text-muted-foreground">{t.comingSoon}</p>
        </>
      )}
    </RoleGuard>
  );
}
