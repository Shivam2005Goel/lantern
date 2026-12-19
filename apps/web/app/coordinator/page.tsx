"use client";

import { AlertsFeed } from "@/components/alerts-feed";
import { ColdBanner } from "@/components/cold-banner";
import { NetworkBoard } from "@/components/network-board";
import { RoleGuard } from "@/components/role-guard";

export default function CoordinatorPage() {
  return (
    <RoleGuard role="coordinator">
      {(me) => (
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
          <h1 className="text-2xl font-semibold">{me.name}</h1>
          <ColdBanner role="coordinator" />
          <NetworkBoard>
            <AlertsFeed />
          </NetworkBoard>
        </div>
      )}
    </RoleGuard>
  );
}
