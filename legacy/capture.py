import re, json
import sys
import html
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse, urlunparse
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError
import ssl

try:
    import certifi  # python.org's macOS Python ships without root certificates
    SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    SSL_CONTEXT = ssl.create_default_context()

SAVE_FILE = Path(__file__).with_name("links.json")

# link-preview bots get the og: tags without logging in
BOT_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"


# Receive from shortcut
def receive():
    # Shared text comes in as arguments, or piped through stdin 
    if len(sys.argv) > 1:
        return " ".join(sys.argv[1:])
    if not sys.stdin.isatty():
        return sys.stdin.read()
    return ""


def find_link(text):
    match = re.search(r"https?://\S+", text)
    if not match:
        return None
    # shared text often wraps the link in quotes or ends it with punctuation
    return match.group(0).rstrip(".,!?)\"'”’")


def clean_link(url):
    # Drop share-tracking params (?igsh=, ?psln=, ?utm_source=, ...): IG and TikTok don't need any query to find the post
    parts = urlparse(url)
    # urlunparse rebuilds the URL from 6 pieces: (scheme, host, path, params, query, fragment); "" empties query and fragment
    return urlunparse((parts.scheme, parts.netloc, parts.path, "", "", ""))


# open the link to check if valid, raise errors if invalid 
def fetch(url):
    req = Request(url, headers={"User-Agent": BOT_UA, "Accept-Language": "en-US"})
    try:
        with urlopen(req, timeout=20, context=SSL_CONTEXT) as resp:
            return resp.geturl(), resp.read().decode("utf-8", errors="replace")
    except HTTPError as e:
        raise ValueError(f"link returned HTTP {e.code}")
    except URLError as e:
        raise ValueError(f"could not reach link: {e.reason}")


# pull out the id and app type
PATTERNS = [
    ("instagram", r"instagram\.com/(?:[\w.]+/)?(reel|reels|p|tv)/([\w-]+)"),
    ("tiktok", r"tiktok\.com/@[\w.]+/(video|photo)/(\d+)"),
]
KINDS = {"reel": "reel", "reels": "reel", "p": "post", "tv": "video",
         "video": "video", "photo": "photo"}


def identify(url):
    for app, pattern in PATTERNS:
        match = re.search(pattern, url)
        if not match:
            continue
        # group(1) = the kind in the URL (reel, p, video...), group(2) = the post ID
        return app, KINDS[match.group(1)], match.group(2)
    return urlparse(url).netloc.removeprefix("www."), "link", None


# read tags, og:tag
# title, caption, type (?)
class MetaParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = {}

    def handle_starttag(self, tag, attrs):
        if tag != "meta":
            return
        attrs = dict(attrs)
        key = attrs.get("property") or attrs.get("name") or ""
        if key.startswith(("og:", "twitter:")) and "content" in attrs:
            self.tags.setdefault(key, html.unescape(attrs["content"]))


def read_tags(page):
    parser = MetaParser()
    parser.feed(page)
    return parser.tags


def split_instagram_title(title):
    """'Name on Instagram: "caption"' -> ('Name', 'caption'); if the format doesn't match -> (None, whole title)"""
    # (.*?) = shortest text before ' on Instagram'; (.*) = everything inside the quotes; re.DOTALL lets . match line breaks in long captions
    match = re.match(r'(.*?) on Instagram: "(.*)"$', title, re.DOTALL)
    if match:
        return match.group(1), match.group(2)
    return None, title


# format, append json object to json file
def save(entry):
    saved = json.loads(SAVE_FILE.read_text()) if SAVE_FILE.exists() else []
    if entry["id"] and any(e["app"] == entry["app"] and e["id"] == entry["id"] for e in saved):
        return False
    saved.append(entry)
    SAVE_FILE.write_text(json.dumps(saved, indent=2, ensure_ascii=False))
    return True


def capture(text):
    link = find_link(text)
    if not link:
        raise ValueError("no link found in shared text")
    link = clean_link(link)

    final_url, page = fetch(link)
    tags = read_tags(page)
    # Instagram answers 200 even for deleted posts, so missing og:title means dead
    if "og:title" not in tags:
        raise ValueError("page has no preview data (deleted, private, or blocked)")

    canonical = clean_link(tags.get("og:url") or final_url)
    app, kind, post_id = identify(canonical)
    title = tags.get("og:title", "")
    caption = tags.get("og:description", "")
    acc_name = title   # the account's display name (e.g. "Denver Food & Scene")
    acc_id = None      # the account's handle (e.g. "denverfoodscene")
    if app == "instagram":
        # og:title is 'Name on Instagram: "caption"', so split it: the name becomes acc_name, the quoted part the caption
        name, caption = split_instagram_title(title)
        acc_name = name or title   # "a or b" = use the name if the split found one, otherwise keep the whole og:title
        id_match = re.search(r"instagram\.com/([\w.]+)/(?:reel|p|tv)/", canonical)
        acc_id = id_match.group(1) if id_match else None
    elif app == "tiktok":
        # og:title is "TikTok · Name" or "TikTok · Name · Watch the full video now!", so keep only the name part
        parts = title.split(" · ")   # "TikTok · Marina" -> ["TikTok", "Marina"]
        acc_name = parts[1] if len(parts) > 1 else title
        id_match = re.search(r"tiktok\.com/@([\w.]+)/", canonical)   # ([\w.]+) = letters, digits, _ and dots, the characters a handle can use
        acc_id = id_match.group(1) if id_match else None

    time =datetime.now(timezone.utc).isoformat(timespec="seconds")

    return {
        "app": app,
        "type": kind,
        "id": post_id,       # the post's ID (save() uses it to skip duplicates)
        "url": canonical,
        "acc_name": acc_name,
        "acc_id": acc_id,
        "caption": caption,
        "image": tags.get("og:image"),
        "saved_at": time,
    }


def main():
    try:
        entry = capture(receive())
    except ValueError as e:
        print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(1)
    added = save(entry)
    print(json.dumps({"ok": True, "added": added, **entry}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
