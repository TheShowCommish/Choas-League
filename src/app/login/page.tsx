"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Wordmark, ChaosMark } from "@/app/wordmark";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/leagues";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    // A full refresh so the middleware picks up the new session cookie.
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="card card-spine space-y-4">
      <span className="eyebrow">Sign in</span>
      <div>
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          className="input"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {error && <p className="error-box">{error}</p>}

      <button className="btn btn-primary w-full" disabled={busy}>
        {busy ? "Signing in..." : "Sign in"}
      </button>

      <p className="muted text-center">
        No account?{" "}
        <Link href="/signup" className="font-medium text-accent hover:underline">
          Sign up
        </Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="relative grid min-h-dvh grid-rows-[auto_1fr] md:grid-cols-2 md:grid-rows-1">
      {/* Brand side — the broadcast open. */}
      <section className="field-grid relative flex flex-col justify-between overflow-hidden border-b border-border px-6 py-8 md:border-r md:border-b-0 md:px-10 md:py-12">
        {/* An oversized, ghosted mark bleeding off the corner — texture, not UI. */}
        <ChaosMark
          size={360}
          className="pointer-events-none absolute -right-20 -bottom-24 -z-10 rotate-6 opacity-[0.06] md:opacity-[0.08]"
        />

        <Wordmark markSize={36} className="[&_span]:text-xl" />

        <div className="my-8 md:my-0">
          <span className="eyebrow mb-4">Fantasy football, unfiltered</span>
          <h1 className="font-display text-4xl leading-[0.95] font-bold tracking-tight text-foreground md:text-6xl">
            EVERY STAT
            <br />
            IN THE BOX
            <br />
            SCORE{" "}
            <span className="text-accent text-glow">COUNTS.</span>
          </h1>
          <p className="muted mt-5 max-w-sm text-base">
            Deep box-score scoring, live matchups, and your franchise painted
            in its own colors. Sign in to run your team.
          </p>
        </div>

        <div className="hidden flex-wrap gap-2 md:flex">
          {["Box-score scoring", "Live matchups", "Your colors"].map((t) => (
            <span key={t} className="pill">
              {t}
            </span>
          ))}
        </div>
      </section>

      {/* Form side. */}
      <section className="flex items-center justify-center px-6 py-10 md:px-10">
        <div className="w-full max-w-sm">
          <Suspense fallback={<div className="card">Loading...</div>}>
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
