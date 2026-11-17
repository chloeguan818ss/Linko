/**
 * Paths reachable without a session. Everything else redirects to /login.
 * /api/cron/* checks its own secret (CRON_SECRET) instead of a session.
 * The web app manifest is fetched by the browser without a session (Add to Home Screen).
 */
export const PUBLIC_PATHS = ["/login", "/auth/callback", "/api/capture", "/api/health", "/api/cron", "/manifest.webmanifest", "/invite-only"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
