# Capture: Linko vs Amanda's prototype

Compared on 2026-11-25: `legacy/capture.py` and `legacy/test_server.py` (Amanda, merged in #10) against `src/app/api/capture/route.ts` and `src/lib/capture/`. Behaviours Linko keeps from the prototype are tested in `src/lib/capture/legacy-parity.test.ts`; the real pages Amanda saved are tested in `src/lib/capture/live-fixtures.test.ts`.

`test_server.py` is a manual test server for the Shortcut (it prints what arrives), not a test suite, so its behaviour was turned into tests rather than ported line by line.

## Same behaviour

| Step | Prototype | Linko |
| --- | --- | --- |
| Request to the platform | `facebookexternalhit/1.1` user agent, `Accept-Language: en-US` | Same user agent and language, in one function: `previewRequestHeaders()` |
| Find the link | first `https?://` link, trailing punctuation and quotes removed | Same (`extractFirstUrl`); also stops at Chinese punctuation |
| Clean the link | drop the whole query and fragment **before** fetching | Same for Instagram/TikTok (**fixed today**: Linko used to fetch the raw link and clean only what it stored) |
| Dead posts | no `og:title` means deleted, private or blocked | Same, plus generic titles such as "Instagram" count as no data |
| App and post id | from the canonical `og:url`, Instagram `/(handle/)?(p|reel|reels|tv)/<id>`, TikTok `/@handle/(video|photo)/<id>` | Same patterns (`parsePostId`) |
| Instagram name and caption | split `Name on Instagram: "caption"` | Same, caption preferably from `og:description` |
| Handles | from the canonical URL | Same (`parseInstagramHandle`, `parseTikTokHandle`, ported in #11) |
| TikTok name | `TikTok · Name` and `TikTok · Name · Watch the full video now!` | Same (#11) |
| Duplicates | same app + post id is skipped | Same, per member: unique `(user_id, source_app, post_id)` |
| Shortcut contract | `POST /api/capture` with `{link, code, note}`; 400 without a link, 401 for a wrong code | Same |
| `"notes"` instead of `"note"` | accepted, so an old Shortcut keeps its note | Same (**fixed today**: Linko read only `"note"`) |
| The code in logs | masked | Never logged |

## Fixed in Linko today

1. **Curly quotes**: a link shared as `“https://…”` kept the closing `”`, which broke the link. Now stripped, like the prototype.
2. **Clean before fetching**: tracking parameters (e.g. Instagram's `igsh`, which identifies who shared the link) were sent to the platform. The page is now requested with the clean link.
3. **`"notes"`**: an older Shortcut sending `"notes"` lost its note. Now accepted.

## Different on purpose

| Prototype | Linko | Why |
| --- | --- | --- |
| Reads the page and answers in the same request; 422 if the link can't be read | Answers at once with `{ok, id, message}`; reads afterwards; an unreadable link becomes "Needs input" in the app | The Shortcut shows a confirmation within 2 seconds; a failed read is never a server error |
| 20 s timeout, any address | 8 s, 2 MB, 5 redirects, no private or local addresses | Runs on a public server (SSRF protection) |
| Reads every `<meta>` tag in the page | Reads tags in `<head>` only | Same result on all of Amanda's live pages; less work on 900 KB Instagram pages |
| Saves the post kind (reel, post, video, photo) | Not stored | Not in the v1 schema |
| `GET /api/capture?text=<link>` for browser testing | No GET | The link would end up in request logs; use `npm run smoke:capture -- <link>` |
| Saves to `links.json` | Saves to Supabase, then AI and Places | The v1 pipeline |
| Missing code with no secret configured: accepted | Missing code: 400 | Every save needs a member |
