"use client";

import { useEffect, useState } from "react";

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

export function ApiStatus() {
  const [status, setStatus] = useState(apiUrl ? "Checking API…" : "API URL not set");

  useEffect(() => {
    if (!apiUrl) return;
    fetch(`${apiUrl}/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((body: { region: string }) => setStatus(`API OK · ${body.region}`))
      .catch(() => setStatus("API unreachable"));
  }, []);

  return (
    <p role="status" className="text-sm text-muted-foreground">
      {status}
    </p>
  );
}
