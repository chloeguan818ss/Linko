# Category rules

**Owner:** Chloe (lead). This file is loaded into the AI's instructions at run
time (`src/lib/ai/prompt.ts`). Edit the two sections below to change how saves
are sorted; no code change is needed. Keep the headings and the table columns.

- Only bullet lines (`- ...`) under **Rules** are used.
- Only table rows under **Borderline examples** whose `category` and
  `subcategory` are filled in are used. Rows with `?` or "ask the lead" are
  skipped until decided.
- Categories: `place`, `learn`, `other`. Subcategories: `food`, `cafe`,
  `shopping`, `activity`, `outdoors`, `event`, `recipe`, `tutorial`,
  `book_show`, `tip`, `inspiration`, `other`.

After editing, rerun `npm run eval` and compare `eval/report.md`.

## Rules

- place: the post features or recommends a physical business, restaurant, attraction or location someone could go to.
- learn: the post teaches or demonstrates something to do yourself: a recipe, tutorial, tip, book or show to read or watch.
- other: inspiration or entertainment with nothing to visit or learn.
- A recipe is always learn / recipe, even when filmed in or posted by a restaurant or bakery. A dish you go somewhere to eat is place / food.
- Photo or outfit inspiration with no named location is other / inspiration.
- Never invent a business name. If no specific place is named or clearly shown, place_name is null. A city alone goes in location_hint, not place_name.
- Use only what is in the provided text and image. Captions may be in any language; answer in English but keep proper names as written.
- If the title, caption and image together say too little to decide, return category other with confidence below 0.4.

## Borderline examples

> **PROVISIONAL, lead to confirm.** Written by the AI session as a starting
> point from Melia's three main errors. Chloe: confirm, change or delete each
> row, decide the open ones, and remove this note.

| post | category | subcategory | why |
| --- | --- | --- | --- |
| A bakery's reel showing how to make their strawberry cake at home | learn | recipe | A recipe is learn even when a bakery posts it. |
| A reel of a ramen shop's tonkotsu with the shop name and neighborhood in the caption | place | food | A dish you go somewhere to eat. |
| "Where to take photos in Paris" with five named spots | place | activity | Named places to go, even though the content is photo ideas. |
| Outfit or photo-pose ideas with no location named | other | inspiration | Nothing to visit and nothing taught step by step. |
| "3 ways to fold a T-shirt" | learn | tip | Teaches something to do yourself. |
| A grocery-store product to buy (e.g. a Trader Joe's snack haul) | ? | ? | Ask the lead: place / shopping or other / inspiration? |
