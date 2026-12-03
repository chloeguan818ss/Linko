/**
 * 12 realistic saves for local development, screenshots and the e2e test:
 * 6 places (3 with a confirmed location, 3 without), 4 learn, 1 other, 1 needs input.
 * Places are in San Diego. Business names are made up; place IDs start with
 * "seed-" (they are not Google IDs, so live Google details are not available
 * for them). Every seeded row has a post_id starting with "seed-".
 */
import type { Database } from "../src/lib/database.types";

type Insert = Database["public"]["Tables"]["saved_items"]["Insert"];

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const SEED_PREFIX = "seed-";

export function seedItems(userId: string, now = Date.now()): Insert[] {
  const at = (ms: number) => new Date(now - ms).toISOString();
  const base = (n: number, savedAgo: number): Partial<Insert> => ({
    user_id: userId,
    saved_at: at(savedAgo),
    ready_at: at(savedAgo - (12 + n * 4) * 1000), // ready 16 to 60 seconds after saving
    capture_status: "ready",
    post_id: `${SEED_PREFIX}${String(n).padStart(2, "0")}`,
  });
  const ig = (code: string) => ({ source_app: "instagram", source_url: `https://www.instagram.com/p/${code}/`, resolved_url: `https://www.instagram.com/p/${code}/` });
  const tt = (handle: string, id: string) => ({ source_app: "tiktok", source_url: `https://www.tiktok.com/@${handle}/video/${id}`, resolved_url: `https://www.tiktok.com/@${handle}/video/${id}` });

  const items: Insert[] = [
    {
      ...base(1, 25 * MIN), ...ig("SeedPuffs01"),
      title: "The cream puffs everyone in Convoy is lining up for",
      caption: "Crackly choux, vanilla bean custard, open till 9pm 🥐 #sandiegoeats #creampuffs",
      image_url: "/seed/cream-puffs.svg", author_name: "SD Sweet Tooth", author_handle: "sdsweettooth",
      category: "place", ai_category: "place", subcategory: "food", topic: "cream puffs",
      summary: "Bakery on Convoy St known for crackly cream puffs",
      search_keywords: ["cream puffs", "bakery", "choux", "dessert", "convoy", "kearny mesa"],
      ai_confidence: 0.93, place_name: "Puff Theory Bakery", location_hint: "Convoy, San Diego",
      google_place_id: "seed-place-puff-theory", latitude: 32.8253, longitude: -117.1556,
      place_fetched_at: at(25 * MIN), location_confirmed: true, needs_others: false,
    } as Insert,
    {
      ...base(2, 3 * HOUR), ...tt("tacotuesdaysd", "7701000000000000002"),
      title: "TikTok by Taco Tuesday SD", caption: null,
      image_url: "/seed/tacos.svg", author_name: "Taco Tuesday SD", author_handle: "tacotuesdaysd",
      category: "place", ai_category: "place", subcategory: "food", topic: "fish tacos",
      summary: "Beer-battered fish tacos at a tiny Ocean Beach stand",
      search_keywords: ["fish tacos", "tacos", "ocean beach", "mexican food", "cheap eats"],
      ai_confidence: 0.81, place_name: "Baja Wave Tacos", location_hint: "Ocean Beach",
      google_place_id: "seed-place-baja-wave", latitude: 32.7475, longitude: -117.2509,
      place_fetched_at: at(3 * HOUR), location_confirmed: true, needs_others: true,
      user_note: "Go on a weekday, the line is long on Saturdays",
    } as Insert,
    {
      ...base(3, 2 * DAY), ...ig("SeedCliffs3"),
      title: "Golden hour at Sunset Cliffs never misses",
      caption: "Best spot is just south of the arch. Bring a jacket, it gets windy.",
      image_url: "/seed/cliffs.svg", author_name: "Coastal Walks", author_handle: "coastalwalks",
      category: "place", ai_category: "place", subcategory: "outdoors", topic: "sunset walk",
      summary: "Cliffside sunset walk in Point Loma",
      search_keywords: ["sunset", "cliffs", "point loma", "walk", "ocean views"],
      ai_confidence: 0.95, place_name: "Sunset Cliffs Natural Park", location_hint: "Point Loma",
      google_place_id: "seed-place-sunset-cliffs", latitude: 32.7175, longitude: -117.2544,
      place_fetched_at: at(2 * DAY), location_confirmed: true, needs_others: false, plan_status: "scheduled",
    } as Insert,
    {
      ...base(4, 4 * DAY), ...ig("SeedMatcha4"),
      title: "Ceremonial matcha latte with oat milk",
      caption: "New cafe in North Park, quiet enough to work from",
      image_url: "/seed/matcha.svg", author_name: "North Park Daily", author_handle: "northparkdaily",
      category: "place", ai_category: "place", subcategory: "cafe", topic: "matcha latte",
      summary: "Quiet North Park cafe with a strong matcha latte",
      search_keywords: ["matcha", "matcha latte", "cafe", "north park", "work spot"],
      ai_confidence: 0.88, place_name: "Moss & Matcha", location_hint: "North Park",
      google_place_id: "seed-place-moss-matcha", latitude: 32.7479, longitude: -117.1297,
      place_fetched_at: at(4 * DAY), location_confirmed: false, needs_others: false,
    } as Insert,
    {
      ...base(5, 6 * DAY), ...tt("sdweekender", "7701000000000000005"),
      title: "TikTok by SD Weekender", caption: null,
      image_url: "https://p16-sign-va.tiktokcdn.com/expired-cover.jpeg", // expired link: shows the placeholder
      author_name: "SD Weekender", author_handle: "sdweekender",
      category: "place", ai_category: "place", subcategory: "shopping", topic: "public market",
      summary: "Food hall and maker stalls in an old naval base",
      search_keywords: ["market", "food hall", "liberty station", "shopping", "local makers"],
      ai_confidence: 0.77, place_name: "Liberty Station Public Market", location_hint: "Point Loma",
      location_confirmed: false, needs_others: true,
    } as Insert,
    {
      ...base(6, 9 * DAY), ...ig("SeedNight06"),
      title: "Night market this weekend!",
      caption: "Food trucks, live music and lanterns. Saturday 5 to 10pm.",
      image_url: "/seed/night-market.svg", author_name: "SD Events", author_handle: "sdevents",
      category: "place", ai_category: "other", subcategory: "event", topic: "night market",
      summary: "Weekend night market with food trucks and music",
      search_keywords: ["night market", "food trucks", "live music", "weekend", "event"],
      ai_confidence: 0.62, place_name: null, location_hint: "San Diego",
      category_confirmed: true, location_confirmed: false, needs_others: true,
    } as Insert,
    {
      ...base(7, 50 * MIN), ...tt("homecookjen", "7701000000000000007"),
      title: "TikTok by Home Cook Jen",
      caption: "Hainanese chicken rice the easy way: poach, ice bath, rice in the chicken fat.",
      image_url: "/seed/chicken-rice.svg", author_name: "Home Cook Jen", author_handle: "homecookjen",
      category: "learn", ai_category: "learn", subcategory: "recipe", topic: "chicken rice",
      summary: "Easy Hainanese chicken rice with ginger sauce",
      search_keywords: ["chicken rice", "hainanese", "recipe", "poached chicken", "ginger sauce"],
      ai_confidence: 0.96, needs_others: false,
    } as Insert,
    {
      ...base(8, 1 * DAY), ...ig("SeedSour08"),
      title: "Sourdough starter in 7 days",
      caption: "Day-by-day feeding schedule, flour ratios and how to tell it's ready.",
      image_url: "/seed/sourdough.svg", author_name: "Crumb Club", author_handle: "crumbclub",
      category: "learn", ai_category: "learn", subcategory: "tutorial", topic: "sourdough starter",
      summary: "Day-by-day guide to a sourdough starter",
      search_keywords: ["sourdough", "starter", "bread", "baking", "fermentation"],
      ai_confidence: 0.92, plan_status: "scheduled", needs_others: false,
    } as Insert,
    {
      ...base(9, 5 * DAY), ...ig("SeedBook009"),
      title: "Our November book club pick",
      caption: "A novel about two friends who make video games together over 30 years.",
      image_url: "/seed/book.svg", author_name: "Shelf Talk", author_handle: "shelftalk",
      category: "learn", ai_category: "learn", subcategory: "book_show", topic: "novel",
      summary: "Book club novel about friends making video games",
      search_keywords: ["book", "novel", "book club", "reading list", "video games"],
      ai_confidence: 0.84, needs_others: false,
    } as Insert,
    {
      ...base(10, 12 * DAY), ...tt("packlight", "7701000000000000010"),
      title: "TikTok by Pack Light",
      caption: "Roll, don't fold. Shoes at the bottom, cubes on top.",
      image_url: "/seed/packing.svg", author_name: "Pack Light", author_handle: "packlight",
      category: "learn", ai_category: "learn", subcategory: "tip", topic: "carry-on packing",
      summary: "How to fit a week into one carry-on",
      search_keywords: ["packing", "carry-on", "travel tips", "packing cubes", "luggage"],
      ai_confidence: 0.9, plan_status: "done", completed_at: at(2 * DAY), needs_others: false,
    } as Insert,
    {
      ...base(11, 7 * DAY), ...ig("SeedOutfit1"),
      title: "Three ways to wear one trench coat",
      caption: "Fall layering ideas 🍂",
      image_url: "/seed/outfit.svg", author_name: "Style Notes", author_handle: "stylenotes",
      category: "other", ai_category: "other", subcategory: "inspiration", topic: "fall outfits",
      summary: "Fall outfit ideas built around one trench coat",
      search_keywords: ["outfit", "trench coat", "fall style", "layering", "fashion"],
      ai_confidence: 0.86, needs_others: null,
    } as Insert,
    {
      ...base(12, 10 * MIN), ...tt("unknownuser", "7701000000000000012"),
      title: null, caption: null, image_url: null, author_name: null, author_handle: "unknownuser",
      capture_status: "needs_input", capture_error: "no preview data", ready_at: null,
    } as Insert,
  ];
  return items;
}

type PlaceInsert = Database["public"]["Tables"]["item_places"]["Insert"];
type SeededRow = Pick<
  Database["public"]["Tables"]["saved_items"]["Row"],
  "id" | "user_id" | "post_id" | "place_name" | "location_hint" | "google_place_id" | "latitude" | "longitude" | "place_fetched_at" | "location_confirmed"
>;
export const SEEDED_COLUMNS = "id, user_id, post_id, place_name, location_hint, google_place_id, latitude, longitude, place_fetched_at, location_confirmed";

/**
 * Places for the seeded saves (item_places, where locations live): each save's
 * own place as its first place, plus a second spot in the taco post and the
 * night market as an activity with a time (no location yet).
 */
export function seedPlaces(rows: SeededRow[], now = Date.now()): PlaceInsert[] {
  const out: PlaceInsert[] = [];
  for (const r of rows) {
    if (r.place_name) {
      out.push({
        saved_item_id: r.id, user_id: r.user_id, position: 0, name: r.place_name, location_hint: r.location_hint,
        added_by: r.location_confirmed ? "member" : "ai", google_place_id: r.google_place_id, latitude: r.latitude, longitude: r.longitude,
        place_fetched_at: r.place_fetched_at, place_lookup_at: r.place_fetched_at, location_confirmed: Boolean(r.location_confirmed),
      });
    }
    if (r.post_id === `${SEED_PREFIX}02`) {
      out.push({
        saved_item_id: r.id, user_id: r.user_id, position: 1, name: "Pier Churro Cart", location_hint: "Ocean Beach Pier", added_by: "ai",
        google_place_id: "seed-place-pier-churros", latitude: 32.7489, longitude: -117.2541, place_fetched_at: new Date(now - 3 * HOUR).toISOString(),
        place_lookup_at: new Date(now - 3 * HOUR).toISOString(), location_confirmed: false,
      });
    }
    if (r.post_id === `${SEED_PREFIX}06`) {
      out.push({ saved_item_id: r.id, user_id: r.user_id, position: 0, name: "Convoy Street", activity: "Night market", when_text: "Saturday 5-10 pm", location_hint: "San Diego", added_by: "ai" });
    }
  }
  // One bulk insert: every row needs every key (a missing key is sent as null, not the column default).
  const blank = { activity: null, when_text: null, location_hint: null, google_place_id: null, latitude: null, longitude: null, place_fetched_at: null, place_lookup_at: null, location_confirmed: false };
  return out.map((p) => ({ ...blank, ...p }));
}
