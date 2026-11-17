/**
 * THE ONE PLACE that decides how Linko asks Instagram and TikTok for a post.
 *
 * Both return an empty page to a normal browser request without login, but
 * return og: tags to link-preview bots (Amanda's finding). Like her prototype,
 * Linko identifies as Facebook's link-preview crawler and only reads the public
 * preview tags. It never logs in, never reads logged-in pages and never
 * downloads videos. This can stop working without warning; if it does, change
 * it here.
 */
export function previewRequestHeaders(): Record<string, string> {
  return {
    "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    accept: "text/html,application/xhtml+xml",
    "accept-language": "en-US,en;q=0.9",
  };
}
