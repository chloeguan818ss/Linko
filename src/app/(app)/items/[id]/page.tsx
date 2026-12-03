import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ItemDetail } from "./item-detail";

export const metadata = { title: "Save · Linko" };

const COLUMNS =
  "id, source_app, source_url, resolved_url, title, caption, image_url, author_name, user_note, summary, category, subcategory, category_confirmed, place_name, google_place_id, location_confirmed, effective_status, effective_error, plan_status, saved_at";

export default async function ItemPage({ params }: PageProps<"/items/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  // RLS: another member's save is simply not found.
  const { data: item } = await supabase.from("saved_items_view").select(COLUMNS).eq("id", id).maybeSingle();
  if (!item) notFound();
  const { data: places } = await supabase
    .from("item_places")
    .select("id, name, activity, when_text, google_place_id, location_confirmed")
    .eq("saved_item_id", id)
    .order("position")
    .order("created_at");
  return <ItemDetail key={item.id} item={item} places={places ?? []} />;
}
