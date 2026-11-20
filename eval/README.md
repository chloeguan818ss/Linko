# eval/ — reserved slot

**Owner:** Melia
**Status:** draft uploaded 2026-11-20 from Melia's 30 labels in the Progress Log; waiting for Melia to check the 8 rows marked `please_check = YES`

Expected file: `eval/labeled_saves.csv`

Format: UTF-8 CSV with a header row containing at least these three columns (the eval finds them by name; any other columns, such as `row`, `melia_wrote` and `please_check`, are ignored):

```csv
url,category,subcategory
https://www.instagram.com/p/EXAMPLE/,place,cafe
https://www.tiktok.com/@someone/video/123,learn,recipe
```

- `url`: the public Instagram or TikTok post link (other links allowed; they are expected to be `other`).
- `category`: one of `place`, `learn`, `other`.
- `subcategory`: one of `food`, `cafe`, `shopping`, `activity`, `outdoors`, `event`, `recipe`, `tutorial`, `book_show`, `tip`, `inspiration`, `other`.

Rules: food with an address is `place`; a recipe is `learn` / `recipe`. "food" is never a category.

`eval/labeled_saves.csv` holds 30 rows converted from Melia's Week 2 labels. Her free-text subcategories were mapped to the fixed list; `melia_wrote` shows her original answer, and `please_check = YES` marks the 8 rows whose meaning changed.

Run the eval with `npm run eval` (needs `ANTHROPIC_API_KEY` and `AI_MODEL`). It writes `eval/report.md` and caches captured posts in `eval/cache/` (git-ignored).

This file measures the success number "AI category accuracy 85% or higher". `labeled_saves.example.csv` shows the format; it is not real data and must not be used for scoring.

Sessions never modify files in this folder once they are uploaded.
