# Screens for design review (Deborah)

Phone-width screenshots (390 px wide, 2x) of the v1 website with the 12 seeded saves.

**`design/` was empty when these screens were built**, so they follow the written brief in a plain grayscale style with one accent color (teal `#0f766e`). Once Deborah's PNG exports are in `design/`, the screens get restyled to match her layout and hierarchy.

| File | Screen |
| --- | --- |
| `01-saves.png` | Saves (home): search, filter chips, Recent Saves (full page) |
| `02-saves-search.png` | Search while typing: "cream pu" |
| `03-saves-no-results.png` | Search with no results |
| `04-item-place.png` | Item detail for a place with a confirmed location (full page) |
| `05-item-wrong-category.png` | Item detail with "Wrong category" open |
| `06-item-needs-input.png` | Item detail for a save that needs input (full page) |
| `07-map.png` | Map tab without a Maps key: "Needs a location" strip and confirmed places as a list |
| `08-learn.png` | Things to Learn, grouped, with status |
| `09-menu.png` | Header menu |

What the screenshots cannot show, because the build environment has no network access to Instagram, TikTok or Google:
- The embedded TikTok/Instagram post: every detail screen shows the saved-card fallback (it appears after 4 seconds).
- The real map: `NEXT_PUBLIC_GOOGLE_MAPS_KEY` is not set, so the Map tab shows its no-map state.
- Live address and opening hours: no `GOOGLE_PLACES_API_KEY`, so "Address and opening hours are not available right now".

Regenerate: `npm run db:start`, `npm run dev`, then `npm run screenshots` (set `PLAYWRIGHT_CHROMIUM_PATH` if Playwright's own browser is not installed).
