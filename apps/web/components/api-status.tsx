"use client";

import { useEffect, useState } from "react";

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

export function ApiStatus() {
  const [state, setState] = useState<"checking" | "ok" | "error">(apiUrl ? "checking" : "error");
  const [status, setStatus] = useState(apiUrl ? "Checking API…" : "API URL not set");

  useEffect(() => {
    if (!apiUrl) return;
    fetch(`${apiUrl}/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((body: { region: string }) => {
        setState("ok");
        setStatus(`API OK · ${body.region}`);
      })
      .catch(() => {
        setState("error");
        setStatus("API unreachable");
      });
  }, []);

  const dot =
    state === "ok"
      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
      : state === "checking"
        ? "bg-amber-400 animate-pulse"
        : "bg-rose-400";

  return (
    <p role="status" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-muted-foreground">
      <span aria-hidden className={`size-2 rounded-full ${dot}`} />
      <span className="font-mono">{status}</span>
    </p>
  );
}
