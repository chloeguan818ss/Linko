# eval/ — reserved slot

**Owner:** Melia
**Status:** filled 2026-11-26 from Melia's checked labels (`labeled_saves_completed.csv`, uploaded Nov 24, kept as she uploaded it)

Expected file: `eval/labeled_saves.csv`

Format: UTF-8 CSV with a header row and exactly these columns, in this order:

```csv
url,category,subcategory
https://www.instagram.com/p/EXAMPLE/,place,cafe
https://www.tiktok.com/@someone/video/123,learn,recipe
```

- `url`: the public Instagram or TikTok post link (other links allowed; they are expected to be `other`).
- `category`: one of `place`, `learn`, `other`.
- `subcategory`: one from that category's own list (two layers): place -> `food`, `cafe`, `shopping`, `activity`, `outdoors`, `event`, `other`; learn -> `recipe`, `tutorial`, `tip`, `book_show`, `other`; other -> `inspiration`, `other`.

Rules: food with an address is `place`; a recipe is `learn` / `recipe`. "food" is never a category.

`eval/labeled_saves.csv` holds Melia's 30 labels, copied from `labeled_saves_completed.csv` with the category spelled the way the eval reads it (`Place` -> `place`, `Thing to learn` -> `learn`, `Other` -> `other`). Nothing else was changed. To fix a label, edit `labeled_saves.csv`.

Run the eval with `npm run eval` (needs `ANTHROPIC_API_KEY` and `AI_MODEL`). It writes `eval/report.md` and caches captured posts in `eval/cache/` (git-ignored).

This file measures the success number "AI category accuracy 85% or higher". `labeled_saves.example.csv` shows the format; it is not real data and must not be used for scoring.

Sessions never modify files in this folder once they are uploaded.
