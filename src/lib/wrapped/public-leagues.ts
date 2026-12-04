/**
 * Which leagues' season recap ("Wrapped") may be seen without signing in.
 *
 * The recap route lives OUTSIDE /l/[leagueId] (which RLS and membership
 * gate), so by itself it would hand any league's data to anyone with the
 * id. That is deliberately not allowed: a recap is public only when its
 * league id is listed here. Everyone else's recap still works, but only
 * for a signed-in member (the loader falls back to the normal
 * membership check).
 *
 * "The Show" (10f6b4dd…) is public this year by the commissioner's
 * request -- the whole point is to share it with the league without
 * making anyone log in.
 *
 * A per-league commissioner toggle would be the real home for this, but
 * that is a stored column (a migration); until then this hard allowlist
 * keeps the blast radius to exactly the leagues named here.
 */
export const PUBLIC_RECAP_LEAGUE_IDS: ReadonlySet<string> = new Set([
  "10f6b4dd-cc0a-4833-bcb0-2427dc48c06a", // The Show (ESPN 1621586), 2026
]);

/** Whether this league's recap may be shown to a signed-out visitor. */
export function isPublicRecap(leagueId: string): boolean {
  return PUBLIC_RECAP_LEAGUE_IDS.has(leagueId);
}
