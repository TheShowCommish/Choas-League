"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/app/auth-shell";
import { PasswordInput } from "@/app/password-input";

/**
 * Set a new password.
 *
 * Reached from a recovery link, which /auth/confirm has already turned
 * into a session before redirecting here -- so this page just needs that
 * session to call updateUser. No session means the link was never
 * followed, or has expired or been used, and the page says so and points
 * back to Forgot password rather than failing silently.
 */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setReady(true);
    });
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }

    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    setDone(true);
    // A full refresh so the middleware sees the signed-in session.
    setTimeout(() => {
      router.replace("/leagues");
      router.refresh();
    }, 1200);
  }

  return (
    <AuthShell>
      <div className="card card-spine space-y-4">
        <span className="eyebrow">Set a new password</span>

        {!ready ? (
          <p className="muted">Loading...</p>
        ) : done ? (
          <p className="ok-box">Password updated. Taking you in...</p>
        ) : !hasSession ? (
          <>
            <p className="muted">
              This reset link has expired or already been used. Ask for a
              fresh one.
            </p>
            <Link href="/forgot-password" className="btn btn-primary w-full">
              Get a new link
            </Link>
          </>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="password">
                New password
              </label>
              <PasswordInput
                id="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={setPassword}
              />
              <p className="muted mt-1 text-xs">At least 8 characters.</p>
            </div>

            <div>
              <label className="label" htmlFor="confirm">
                Confirm new password
              </label>
              <PasswordInput
                id="confirm"
                autoComplete="new-password"
                minLength={8}
                value={confirm}
                onChange={setConfirm}
              />
            </div>

            {error && <p className="error-box">{error}</p>}

            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? "Saving..." : "Save new password"}
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
