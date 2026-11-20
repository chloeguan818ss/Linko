# HTML fixtures

## Real pages (`live-*.html`)

Real responses from Instagram and TikTok to the link-preview bot, saved on 2026-11-20 with
`npm run smoke:capture -- --save-html <url>` from a home network. Tested in
`src/lib/capture/live-fixtures.test.ts`.

Each file is the **full, unedited page** exactly as the server received it, so it can be opened in a
browser to see what the bot gets. Instagram pages are 850–950 KB, TikTok pages about 15 KB. The parser
only reads the preview `<meta>` tags in the `<head>` (`og:*`, `twitter:*`, `description`, via
`parseMetaTags` in `src/lib/capture/og.ts`); the rest of the page is ignored.

The pages include values the platforms issue per visit (Instagram: `csrf_token`, `device_id`, nonces;
TikTok: a query string on `og:url` from the share link). They come from a logged-out bot request, are
not anyone's login, and nothing in the code or tests uses them.

| File | Source link | Why it's here |
| --- | --- | --- |
| `live-instagram-DfNFwgZqNn3.html` | instagram.com/reel/DfNFwgZqNn3 | Reel, English, long caption |
| `live-instagram-Dfcu8gjEj1p.html` | instagram.com/p/Dfcu8gjEj1p | Photo post, English |
| `live-instagram-Dcl6VsvtGtL.html` | instagram.com/reel/Dcl6VsvtGtL | Description in Japanese: the handle must come from `og:url` |
| `live-tiktok-7699663747467463967.html` | vt.tiktok.com/ZSgKGwbQP | Photo post, `og:title` = `TikTok · Name` |
| `live-tiktok-7683770550338030861.html` | vt.tiktok.com/ZSgKt2Lp7 | `og:title` ends in ` · Watch the full video now!` |
| `live-tiktok-7700338737384836366.html` | vt.tiktok.com/ZSgKtysxv | Same tail; no caption anywhere |

To refresh (when a platform changes its tags): run `npm run smoke:capture -- --save-html <link>` from
the repo root (it overwrites the matching `live-*.html`), then update the expected values in the test.

## Hand-written pages

Written before any live page was available, to match the page shapes described in Amanda's findings.
They still cover shapes the live pages don't (e.g. `Name (@handle) | TikTok`).

- `instagram-reel.html`: Instagram post with author, handle, caption, image.
- `tiktok-video.html`: TikTok video with author and image, no description.
- `no-og-title.html`: HTTP 200 page with no og:title (deleted/private post).
