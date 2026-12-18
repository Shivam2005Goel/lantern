"use client";

import { RoleGuard } from "@/components/role-guard";
import { useT } from "@/lib/i18n";

export default function CaretakerPage() {
  const t = useT();
  return (
    <RoleGuard role="caretaker">
      {(me) => (
        <>
          <h1 className="text-2xl font-semibold">{me.name}</h1>
          <p className="text-lg">
            {t.shelter}: {me.shelterId}
          </p>
          <p className="text-muted-foreground">{t.comingSoon}</p>
        </>
      )}
    </RoleGuard>
  );
}
