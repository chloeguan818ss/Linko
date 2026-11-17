/** Paths reachable without a session. Everything else redirects to /login. */
export const PUBLIC_PATHS = ["/login", "/auth/callback", "/api/capture", "/api/health"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
