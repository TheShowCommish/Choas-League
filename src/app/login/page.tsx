"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/app/auth-shell";
import { PasswordInput } from "@/app/password-input";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/leagues";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Seeded from ?error= so a bounced auth link (expired reset, say) says
  // why, right here on the sign-in form.
  const [error, setError] = useState<string | null>(params.get("error"));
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
        <PasswordInput
          id="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        <div className="mt-1 text-right">
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-muted hover:text-accent"
          >
            Forgot password?
          </Link>
        </div>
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
    <AuthShell>
      <Suspense fallback={<div className="card">Loading...</div>}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
