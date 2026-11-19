# HTML fixtures

Hand-written to match the page shapes described in Amanda's findings (og: tags
returned to a link-preview bot). They are **not** captured from the live sites:
instagram.com and tiktok.com were not reachable from the environment that wrote
them. When Amanda's `legacy/` tests or `npm run smoke:capture` output arrive,
replace them with real saved responses.

- `instagram-reel.html`: Instagram post with author, handle, caption, image.
- `tiktok-video.html`: TikTok video with author and image, no description.
- `no-og-title.html`: HTTP 200 page with no og:title (deleted/private post).
