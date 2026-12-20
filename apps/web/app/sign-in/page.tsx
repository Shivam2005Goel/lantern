"use client";

import { Clock, Eye, EyeOff, Lock, Navigation, PhoneCall, Radio, ShieldCheck, Sparkles, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiStatus } from "@/components/api-status";
import { DemoSandbox } from "@/components/demo-sandbox";
import { LangToggle } from "@/components/lang-toggle";
import { LanternLogo } from "@/components/lantern-logo";
import { Button } from "@/components/ui/button";
import { getMe } from "@/lib/api";
import { AuthError, signIn } from "@/lib/auth";
import { useT } from "@/lib/i18n";

const field =
  "h-13 w-full rounded-xl border border-white/12 bg-white/[0.04] pl-11 pr-4 text-base text-foreground outline-none transition-all placeholder:text-muted-foreground/50 focus:border-amber-400/60 focus:bg-white/[0.06] focus:ring-3 focus:ring-amber-400/20";

export default function SignInPage() {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [error, setError] = useState<"wrongCredentials" | "offline" | "unknownError" | null>(null);

  if (demoOpen) {
    return <DemoSandbox onBack={() => setDemoOpen(false)} />;
  }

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

  const features = [
    { icon: Radio, title: t.featureLiveTitle, desc: t.featureLiveDesc, tone: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" },
    { icon: Clock, title: t.featureHoldTitle, desc: t.featureHoldDesc, tone: "text-amber-400 bg-amber-500/10 border-amber-500/20" },
    { icon: Navigation, title: t.featurePatrolTitle, desc: t.featurePatrolDesc, tone: "text-sky-400 bg-sky-500/10 border-sky-500/20" },
  ];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 lg:py-10">
      <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
        {/* Laptop Hero Showcase */}
        <section className="hidden flex-col gap-7 lg:flex">
          <div className="flex items-center gap-3">
            <LanternLogo size={46} />
            <div className="flex flex-col">
              <span className="text-2xl font-bold tracking-tight text-foreground">Lantern</span>
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-amber-400/90">Delhi Night Shelter Network</span>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <h1 className="text-4xl font-bold leading-[1.12] tracking-tight text-white xl:text-5xl">
              {t.heroTagline}
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              {t.heroSub}
            </p>
          </div>

          <div className="grid gap-3">
            {features.map(({ icon: Icon, title, desc, tone }) => (
              <div key={title} className="lantern-card flex items-center gap-4 rounded-2xl p-4">
                <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl border ${tone}`}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{title}</p>
                  <p className="text-sm text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {[t.caretaker, t.volunteer, t.coordinator].map((roleLabel) => (
              <span key={roleLabel} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-300">
                {roleLabel}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <ShieldCheck className="size-3.5" aria-hidden />
              {t.privacyBadge}
            </span>
          </div>
        </section>

        {/* Sign-in Card (primary focus on both laptop right column and mobile) */}
        <section className="lantern-card relative mx-auto flex w-full max-w-md flex-col gap-6 overflow-hidden rounded-3xl p-6 sm:p-8">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/60 to-transparent" />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 lg:hidden">
              <LanternLogo size={36} />
              <span className="text-xl font-bold tracking-tight">Lantern</span>
            </div>
            <div className="hidden items-center gap-2 lg:flex">
              <span className="size-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" aria-hidden />
              <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">ap-south-1</span>
            </div>
            <LangToggle />
          </div>

          <div className="flex flex-col gap-1.5">
            <h1 className="text-3xl font-bold tracking-tight">{t.signInTitle}</h1>
            <p className="text-sm text-muted-foreground lg:hidden">{t.heroTagline}</p>
          </div>

          {/* method="post": if tapped before the page script loads, the browser must never put the password in the URL. */}
          <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-sm font-medium text-zinc-300">
              <span>{t.username}</span>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  name="username"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className={field}
                />
              </div>
            </label>

            <label className="flex flex-col gap-2 text-sm font-medium text-zinc-300">
              <span>{t.password}</span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  name="password"
                  type={showPw ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  className={`${field} pr-12`}
                />
                <button
                  type="button"
                  aria-label={showPw ? t.hidePassword : t.showPassword}
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2 top-1/2 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
                >
                  {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              </div>
            </label>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-base font-medium text-rose-300">
                {t[error]}
              </p>
            )}

            <Button type="submit" disabled={busy} className="lantern-glow-btn mt-1 h-13 w-full text-lg font-semibold">
              {busy ? t.signingIn : t.signIn}
            </Button>
          </form>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setDemoOpen(true)}
              className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-center text-sm font-semibold text-amber-200 transition-colors hover:border-amber-400/55 hover:bg-amber-400/15"
            >
              <Sparkles className="size-4 shrink-0 text-amber-300" aria-hidden />
              <span>{t.tryDemo}</span>
            </button>
            <a
              href="tel:112"
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-center text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400/50 hover:bg-rose-500/20 sm:text-sm"
            >
              <PhoneCall className="size-4 shrink-0 text-rose-400" aria-hidden />
              <span>{t.emergency}</span>
            </a>
          </div>

          <footer className="mt-2 flex flex-col gap-2.5 border-t border-white/[0.08] pt-4 text-xs text-muted-foreground">
            <p className="leading-relaxed">{t.notOfficial}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ApiStatus />
              <span className="inline-flex items-center gap-1 text-emerald-400/90 lg:hidden">
                <ShieldCheck className="size-3.5" aria-hidden />
                {t.privacyBadge}
              </span>
            </div>
          </footer>
        </section>
      </div>
    </main>
  );
}
