/**
 * Paths the proxy lets through without a signed-in session.
 *
 * /api/cron is here because GitHub Actions calls it with no cookie. Those
 * routes are not open: every one goes through runJob, which demands
 * `Authorization: Bearer $CRON_SECRET`. Redirecting them to /login made
 * curl see a 307, which it does not count as a failure, so the scheduled
 * jobs reported success without ever running.
 */
export const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/auth",
  "/api/cron",
  // Season recaps ("Wrapped"). The proxy lets them through so a signed-out
  // visitor can open a public league's recap; the recap loader still gates
  // every non-public league behind the normal membership check, so this
  // opens nothing that isn't on the public allowlist.
  "/wrapped",
];

/** Whether `pathname` is one of PUBLIC_PATHS or beneath one. */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}
