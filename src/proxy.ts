import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAllowedEmail } from "@/lib/access";
import type { Database } from "@/lib/database.types";
import { isPublicPath } from "@/lib/supabase/public-paths";

// Refreshes the Supabase session cookie on every request and sends signed-out
// visitors to /login. Public paths: see src/lib/supabase/public-paths.ts.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    // Not configured yet (see MISSING.md): public pages still work, others fail closed.
    if (isPublicPath(request.nextUrl.pathname)) return response;
    return new NextResponse("Supabase is not configured. See .env.example.", { status: 503 });
  }

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Do not run code between createServerClient and getClaims (session refresh).
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  // Invite-only: a signed-in account that is not on ALLOWED_EMAILS is signed out.
  if (signedIn && !isAllowedEmail(data?.claims?.email as string | undefined) && pathname !== "/invite-only") {
    await supabase.auth.signOut();
    const target = pathname.startsWith("/api/")
      ? NextResponse.json({ ok: false, error: "Linko is invite-only" }, { status: 403 })
      : NextResponse.redirect(new URL("/invite-only", request.url));
    for (const c of response.cookies.getAll()) target.cookies.set(c);
    return target;
  }

  if (!signedIn && !isPublicPath(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });
    }
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    return NextResponse.redirect(login);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
