"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiStatus } from "@/components/api-status";
import { LangToggle } from "@/components/lang-toggle";
import { Button } from "@/components/ui/button";
import { getMe } from "@/lib/api";
import { AuthError, signIn } from "@/lib/auth";
import { useT } from "@/lib/i18n";

const field = "h-14 w-full rounded-lg border border-input bg-transparent px-4 text-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export default function SignInPage() {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"wrongCredentials" | "offline" | "unknownError" | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await signIn(String(form.get("username")), String(form.get("password")));
      const me = await getMe();
      router.replace(`/${me.role}`);
    } catch (err) {
      const code = err instanceof AuthError ? err.code : "unknown";
      setError(code === "wrong_credentials" ? "wrongCredentials" : code === "offline" ? "offline" : "unknownError");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xl font-semibold">Lantern</span>
        <LangToggle />
      </div>
      <h1 className="text-3xl font-semibold">{t.signInTitle}</h1>
      {/* method="post": if tapped before the page script loads, the browser must never put the password in the URL. */}
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-2 text-lg">
          {t.username}
          <input name="username" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={field} />
        </label>
        <label className="flex flex-col gap-2 text-lg">
          {t.password}
          <input name="password" type="password" required autoComplete="current-password" className={field} />
        </label>
        {error && (
          <p role="alert" className="text-lg text-destructive">
            {t[error]}
          </p>
        )}
        <Button type="submit" disabled={busy} className="h-14 w-full text-lg">
          {busy ? t.signingIn : t.signIn}
        </Button>
      </form>
      <footer className="mt-auto flex flex-col gap-1 text-sm text-muted-foreground">
        <p>{t.notOfficial}</p>
        <ApiStatus />
      </footer>
    </main>
  );
}
