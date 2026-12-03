"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/app/auth-shell";

/**
 * Ask for a password-reset link.
 *
 * Sends the Supabase recovery email, pointed at /auth/confirm so the link
 * lands back in the app with a session and goes on to /reset-password.
 * The confirmation is deliberately the same whether or not the address
 * has an account, so the form never reveals who is registered.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(
        "/reset-password",
      )}`,
    });

    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    setSent(true);
    setBusy(false);
  }

  return (
    <AuthShell>
      <div className="card card-spine space-y-4">
        <span className="eyebrow">Reset password</span>

        {sent ? (
          <>
            <p className="ok-box">
              If that email has an account, a reset link is on its way. The
              link opens straight into a page where you set a new password.
            </p>
            <Link href="/login" className="btn w-full">
              Back to sign in
            </Link>
          </>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <p className="muted">
              Enter your email and we&rsquo;ll send a link to set a new
              password.
            </p>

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

            {error && <p className="error-box">{error}</p>}

            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? "Sending..." : "Send reset link"}
            </button>

            <p className="muted text-center">
              Remembered it?{" "}
              <Link
                href="/login"
                className="font-medium text-accent hover:underline"
              >
                Sign in
              </Link>
            </p>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
