# Writing Section Redesign — Design Doc

**Status:** Approved for planning once owner signs off
**Source spec:** `DATA_BRIEF_PROMPT_PACK.md` (8 prompts) + `content/articles.json` (33 articles) + `content/series.json` (2 series)
**Site:** shrikantlambe.github.io, mirrored on Vercel

## Intent and why

The `#writing` section of the portfolio is a hand-maintained, flat, reverse-chronological
list of 15 hardcoded `<a class="post">` cards in `index.html`. The owner's real catalog is
33 posts across Substack (canonical), Medium (mirrors, several in named publications), and
a LinkedIn newsletter ("The Data Brief," followed via a LinkedIn newsletter link). The
section is stale and undersells two multi-part series that don't read as series at all:

1. **Building Agentic Evals on Snowflake** — 6 parts planned, 5 published. Not on the site.
2. **The Semantic Layer, End to End** — 8 parts, complete. Site shows parts 1–5 as unrelated
   cards; parts 6–8 are missing, and the series hub still says "Coming May 6 / Coming May 13"
   for parts that have been live since May.

This is the owner's thought-leadership proof for hiring managers and recruiters, so making
the real body of work visible — and making it stay current without manual upkeep — is the
point.

## Goals

- Replace the flat list with three tiers: **Series** shelf, **Latest** (3 newest), filterable
  **Archive** (all 33).
- Make both series visible as series, with accurate progress (5/6, 8/8).
- Fix every hardcoded/stale number (`"15 essays published"`, the Semantic Layer hub's
  "Coming May 6/13").
- Show platform credit (Substack / Medium / LinkedIn) and Medium publication credit per post.
- Auto-refresh from Substack + Medium nightly via a free GitHub Action; LinkedIn-only posts
  stay manually curated in `articles.json` (no API exists to scrape).
- Keep the existing visual language exactly: near-black background, green accent, mono
  lowercase meta labels, existing CSS custom properties. No new font, no new palette.

## Non-goals

- Changing any section other than `#writing`, the nav, and the two series hub pages. In
  practice the nav itself doesn't need to change — the existing "Writing" link to `#writing`
  already works — so no nav edit is planned (my call; cheap to revisit if something specific
  was wanted here).
- A CMS, a database, or any paid service.
- Scraping LinkedIn (no public API; out of scope by the pack's own hard rule).
- Writing the evals series hub's TL;DR copy — the owner writes that (Appendix A item), the
  builder leaves a marked placeholder.

## Anti-goals (would make this a failure even if it technically works)

- Inventing or guessing a date, metric, title, or testimonial anywhere. Where a fact is
  unconfirmed, the UI must degrade gracefully (e.g. show "jun 2026" not "jun 15, 2026") rather
  than assert false precision.
- A visible "TODO" string rendered on the live page.
- Breaking the zero-setup local preview for any section *other* than Writing.
- A build or CI step that the rest of the site depends on (this project is static by design;
  the new Action is additive, not a gate).

## Constraints

- No build process, no framework, no `package.json` at the repo root today (confirmed:
  no `.github/workflows`, no `package.json`, no `vercel.json` exist yet). GitHub Pages serves
  the raw files; Vercel mirrors on push with no build command.
- Free tier only: GitHub Actions + Vercel, no paid services.
- Accessible: semantic HTML, keyboard-operable filters, visible focus states, AA contrast,
  `prefers-reduced-motion` respected.
- `index.html` has a full duplicate inline `<style>` block mirroring `styles.css` — any new
  CSS must go in both per existing project convention.

## Approaches considered

**Scope: full automated pipeline vs. redesign-only with manual data.** The pack specs a
nightly GitHub Action that scrapes Substack's API and Medium's RSS to auto-generate
`content/articles.generated.json`. This is new CI/CD surface for a project whose README
explicitly says it has none. Considered shipping only the UI + manual JSON data model first
(cheaper, zero new maintenance surface) and treating the fetcher as a later phase. **Owner
chose the full pipeline now** — build all 8 prompts in this pass.

**Data loading: `fetch()` the JSON at runtime vs. inline it into `index.html`.** Runtime
`fetch()` matches the pack exactly but breaks local `file://` preview for the Writing section
specifically (Chrome blocks local-file fetches by CORS). Inlining avoids that but requires a
sync step before every deploy, which is itself a small build step this project doesn't have
anywhere else. **Owner chose `fetch()`** — rest of the site keeps zero-setup preview;
previewing Writing section changes locally needs one extra step (e.g. `python3 -m http.server`).
This should be called out in `docs/WRITING.md` and in the main README's dev workflow note.

**Fetcher runtime: Node vs. Python.** Both are listed as options in the pack. Chose **Node**
(`.mjs`), since GitHub Actions' Node setup is zero-config and Node's built-in `fetch` covers
the Substack JSON API call; only RSS/XML parsing (Medium's feed, Substack's RSS fallback)
needs help.

**Dependencies for the fetcher.** The site's own front end ships zero dependencies by design.
That constraint is about the deployed page, not CI tooling. Decision: add one small,
zero-transitive-dependency package (e.g. `fast-xml-parser`) scoped to a `scripts/`-local
`package.json`, used only inside the GitHub Action. It never ships to the browser and never
touches `index.html`'s "no dependencies" promise.

**Schema validation.** Hand-rolled checks in a plain script rather than a JSON Schema library
+ ajv — the checks the pack wants (required fields present, no duplicate series part numbers,
no article referencing an unknown series id) are simple enough not to need one.

## Decided shape (the how)

### Data files (Prompt 1)
- `content/articles.json`, `content/series.json` — already provided, land as-is at those
  paths (currently sitting at repo root as `articles.json` / `series.json`; move into
  `content/`).
- `scripts/validate-content.mjs` — fails loud (non-zero exit, printed errors) if any article
  lacks `id`/`title`/`date`/`topic`/`links`, if a series part number is duplicated, or if an
  article references an unknown series id. Run manually and from the Action before commit;
  not wired into a "build" because none exists.
- Acceptance: running the script prints `"33 articles, 2 series, 0 errors"`.

### Data access module (Prompt 2)
- `lib/writing.js` — plain browser JS (no TypeScript; nothing in this repo transpiles),
  loaded via `<script defer src="lib/writing.js">` from `index.html`.
- Loads `content/articles.json` and, if present, `content/articles.generated.json`, merges by
  `id`, falling back to normalized-title dedupe (lowercase, strip punctuation, collapse
  whitespace). Manual fields win; generated fields fill gaps.
- Series assignment: untagged articles get tested against each `series.detectPattern` regex
  from `series.json`.
- `readMinutes` fallback: `round(wordcount / 230)`, minimum 2.
- Exposes `getSeries()`, `getLatest(n=3)`, `getArchive()`, `getStats()` as specified in the
  pack, attached to `window.Writing` (no module bundler, so no ESM import graph — one script,
  one global namespace, consistent with how the existing inline script works today).
- Excludes the Substack "coming-soon" placeholder and anything under 150 words.
- Acceptance (restated from the pack): `agentic-evals` shows 5 of 6 published; `semantic-layer`
  shows 8 of 8; `getLatest()[0].id === "right-answer-failed-eval-answer-keys"`;
  `getStats().essays === 33` (33 confirmed as correct total, including the two Feb 17, 2026
  Substack-only imports — owner decided to keep them in the Archive, shown as month+year only
  since their original date isn't confirmed).

### Nightly auto-refresh (Prompt 3)
- `scripts/fetch-writing.mjs` (Node, see Approaches above).
- Substack: `GET https://shrikantlambe.substack.com/api/v1/posts?limit=50`; RSS feed fallback
  on failure.
- Medium: parse `https://medium.com/feed/@shrikantlambe`; match to Substack items by
  normalized title; map publication host → display name per the pack's table (Towards AI,
  Data Science Collective, CodeToDeploy, AI in Plain English, or none for
  `medium.com/@shrikantlambe`).
- LinkedIn: never scraped. LinkedIn links and LinkedIn-only articles live only in the
  hand-maintained `articles.json`.
- Writes `content/articles.generated.json`; never touches `articles.json`.
- `.github/workflows/refresh-writing.yml`: cron `0 14 * * *` + `workflow_dispatch`; commits
  only if the generated file actually changed; fails soft (exit 0, leaves prior file in place)
  if both Substack sources fail.
- Acceptance: local run produces ≥31 items; a second run with no new posts produces no diff;
  the Action runs green via manual dispatch.

### Series shelf (Prompt 4)
- Two cards, Agentic Evals first, side by side ≥1024px, stacked below, rendered entirely from
  `getSeries()` — no hardcoded titles/counts in the markup.
- Per card: eyebrow ("series · 5 of 6 published" / "series · complete · 8 parts"), title,
  promise line, a dot/segment progress row with an `aria-label`, a stage track (the `stages`
  groups from `series.json`) with numbered part chips (published → link to canonical URL;
  planned → muted, "Part 6 · coming soon", not a link), two CTAs, footer meta (total read time,
  available platform icons).
- Evals Part 6 is now titled **"Passing Once Proves Nothing: The Release Loop for AI Agent
  Evals"** per the owner — update `series.json → agentic-evals.upcoming[0].title` to that
  string (ETA still unknown, stays `null`).
- Card is not one big link (multiple independent links inside); hover/focus states in the
  existing green; progress animation respects `prefers-reduced-motion`.

### Latest + Archive (Prompt 5)
- Latest: 3 cards from `getLatest(3)`, same visual card style as today; series posts get a
  small "Part 5/6 · Agentic Evals" badge linking to `#series-agentic-evals`.
- Archive: real `<button aria-pressed>` filter chips (topic + counts, "Series only" toggle),
  filter state reflected in the URL (`?topic=evals`), 8 items shown by default with an inline
  "Show all N →" expansion (no layout shift), grouped by year with a thin divider.
- Verify-flagged items with no confirmed day render month+year only — this already covers the
  two Feb 17 imports and the two LinkedIn-only posts whose exact dates the owner couldn't
  confirm this round (placeholders stay: `2026-06-15` and `2026-01-01` in the data, but the UI
  never asserts the day).
- Old hardcoded card list in `index.html` removed entirely once parity is confirmed.

### Platform badges, credits, left newsletter card (Prompt 6)
- Small monochrome platform icons per card (Substack/Medium/LinkedIn), only for platforms
  present in `links`; title links to canonical platform.
- `mediumPublication` renders as mono meta ("also in Towards AI"); distinct values also
  listed as an "As published in" text strip at the bottom of the left newsletter card.
- Left card: `getStats().essays` replaces the hardcoded "15", third stat "2 series" added,
  "3 platforms" computed.
- Secondary link added: **"Subscribe on LinkedIn ↗"** →
  `https://www.linkedin.com/build-relation/newsletter-follow?entityUrn=7438338337674883072`
  (owner-confirmed URL).
- "Read the Semantic Layer series" button replaced with two compact links scrolling to each
  series card.
- `press` field support added to the schema/renderer (outlet + url → "Featured in <outlet> ↗"
  badge) for `garbage-in-perfect-score-out-why`, but renders nothing: **The Data Wire piece
  isn't published yet** (owner-confirmed). Leave the field empty in `articles.json`; do not
  render a badge or a visible TODO.

### Series hub pages (Prompt 7)
- `/tdb_semantic_layer_series/index.html`: header becomes "8 issues · Complete" (drop "Updated
  every Tuesday"); parts #7 and #8 move from "Coming May 6/13" to published, linking to their
  real URLs from `articles.json` (#7 Substack, #8 LinkedIn, title "The Risk of AI in Your Data
  Org Isn't the Model"); every row gets available platform links; render from
  `series.json` + `articles.json` where feasible instead of hardcoded HTML, keeping the
  existing light-card-on-dark-page visual treatment described in `CLAUDE.md`.
- New `/series/agentic-evals/index.html`: same template/visual style as the semantic layer
  hub (static folder, works identically on GitHub Pages and Vercel — no routing config
  needed). Includes title, promise line, a 4-line TL;DR block marked
  `<!-- TODO: owner writes TL;DR -->` (left for the owner, per Appendix A — not written here),
  "How to use this guide" by stage, and all 6 parts with status (5 published, Part 6 "coming
  soon," title now known).
- `<link rel="canonical">` + Open Graph tags on both hubs (image = Part 1's cover image from
  `articles.generated.json` if available).

### SEO, polish, QA, maintenance doc (Prompt 8)
- JSON-LD on the home page: `Blog` with `blogPost` for the 6 latest; `CreativeWorkSeries` per
  series with `hasPart`.
- `<link rel="alternate" type="application/rss+xml">` pointing at the Substack feed.
- Responsive QA at 375/768/1280/1536px (series cards stack, chips wrap, sticky card unsticks
  under 1024px) — done with the project's existing Playwright MCP visual-QA workflow per
  `CLAUDE.md`, not assumed from reading CSS.
- Lighthouse pass (performance/accessibility/best-practices/SEO), fix anything under 90.
- Link-check script over `articles.json`, report broken links rather than deleting them.
- `docs/WRITING.md` (≤1 page): how posts appear automatically, how to add a LinkedIn-only post
  or a new series, the `"Part N of M: <Series>"` auto-detect convention, how to trigger the
  Action manually, and the one-extra-step local-preview note for this section.

### Documentation updates (CLAUDE.md, README)
A builder-check pass on this doc flagged that CLAUDE.md — the file governing how Claude Code
(and any future session) operates on this repo — currently asserts things this design makes
untrue: "no build step, no `package.json`, and no CI/CD pipeline," and "no server needed" for
local preview. The owner confirmed CLAUDE.md should be updated as part of this work, not left
stale. Scope of the update:
- Correct the three stale claims above to describe the new, additive reality (a GitHub Action
  exists now, scoped to refreshing Writing content; a `scripts/`-local `package.json` exists,
  scoped to that Action; local preview needs one extra step only for the Writing section).
- Add short notes on the new directories (`scripts/`, `content/`, `lib/`, `series/`,
  `.github/workflows/`) to the "Files" section.
- Note that `content/articles.json` is parsed at runtime (unlike `projects.json`, which
  CLAUDE.md already documents as *not* parsed at runtime) — these are two sibling data files
  with opposite conventions, and that difference should be explicit so it doesn't read as an
  inconsistency later.
- A one-line mention of `docs/WRITING.md` as the detailed maintenance doc, parallel to how
  CLAUDE.md already points at other reference docs.
- README's dev-workflow note gets the same one-extra-step-for-Writing caveat.

## Owner-confirmed facts baked into this design

- LinkedIn newsletter URL: `https://www.linkedin.com/build-relation/newsletter-follow?entityUrn=7438338337674883072`
- Evals Part 6 title: "Passing Once Proves Nothing: The Release Loop for AI Agent Evals"
- The Data Wire piece: not yet published → press badge built but unrendered
- Feb 17, 2026 Substack imports: kept in the Archive (33-article total stands)
- CLAUDE.md gets updated as part of this work (scope above), not left stale

## Open items left as graceful TODOs (not blocking)

- Exact publish day for "Salesforce Just Made Itself Headless" and "The AI Journey Doesn't
  Start With AI" — both LinkedIn-only, placeholder dates stay in `articles.json`, UI shows
  month+year only.
- Evals Part 6 ETA — stays `null` until known.
- Whether to cross-post Semantic Layer Part 8 and the Salesforce piece to Substack for a
  single canonical home — owner's call, no action taken.
- The evals series hub's 4-line TL;DR — owner writes it; builder leaves the marked placeholder.

## What's left to the builder

- Exact DOM structure/CSS for the series cards, chips, and badges, within the existing
  design-token system (`--bg`, `--accent`, `--mono`, etc.) — no new tokens, no new font.
- Precise RSS-parsing logic and which npm package to vendor into `scripts/package.json`.
- Exact JSON-LD field mapping and OG image fallback behavior.
- File-by-file sequencing — the pack's own Prompt 1→8 order with its acceptance criteria is
  the intended delivery phasing and should be followed as such.
