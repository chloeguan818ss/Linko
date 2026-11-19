import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SetupSteps } from "./setup-steps";

export const metadata = { title: "Set up · Linko" };

export default async function SetupPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("capture_code_created_at")
    .eq("id", data.user.id)
    .maybeSingle();

  return (
    <SetupSteps
      codeCreatedAt={profile?.capture_code_created_at ?? null}
      shortcutUrl={process.env.NEXT_PUBLIC_SHORTCUT_URL || null}
      serverNow={new Date().toISOString()}
    />
  );
}
