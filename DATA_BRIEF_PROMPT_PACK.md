# The Data Brief — Writing Section Redesign · Prompt Pack

**Site:** shrikantlambe.vercel.app · **Section:** `#writing` ("The Data Brief — strategy, data, decisions.")
**Companion files:** `content/articles.json` (33-item seed inventory), `content/series.json` (2 series definitions)

How to use: give your coding agent the **Context block** once, then run **Prompts 1 → 8 in order**, one at a time. Each prompt has acceptance criteria; don't move on until they pass. Put both JSON files in the repo first (Prompt 1 says where).

---

## 0 · Context block (paste first, once)

```
You are updating the Writing section (#writing, "The Data Brief") of my personal portfolio at
shrikantlambe.vercel.app, deployed on Vercel. I am a data & AI architect; this section is my
thought-leadership proof for hiring managers and recruiters.

CURRENT STATE (problems to fix)
- The section is a hand-maintained, flat, reverse-chronological list of 15 cards; newest is Apr 17, 2026.
  My real catalog is ~33 posts across Substack (canonical), Medium (mirrors, often in publications)
  and LinkedIn (newsletter "The Data Brief", 268 subscribers).
- "15 essays published" is hardcoded and wrong.
- Two multi-part series are invisible as series:
  1. "Building Agentic Evals on Snowflake" — 6 parts planned, Parts 1–5 published (Oct 10 → Dec 13, 2026). Not on the site at all.
  2. "The Semantic Layer" — 8 parts, complete. Site shows Parts 1–5 as unrelated cards; Parts 6–8 missing.
     Part 8 exists only on LinkedIn. The series hub at /tdb_semantic_layer_series/index.html still
     says "Coming May 6 / Coming May 13" for parts 7 and 8.
- Cards don't say which platform they link to; LinkedIn is absent; Medium publication credits
  (Towards AI, Data Science Collective, CodeToDeploy, AI in Plain English) aren't shown.

TARGET EXPERIENCE (three tiers, in this order)
1. SERIES — two wide "learning path" cards (evals first, then semantic layer).
2. LATEST — the 3 newest posts.
3. ARCHIVE — everything, filterable by topic, collapsed by default.
Plus: data-driven (JSON), auto-refreshed from Substack + Medium nightly, manual overrides for LinkedIn-only posts.

HARD RULES
- Do not change any section other than #writing, the nav, and the series hub pages unless a prompt says so.
- Keep the existing visual language: near-black background, green accent, monospace lowercase
  meta labels (e.g. "semantic layer", "apr 14, 2026 · 11 min"), sans-serif titles, thin dividers,
  the left sticky newsletter card. Reuse existing CSS variables/tokens; do not introduce a new font or palette.
- No new paid services. Free GitHub Actions + Vercel only.
- Never invent articles, dates, metrics, testimonials or press mentions. If data is missing, leave it out.
- Anything flagged "verify" in articles.json must not be presented with false certainty
  (e.g. omit an unconfirmed date rather than guess).
- Accessible: semantic HTML, keyboard-operable filters, visible focus, AA contrast, prefers-reduced-motion respected.
- Before coding, tell me the stack you find and your plan in ≤10 bullets, then proceed.
```

---

## Prompt 1 · Audit the repo and land the data files

```
Step 1 — Audit. Find how #writing is built today (framework or plain HTML/JS, file paths, where
the 15 cards are defined, how styles are applied, how /tdb_semantic_layer_series/ is served).
Report: stack, files involved, existing CSS tokens for color/type/spacing, and the exact current
Medium URLs used by the cards that link to Medium.

Step 2 — Add data. Create a content/ directory (or the framework's equivalent data dir) and add
the two files I provide: content/articles.json and content/series.json. Do not edit their content
yet except: for items where "verify" says "keep the site's existing Medium URL", copy that URL
from the current cards into links.medium, and for items with alreadyOnSite=true, copy the current
card summary into "summary" if summary is missing.

Step 3 — Validate. Add a tiny schema check (JSON Schema or a TS type + script) that fails the build
if an article lacks id/title/date/topic/links, if a series part number is duplicated, or if an
article references an unknown series id.

Acceptance: build passes; script prints "33 articles, 2 series, 0 errors"; no UI changes yet.
```

## Prompt 2 · Data model + merge layer

```
Create a single data access module (e.g. lib/writing.(ts|js)) that the UI will use. It must:

1. Load content/articles.json (manual source of truth) and, if present,
   content/articles.generated.json (produced by Prompt 3's fetcher).
2. Merge by id; if ids differ, dedupe by normalized title (lowercase, strip punctuation,
   collapse whitespace). Manual fields win over generated fields; generated fills gaps
   (e.g. readMinutes, cover image, newer posts).
3. Series assignment: if an article has no series, test its description/subtitle against each
   series.detectPattern in series.json; on match set series + part.
4. readMinutes fallback = round(wordcount / 230), min 2.
5. Expose:
   - getSeries(): series in "order", each with parts[] sorted by part, publishedCount,
     plannedParts, nextUpcoming, firstPart, latestPart.
   - getLatest(n=3): newest by date, excluding nothing (series posts allowed, they get a badge).
   - getArchive(): all articles newest first, plus topic counts for filter chips.
   - getStats(): { essays: total count, platforms: number of distinct platforms in links,
     series: number of series }.
6. Exclude the Substack "coming-soon" placeholder and any post with fewer than 150 words.

Acceptance: unit tests (or a script) show: agentic-evals has 5 published of 6;
semantic-layer has 8 of 8; getLatest()[0].id === "right-answer-failed-eval-answer-keys";
getStats().essays === 33.
```

## Prompt 3 · Nightly auto-refresh (no more stale section)

```
Build scripts/fetch-writing.(mjs|py) and a GitHub Action .github/workflows/refresh-writing.yml.

Fetcher:
- Substack: GET https://shrikantlambe.substack.com/api/v1/posts?limit=50 (JSON array; fields:
  slug, title, subtitle, description, post_date, wordcount, cover_image, canonical_url, postTags).
  Fallback if that fails: parse https://shrikantlambe.substack.com/feed (RSS).
  Map: id=slug, date=post_date (YYYY-MM-DD), summary=subtitle||description, coverImage=cover_image,
  links.substack=canonical_url, tags=postTags[].name.
- Medium: parse https://medium.com/feed/@shrikantlambe (RSS, ~10 latest). Match to Substack items by
  normalized title; set links.medium (strip query string) and mediumPublication from the URL host/path
  (pub.towardsai.net → "Towards AI", ai.plainenglish.io → "AI in Plain English",
  medium.com/data-science-collective → "Data Science Collective", medium.com/codetodeploy → "CodeToDeploy",
  medium.com/@shrikantlambe → null).
- LinkedIn has no public API: do NOT scrape it. LinkedIn links live only in articles.json.
- Write content/articles.generated.json. Never touch articles.json.
- Topic inference for new posts with no topic: map tags → topic
  (Evals/LLM Evals → "evals", Semantic Layer → "semantic layer", AIAgents/agents → "agents",
  Data Engineering → "data engineering", else "AI tools"). Keep it a small editable map at the top of the script.

Workflow: cron daily 14:00 UTC + manual dispatch; run fetcher; if the generated file changed, commit
with message "chore(writing): refresh article index" — Vercel redeploys on push.
Fail soft: if both Substack sources fail, exit 0 and leave the previous file in place.

Acceptance: running the script locally produces ≥31 items; re-running without new posts produces
no diff; the Action runs green via workflow_dispatch.
```

## Prompt 4 · Series shelf (the hero of the section)

```
Replace the top of #writing's right column with a "Series" shelf rendered from getSeries().

Layout: two cards side by side on ≥1024px, stacked below. Agentic Evals first.

Each series card shows:
- Eyebrow (mono, accent): "series · 5 of 6 published" or "series · complete · 8 parts"
- Title (series.title) and one-line promise (series.promise)
- Progress: a row of N dots/segments (filled = published, hollow = planned), with an
  aria-label like "5 of 6 parts published"
- Stage track: series.stages as small labeled groups ("Why · Foundation · Agent behavior · Operate"
  for evals; "Concept · Design · Build · Scale" for semantic layer). Under each stage, its parts as
  numbered chips "01 A Wrong Number…" (truncate with ellipsis, full title in title attr).
  Published chips link to the canonical URL; planned chips are muted, not links, labeled "Part 6 · coming soon".
- CTAs: primary "Start at Part 1 →", secondary "Latest: Part 5 →" (in-progress) or
  "Series hub →" (links to hubPath).
- Footer meta: total read time ("≈ 48 min total") and platform icons available for the series.

Interaction: chips have hover/focus states in the existing green; the whole card is NOT one big link
(multiple links inside). Respect prefers-reduced-motion for any progress animation.

Acceptance: both cards render from data only (no hardcoded titles); changing series.json
plannedParts to 7 updates the dots without code changes; keyboard Tab reaches every chip in order;
Lighthouse accessibility ≥ 95 for the page.
```

## Prompt 5 · Latest + Archive

```
Below the series shelf:

LATEST (heading "Latest", mono eyebrow "latest · updated <date of newest post>")
- 3 cards from getLatest(3), same card style as today's list (topic label, date · read time,
  title, summary).
- If a card belongs to a series, add a small badge before the title: "Part 5/6 · Agentic Evals"
  that links to the series card anchor (#series-agentic-evals).

ARCHIVE (heading "Archive", eyebrow "<N> essays · 3 platforms")
- Filter chips: "All" + each topic with counts (e.g. "evals 6", "semantic layer 8"), plus
  "Series only" toggle. Single-select topic, implemented as real <button aria-pressed>.
  Filter state reflected in the URL hash/query (?topic=evals) so links are shareable.
- Show 8 items by default, "Show all N →" expands inline (no page change).
- Group by year with a thin year divider ("2026", "2025").
- Items flagged with a verify note and no confirmed date: show month+year only, never a fabricated day.

Remove the old hardcoded card list entirely once parity is confirmed.

Acceptance: newest post Dec 13, 2026 appears in Latest; the Archive shows 33 total; "?topic=evals"
loads pre-filtered; no layout shift when expanding (CLS < 0.05).
```

## Prompt 6 · Platform badges, credits, and the left newsletter card

```
1. Platform row on every card (series chips excluded): small monochrome icons for Substack,
   Medium, LinkedIn — only those present in links. The title links to the canonical platform
   (Substack unless canonical says otherwise). Icons have aria-labels ("Read on Medium").
2. Publication credit: if mediumPublication is set, show mono meta "also in Towards AI".
   Then add an "As published in" strip at the bottom of the left newsletter card listing the
   distinct mediumPublication values (text, not logos, to avoid trademark use).
3. Left sticky card:
   - Replace hardcoded "15 essays published" with getStats().essays and add a third stat
     "2 series". Keep "3 platforms" computed.
   - Keep "Subscribe on Substack ↗" as primary. Add a secondary text link
     "Follow the LinkedIn newsletter ↗" → https://www.linkedin.com/newsletters/ (ask me for the exact
     newsletter URL; leave a TODO if not provided — do not guess).
   - Replace "Read the Semantic Layer series" button with two compact links:
     "Agentic Evals series →" and "Semantic Layer series →" (scroll to the series cards).
4. Press: articles.json item "garbage-in-perfect-score-out-why" has a verify note about The Data Wire.
   Add support for an optional `press` field { outlet, url } that renders a badge
   "Featured in <outlet> ↗" — but render nothing until I fill in the URL.

Acceptance: no card shows a platform it doesn't have; stats are computed; no TODO is rendered visibly.
```

## Prompt 7 · Series hub pages

```
1. Update /tdb_semantic_layer_series/index.html:
   - Header "8 issues · Complete" (remove "Updated every Tuesday").
   - #7 and #8 move from "Coming May 6/13" to Published, linking to their URLs from articles.json
     (#7 Substack, #8 LinkedIn — title "The Risk of AI in Your Data Org Isn't the Model").
   - Every article row gets Substack/Medium/LinkedIn links where available.
   - If feasible, render the list from series.json + articles.json instead of hardcoded HTML.
2. Create a matching hub for the evals series at /series/agentic-evals/ (same template/visual style
   as the semantic layer hub): title, the promise line, a 4-line TL;DR placeholder block marked
   <!-- TODO: owner writes TL;DR --> (do not write it yourself), "How to use this guide" by stage,
   and the 6 parts with status (5 published, Part 6 "coming soon").
3. Add <link rel="canonical"> to each hub and Open Graph tags (title, description, image = the cover
   image of Part 1 from Substack if available in articles.generated.json).

Acceptance: both hubs link back to /#writing; no stale "Coming <date>" text remains anywhere.
```

## Prompt 8 · SEO, polish, QA, and a maintenance note

```
1. Add JSON-LD on the home page for the Writing section: a schema.org "Blog" with "blogPost" items
   for the 6 latest, and "CreativeWorkSeries" for each series with hasPart → its parts.
2. Add an RSS passthrough link in <head>:
   <link rel="alternate" type="application/rss+xml" title="The Data Brief" href="https://shrikantlambe.substack.com/feed">
3. Responsive QA at 375, 768, 1280, 1536px: series cards stack cleanly; chips wrap; sticky left
   card unsticks under 1024px.
4. Run Lighthouse (performance, accessibility, best practices, SEO) and fix anything < 90.
5. Check every outbound link returns 2xx/3xx (script over articles.json); report broken ones,
   don't delete them.
6. Write docs/WRITING.md (≤1 page): how posts appear automatically, how to add a LinkedIn-only
   post or a new series (edit articles.json / series.json), how the "Part N of M: <Series>"
   description pattern auto-assigns series, and how to trigger the refresh Action manually.

Acceptance: report scores before/after, list of link check results, screenshot of #writing at
1280px and 375px.
```

---

## Appendix A · Owner checklist (things only you can confirm)

- [ ] Publish date of **"Salesforce Just Made Itself Headless"** (LinkedIn-only; seeded as 2026-06-15 placeholder).
- [ ] Publish date of **"The AI Journey Doesn't Start With AI"** (LinkedIn-only; placeholder 2026-01-01).
- [ ] Title and timing for **Evals Part 6** → update `series.json → upcoming`.
- [ ] URL of **The Data Wire** piece, if it's been published → add `press` to the Part 2 item.
- [ ] Your LinkedIn newsletter URL for the "Follow" link.
- [ ] Decide whether the two Feb 17 Substack imports ("Is Metadata Really the New AI Infrastructure?", "AI-Driven Analytics: Experience Design for Builders") belong in the archive.
- [ ] Consider cross-posting **Semantic Layer Part 8** and **Salesforce Headless** to Substack so every post has the same canonical home (then add their Substack URLs to articles.json).
- [ ] Write the 4-line TL;DR for the evals series hub.

## Appendix B · Content conventions going forward

- Keep the subtitle pattern **"Part N of M: <Series Name>. …"** on Substack. The fetcher uses it to file posts into a series automatically.
- Use the same Substack tags for each topic (Evals, Semantic Layer, AIAgents, Data Engineering) so topic inference stays accurate.
- To start a new series, add one object to `series.json` (id, title, promise, plannedParts, stages, detectPattern). No code change is needed.
