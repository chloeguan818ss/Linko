import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "./sign-out-button";

export default async function Home() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, capture_code_hash")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile?.capture_code_hash) redirect("/setup");

  return (
    <main className="mx-auto w-full max-w-md px-4 pt-8">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Linko</h1>
        <SignOutButton />
      </header>
      <p className="mt-2 text-neutral-500">Hi {profile.display_name ?? "there"}. Recent Saves will appear here.</p>
      <Link href="/setup" className="mt-6 inline-block text-sm underline underline-offset-2">
        Setup and capture code
      </Link>
    </main>
  );
}
