"use client";

import { Shield } from "lucide-react";
import { AlertsFeed } from "@/components/alerts-feed";
import { ColdBanner } from "@/components/cold-banner";
import { NetworkBoard } from "@/components/network-board";
import { RoleGuard } from "@/components/role-guard";

export default function CoordinatorPage() {
  return (
    <RoleGuard role="coordinator">
      {(me) => (
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/10 text-amber-300">
                <Shield className="size-5" aria-hidden />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{me.name}</h1>
                <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Delhi Shelter Command</p>
              </div>
            </div>
          </div>
          <ColdBanner role="coordinator" />
          <NetworkBoard>
            <AlertsFeed />
          </NetworkBoard>
        </div>
      )}
    </RoleGuard>
  );
}
