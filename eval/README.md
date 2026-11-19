# eval/ — reserved slot

**Owner:** Melia
**Status:** waiting for upload

Expected file: `eval/labeled_saves.csv`

Format: UTF-8 CSV with a header row and exactly these columns, in this order:

```csv
url,category,subcategory
https://www.instagram.com/p/EXAMPLE/,place,cafe
https://www.tiktok.com/@someone/video/123,learn,recipe
```

- `url`: the public Instagram or TikTok post link (other links allowed; they are expected to be `other`).
- `category`: one of `place`, `learn`, `other`.
- `subcategory`: one of `food`, `cafe`, `shopping`, `activity`, `outdoors`, `event`, `recipe`, `tutorial`, `book_show`, `tip`, `inspiration`, `other`.

Rules: food with an address is `place`; a recipe is `learn` / `recipe`. "food" is never a category.

`eval/labeled_saves.csv` currently holds only the header row (template). Add one row per labeled save below it.

Run the eval with `npm run eval` (needs `ANTHROPIC_API_KEY` and `AI_MODEL`). It writes `eval/report.md` and caches captured posts in `eval/cache/` (git-ignored).

This file measures the success number "AI category accuracy 85% or higher". `labeled_saves.example.csv` shows the format; it is not real data and must not be used for scoring.

Sessions never modify files in this folder once they are uploaded.
