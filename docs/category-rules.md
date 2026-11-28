# Category rules

**Owner:** Chloe (lead). This file is loaded into the AI's instructions at run
time (`src/lib/ai/prompt.ts`). Edit the three sections below to change how
saves are sorted; no code change is needed. Keep the headings and the table
columns.

Linko sorts in **two layers** (team decision 2026-11-26): the AI first decides
the category, then picks a subcategory **only from that category's list**. A
subcategory outside its category is asked again once, then becomes `other`.

- **Categories:** each row is a category (subcategory cell empty) or one
  subcategory under it. Edit the description and example text freely. The set
  of categories and which subcategory sits under which is fixed in code
  (`src/lib/taxonomy.ts`); a row outside that set is ignored. A row left out
  falls back to the built-in text.
- **Rules:** only bullet lines (`- ...`) are used. These are tiebreaks for
  posts that could fit two places in the table.
- **Borderline examples:** only rows whose category and subcategory form a
  valid pair are used. Rows with `?` are skipped until decided.

After editing, rerun `npm run eval` and compare `eval/report.md`.

## Categories

| category | subcategory | description | example |
| --- | --- | --- | --- |
| place | | Somewhere you could go: a specific business, venue, spot or event at a location | A ramen shop's reel with the shop name in the caption |
| place | food | Restaurant, bakery, dessert shop or food truck you go to eat at | Tonkotsu ramen at a named shop |
| place | cafe | Coffee, tea or boba shop; somewhere to sit, drink or study | A matcha cafe on Convoy St |
| place | shopping | A store, market or thrift shop you go to buy something, including groceries for a meal | A Trader Joe's snack haul (store named) |
| place | activity | Something to do in town: museum, class, escape room, animal cafe, photo spot | "Where to take photos in Paris" with named spots |
| place | outdoors | Beach, hike, park, pool or viewpoint | A Torrey Pines hiking trail |
| place | event | Dated or temporary: concert, pop-up, festival, holiday market | A Christmas market open Nov 20 to Dec 24 |
| place | other | A place to go that fits none of the above | A hotel or a co-working space |
| learn | | Something you do or consume yourself: make, learn, read or watch | A bakery showing how to make its strawberry cake |
| learn | recipe | Food or drink you make at home | Taiwanese chicken rice |
| learn | tutorial | A step-by-step how-to: makeup, craft, workout, tech | A 10-minute ab workout |
| learn | tip | Short advice or a hack, not a full how-to | "3 ways to fold a T-shirt", a Valorant tip |
| learn | book_show | A book, show, film or podcast to read or watch | "5 books to read this winter" |
| learn | other | Something to learn that fits none of the above | A language-learning app |
| other | | Nothing to visit and nothing to learn: ideas, mood, entertainment | Outfit or photo-pose ideas with no location |
| other | inspiration | Outfit, decor, photo-pose or aesthetic ideas | Fall outfit ideas |
| other | other | Memes, jokes, anything else | A funny pet video |

## Rules

- Decide the category first (place, learn or other), then pick the subcategory only from that category's list.
- A recipe is always learn / recipe, even when filmed in or posted by a restaurant or bakery. A dish you go somewhere to eat is place / food.
- Photo or outfit ideas with no named location are other / inspiration. Named spots to go to are place / activity.
- A product haul that names the store is place / shopping. Without a store it is other / inspiration.
- When a post mixes a place to go with what to do there or afterwards, sort it by the place (the first thing the person would do) and put the purpose in topic, summary and search_keywords. Example: buying pizza ingredients at Trader Joe's is place / shopping with topic "pizza night ingredients" and keywords such as pizza, dinner, groceries.
- Never invent a business name. If no specific place is named or clearly shown, place_name is null. A city alone goes in location_hint, not place_name.
- Use only what is in the provided text and image. Captions may be in any language; answer in English but keep proper names as written.
- If the title, caption and image together say too little to decide, return other / other with confidence below 0.4.

## Borderline examples

Confirmed by Chloe on 2026-11-26.

| post | category | subcategory | why |
| --- | --- | --- | --- |
| A bakery's reel showing how to make their strawberry cake at home | learn | recipe | A recipe is learn even when a bakery posts it. |
| A reel of a ramen shop's tonkotsu with the shop name and neighborhood in the caption | place | food | A dish you go somewhere to eat. |
| "Where to take photos in Paris" with five named spots | place | activity | Named places to go, even though the content is photo ideas. |
| Outfit or photo-pose ideas with no location named | other | inspiration | Nothing to visit and nothing taught step by step. |
| "3 ways to fold a T-shirt" | learn | tip | Teaches something to do yourself. |
| A Trader Joe's snack haul naming the store | place | shopping | The store is named, so it is somewhere to go buy. |
| A "favorite snacks lately" haul with no store named | other | inspiration | Nowhere specific to go. |
| Going to Trader Joe's to buy the ingredients for a pizza night | place | shopping | The store is where you go; "pizza night" goes in topic and keywords so a search for pizza or dinner finds it. |
