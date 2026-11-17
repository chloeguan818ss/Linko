/**
 * Who may use Linko. Pure (no server imports) so the proxy, routes and tests share it.
 *
 * ALLOWED_EMAILS: comma-separated emails; an entry starting with "@" allows a whole
 * domain (e.g. "@linko.test" for local tests). ADMIN_EMAILS are always allowed.
 * If ALLOWED_EMAILS is empty: in production nobody but admins is allowed (fail
 * closed); in development and tests everyone is allowed.
 */
export function parseEmailList(list: string | undefined): string[] {
  return (list ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isAllowedEmail(
  email: string | null | undefined,
  env: { allowed?: string; admins?: string; nodeEnv?: string } = {
    allowed: process.env.ALLOWED_EMAILS,
    admins: process.env.ADMIN_EMAILS,
    nodeEnv: process.env.NODE_ENV,
  },
): boolean {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  if (parseEmailList(env.admins).includes(e)) return true;
  const allowed = parseEmailList(env.allowed);
  if (allowed.length === 0) return env.nodeEnv !== "production";
  return allowed.some((entry) => (entry.startsWith("@") ? e.endsWith(entry) : e === entry));
}
