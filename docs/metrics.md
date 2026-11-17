# Linko metrics

Owner of these definitions: **Albert**. Shown on `/admin/metrics` (signed-in users whose email is in `ADMIN_EMAILS`; everyone else gets a 404) and in its "Download CSV". Computed in `src/lib/metrics/compute.ts`; the hand-computed fixture in `src/lib/metrics/compute.test.ts` is the reference.

**Weeks** run Monday 00:00 to Sunday 24:00 in America/Los_Angeles; a save belongs to the week of its `saved_items.saved_at`. Every number is shown per member and for the team (team = all members pooled), for the current week and each earlier week. Only counts are shown: never another member's titles, captions, links, images, notes or place names. A member's timezone is `profiles.timezone` (default America/Los_Angeles).

| Number | Definition (columns used) |
| --- | --- |
| **Saves** | The number of `saved_items` rows whose `saved_at` falls in the week. |
| **Days under 3 saves** | Each completed day from Nov 19 onward on which a member made fewer than 3 saves, counting `saved_at` by calendar day in the member's timezone (`profiles.timezone`); today is not flagged until it is over. |
| **Weekend retrieval** | Of the saves a member had before that week's weekend ended (`saved_at` before Monday 00:00 in the member's timezone), the share with at least one `item_opens` row whose `opened_at` is on that Saturday or Sunday in the member's timezone; shown beside the 42% survey baseline (team = pooled numerators over pooled denominators). |
| **AI accuracy** | Among the week's saves with `category_confirmed = true` and a non-null `ai_category`, the share where `category = ai_category`. |
| **Unconfirmed** | The week's saves with a non-null `ai_category` and `category_confirmed = false`; they say nothing about accuracy until a member confirms or corrects them. |
| **Speed** | The median and 90th percentile of seconds from `saved_at` to `ready_at` (set by `processItem` the first time a save becomes ready) over the week's saves that have a `ready_at`, interpolated between ranks like Postgres `percentile_cont`. |
| **Capture health** | The share of the week's ended saves (effective status `ready`, `needs_input` or `failed` from `saved_items_view.effective_status`, which counts a save stuck in processing for over 2 minutes as needs input) in each status, split by `source_app`, plus the five most common `effective_error` values; saves still processing are counted separately and left out of the shares. |
| **Place matching** | Of the week's saves with `category = 'place'`, the share with a Google match (`google_place_id` not null) and the share with a confirmed location (`location_confirmed = true`). |
| **Open bug reports** | `bug_reports` rows with `resolved_at` null, showing the reporter's `profiles.display_name`, `page`, `message` and `created_at`; "Resolved" sets `resolved_at`. |

Notes:
- **Time-to-plan is not measured by the app.** It is measured with a stopwatch during the Thanksgiving test.
- `ready_at` was added on 2026-11-17; saves that became ready before then have no `ready_at` and are left out of speed.
- A save that is deleted disappears from every number, along with its opens.
- Shares with a zero denominator are shown as "–" (empty in the CSV).
