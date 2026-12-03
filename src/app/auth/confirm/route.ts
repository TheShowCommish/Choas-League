import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Lands an auth link and turns it into a session, then sends the visitor
 * on to `next`.
 *
 * Two shapes arrive here. A PKCE `?code=` is the ordinary email flow:
 * this same browser set the verifier cookie when it asked for the link,
 * so exchangeCodeForSession can complete it. A `?token_hash=&type=` is a
 * link minted out of band -- a password-recovery link an admin generated
 * -- which has no verifier, so verifyOtp redeems it directly. Either way
 * the session cookie is set on the redirect, so the page we land on is
 * already signed in. A bad or expired link goes back to /login with a
 * reason rather than a blank screen.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next") || "/leagues";

  const back = (message: string) =>
    NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(message)}`, url.origin),
    );

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return back(error.message);
    return NextResponse.redirect(new URL(next, url.origin));
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) return back(error.message);
    return NextResponse.redirect(new URL(next, url.origin));
  }

  return back("That link is missing its token. Request a new one.");
}
