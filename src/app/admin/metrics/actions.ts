"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function resolveBugReport(formData: FormData) {
  if (!(await getAdmin())) notFound();
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await createAdminClient().from("bug_reports").update({ resolved_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/metrics");
}
