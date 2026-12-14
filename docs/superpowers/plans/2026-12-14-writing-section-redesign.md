# Writing Section Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Writing section's flat, stale 15-card list with a data-driven Series shelf / Latest / Archive layout backed by `content/articles.json` + `content/series.json`, add a nightly GitHub Action that auto-refreshes the data from Substack and Medium, fix both series hub pages, and bring SEO/docs up to date — all on the existing static HTML/CSS/JS stack with no build step for the deployed site itself.

**Architecture:** A pure, dual-environment (Node + browser) data module (`lib/writing-data.js`) merges manual and auto-fetched JSON into series/latest/archive views; a separate browser-only render module (`lib/writing-render.js`) builds the DOM from those views. A Node fetcher script, run nightly by a GitHub Action, writes `content/articles.generated.json`; the browser merges it with `content/articles.json` at runtime via `fetch()`. Both series hub pages become static HTML kept in sync with the same data by hand (semantic layer hub) or by this plan's one-time build (new evals hub).

**Tech Stack:** Plain HTML/CSS/JS (no framework, no bundler), Node.js (built-in `fetch`, `node:test`, `node:assert/strict`) for scripts and their tests, one scoped npm dependency (`fast-xml-parser`) inside `scripts/package.json` for the GitHub Action only, GitHub Actions (free tier), Vercel (auto-deploy on push, no build command).

**Spec:** `docs/superpowers/specs/2026-12-14-writing-section-redesign-design.md` (design doc) and `DATA_BRIEF_PROMPT_PACK.md` (source prompt pack). Read both before implementing; this plan argues from them and does not repeat facts they already establish.

## Global Constraints

- No new font, no new color palette. Reuse existing CSS custom properties only (`--bg`, `--bg-1`, `--fg`, `--fg-1`, `--fg-2`, `--accent`, `--line`, `--mono`, `--sans`, etc. from `styles.css:1-11`).
- Any new or changed CSS rule goes in both `styles.css` and `index.html`'s inline `<style>` block (the two must stay identical per `CLAUDE.md`'s Architecture section).
- No npm dependency anywhere the browser loads. A dependency is permitted only inside `scripts/package.json`, used solely by the GitHub Action's Node scripts — never referenced from `index.html` or any file served to a visitor.
- No root `package.json`, no bundler, no transpile step. Browser-loaded JS files (`lib/writing-data.js`, `lib/writing-render.js`) are plain `<script>` tags, not ES modules — `lib/writing-data.js` must work both as a browser global (`window.Writing`) and as a Node `require()`-able CommonJS module from the same file, with no build step converting between the two.
- Never invent or guess a date, title, or metric. Any article flagged `"verify"` in `content/articles.json` with no confirmed day renders month+year only (e.g. "jun 2026"), never a fabricated day.
- Never render a visible "TODO" string in page text content. An HTML comment (e.g. `<!-- TODO: owner writes TL;DR -->`) is fine — it never reaches `textContent`.
- Keyboard-operable, visible `:focus-visible`, AA contrast, and `prefers-reduced-motion` respected throughout any new interactive element (chips, filters, progress animation).
- Per `CLAUDE.md`'s Visual QA Workflow: after any task that touches layout, CSS, or animation, screenshot at a desktop width (~1440px) and a mobile width (~390px) with Playwright before marking that task done, and check more than one state (scroll position, hover, filter-expanded) for anything scroll-triggered, timed, or hover-driven. Don't infer the result from the CSS alone.
- GitHub Pages and Vercel both deploy on push with no build command today; nothing in this plan may introduce a step the deployed site itself depends on at request time beyond `fetch()`-ing static JSON files it already ships.
- Any step that pushes a commit to `main`, or manually triggers the GitHub Action (which itself may commit), affects shared state and needs the user's explicit go-ahead first — never run it unprompted mid-plan.
- End every commit message with the attribution trailer already established for this session: `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`. Match the repo's existing commit style (plain imperative subject line, no `feat:`/`fix:` prefixes — see `git log`).

## Review Focus

- An article missing optional fields (no `summary`, no `readMinutes`, no `mediumPublication`, no `series`) must render without crashing or showing the literal string `"undefined"` anywhere → tested in Task 2.
- `content/articles.generated.json` not existing yet (true today, before the Action has ever run) must not break the merge — the data layer falls back to `content/articles.json` alone → tested in Task 2.
- An unknown or malformed `?topic=` value in the URL (e.g. `?topic=doesnotexist`) must fall back to "All" rather than silently rendering zero results → tested in Task 7.
- Keyboard-only navigation must reach every series part chip and every archive filter button, in order, with a visible focus ring → checked in Tasks 5 and 7's Playwright verification.
- `prefers-reduced-motion: reduce` must disable the series shelf's progress-dot animation → checked in Task 5's Playwright verification.

---

### Task 1: Land content files and the validator

**Files:**
- Create: `content/articles.json` (moved from repo-root `articles.json`)
- Create: `content/series.json` (moved from repo-root `series.json`)
- Create: `scripts/validate-content.mjs`
- Test: `scripts/validate-content.test.mjs`
- Delete: `articles.json`, `series.json` (repo root)

**Interfaces:**
- Produces: `validate(articles: Article[], series: Series[]): string[]` (list of human-readable error strings, empty = valid), exported via `module.exports` from `scripts/validate-content.mjs`. Later tasks' tooling may reuse it; none currently do.
- The CLI entry point (bottom of the same file, guarded by `require.main === module`) reads `content/articles.json` + `content/series.json`, calls `validate()`, prints `"${articles.length} articles, ${series.length} series, ${errors.length} errors"`, and exits `1` if any errors else `0`.

- [ ] **Step 1: Write the failing test**

```js
// scripts/validate-content.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from './validate-content.mjs';

const series = [{ id: 'evals' }];

test('valid data has no errors', () => {
  const articles = [{ id: 'a', title: 'T', date: '2026-01-01', topic: 'evals', links: {} }];
  assert.deepEqual(validate(articles, series), []);
});

test('missing required field is reported', () => {
  const articles = [{ id: 'a', title: 'T', date: '2026-01-01', links: {} }]; // no topic
  assert.equal(validate(articles, series).length, 1);
});

test('duplicate part number within a series is reported', () => {
  const articles = [
    { id: 'a', title: 'A', date: '2026-01-01', topic: 'evals', links: {}, series: 'evals', part: 1 },
    { id: 'b', title: 'B', date: '2026-01-02', topic: 'evals', links: {}, series: 'evals', part: 1 },
  ];
  assert.equal(validate(articles, series).length, 1);
});

test('reference to an unknown series id is reported', () => {
  const articles = [{ id: 'a', title: 'A', date: '2026-01-01', topic: 'evals', links: {}, series: 'ghost' }];
  assert.equal(validate(articles, series).length, 1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/validate-content.test.mjs`
Expected: FAIL (`validate-content.mjs` does not exist / has no export `validate`)

- [ ] **Step 3: Implement `validate(articles, series)` in `scripts/validate-content.mjs`**

Required fields per article: `id`, `title`, `date`, `topic`, `links`. Track seen `(series, part)` pairs to catch duplicates. Track series ids from `series[].id` to catch unknown references. Add the CLI block described in Interfaces.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/validate-content.test.mjs`
Expected: PASS (4/4)

- [ ] **Step 5: Move the real content files and verify the CLI**

Move repo-root `articles.json` → `content/articles.json`, `series.json` → `content/series.json`. Run: `node scripts/validate-content.mjs`
Expected stdout: `33 articles, 2 series, 0 errors`, exit code `0`.

- [ ] **Step 6: Apply the two owner-confirmed data edits**

In `content/articles.json`, add `"datePrecision": "month"` to the 4 articles whose `verify` note says the exact day is unconfirmed/a placeholder: `salesforce-just-made-itself-headless`, `the-ai-journey-doesnt-start-with-ai`, `is-metadata-really-the-new-ai-infrastructure`, `ai-driven-analytics-experience-design`. This is the field Task 2's `formatDate` reads to decide whether to show a day — do not infer it from the `verify` text at render time, since some `verify` notes are about other things (e.g. a truncated title, an existing Medium URL to keep) and don't mean the date is wrong.

In `content/series.json`, set `agentic-evals.upcoming[0].title` to `"Passing Once Proves Nothing: The Release Loop for AI Agent Evals"` (owner-confirmed; currently `"Part 6 (title TBD)"`). `eta` stays `null`.

Run `node scripts/validate-content.mjs` again to confirm it still reports `0 errors`.

- [ ] **Step 7: Commit**

```bash
git add content/articles.json content/series.json scripts/validate-content.mjs scripts/validate-content.test.mjs
git rm articles.json series.json
git commit -m "$(cat <<'EOF'
Land Writing section content files under content/ with a validator

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Pure data layer — `lib/writing-data.js`

**Files:**
- Create: `lib/writing-data.js`
- Test: `lib/writing-data.test.mjs`

**Interfaces:**
- File structure: all functions defined as plain `function` declarations; at the bottom, `const api = { normalizeTitle, computeReadMinutes, assignSeries, mergeArticles, getSeries, getLatest, getArchive, getStats, resolveTopicFilter }; if (typeof module !== 'undefined' && module.exports) { module.exports = api; } else { window.Writing = api; }`. `resolveTopicFilter` is a stub in this task (see Task 7, which extends this same file) — implement it now as `resolveTopicFilter(topic, knownTopics) { return knownTopics.includes(topic) ? topic : 'All'; }` since it has no DOM dependency and belongs with the other pure functions.
- Produces (consumed by Tasks 5–8 in the browser, and directly importable in Node for tests):
  - `normalizeTitle(title: string): string` — lowercase, strip punctuation, collapse whitespace.
  - `computeReadMinutes(article: {readMinutes?: number, wordcount?: number}): number` — returns `article.readMinutes` if present, else `Math.max(2, Math.round(article.wordcount / 230))`.
  - `assignSeries(article: Article, seriesList: Series[]): {series?: string, part?: number}` — if `article.series` already set, return it unchanged; else test `article.summary` (and `article.title` as fallback) against each `series.detectPattern` (a string regex source) and return the first match's `{series: series.id, part: Number(match[1])}`, else `{}`.
  - `mergeArticles(manual: Article[], generated: Article[], seriesList: Series[] = []): Article[]` — merge by `id`; for items without a matching `id`, dedupe by `normalizeTitle(title)`; manual fields win on conflict, generated fields fill `undefined` gaps; excludes any item whose `id === 'coming-soon'` or whose `wordcount` is defined and `< 150`; for every resulting article that still has no `.series`, calls `assignSeries(article, seriesList)` and applies the result. In practice every article in today's `content/articles.json` already has `series`/`part` set by hand, so this fallback only matters for new posts that arrive through `content/articles.generated.json` without manual tagging yet.
  - `getSeries(articles: Article[], seriesList: Series[]): SeriesView[]` — one entry per `seriesList` item, in `series.order`, each `{ id, title, shortTitle, promise, accent, stages, hubPath, publishedCount, plannedParts, status, parts: PartView[] (sorted by part, published ones from articles, planned ones from series.upcoming), nextUpcoming, firstPart, latestPart }`.
  - `getLatest(articles: Article[], n = 3): Article[]` — newest by `date` descending, first `n`, series posts included.
  - `getArchive(articles: Article[]): { items: Article[], topicCounts: Record<string, number> }` — `items` newest first; `topicCounts` maps topic → count across all articles.
  - `getStats(articles: Article[], seriesList: Series[]): { essays: number, platforms: number, series: number }` — `essays = articles.length`; `platforms` = count of distinct keys across every `article.links`; `series = seriesList.length`.
  - `formatDate(article: {date: string, datePrecision?: 'day'|'month'}): string` — if `datePrecision === 'month'`, returns lowercase `"mon yyyy"` (e.g. `"jun 2026"`); otherwise returns lowercase `"mon d, yyyy"` (e.g. `"dec 13, 2026"`), matching the date format already used by the site's existing cards. **Tasks 6 and 7, the only places a per-article date renders, must call this instead of reading `article.date` directly** (Tasks 9 and 10 build static hub pages that show part numbers and status, not dates, so they're unaffected) — this is what makes the anti-goal "never assert false precision" actually hold at render time, not just in the data.

- [ ] **Step 1: Write the failing tests**

```js
// lib/writing-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as Writing from './writing-data.js';

const articles = JSON.parse(readFileSync(new URL('../content/articles.json', import.meta.url))).articles;
const series = JSON.parse(readFileSync(new URL('../content/series.json', import.meta.url))).series;
const merged = Writing.mergeArticles(articles, [], series); // Review Focus: generated file absent

test('getSeries reports agentic-evals as 5 of 6 and semantic-layer as 8 of 8', () => {
  const views = Writing.getSeries(merged, series);
  const evals = views.find(s => s.id === 'agentic-evals');
  const semantic = views.find(s => s.id === 'semantic-layer');
  assert.equal(evals.publishedCount, 5);
  assert.equal(evals.plannedParts, 6);
  assert.equal(semantic.publishedCount, 8);
  assert.equal(semantic.plannedParts, 8);
});

test('getLatest returns the newest post first', () => {
  assert.equal(Writing.getLatest(merged, 3)[0].id, 'right-answer-failed-eval-answer-keys');
});

test('getStats counts all 33 articles and both series', () => {
  const stats = Writing.getStats(merged, series);
  assert.equal(stats.essays, 33);
  assert.equal(stats.series, 2);
});

test('mergeArticles works with an empty generated list (Review Focus: file not present yet)', () => {
  assert.equal(merged.length, 33);
});

test('an article missing optional fields does not crash getArchive or render as "undefined" (Review Focus)', () => {
  const minimal = [{ id: 'x', title: 'X', date: '2026-01-01', topic: 'evals', links: { substack: 'https://x' } }];
  const { items } = Writing.getArchive(minimal);
  assert.equal(items[0].summary, undefined);
  assert.doesNotThrow(() => Writing.computeReadMinutes(items[0]));
});

test('resolveTopicFilter falls back to All for an unknown topic', () => {
  assert.equal(Writing.resolveTopicFilter('doesnotexist', ['evals', 'agents']), 'All');
  assert.equal(Writing.resolveTopicFilter('evals', ['evals', 'agents']), 'evals');
});

test('formatDate shows month+year only when datePrecision is month, full date otherwise', () => {
  assert.equal(Writing.formatDate({ date: '2026-06-15', datePrecision: 'month' }), 'jun 2026');
  assert.equal(Writing.formatDate({ date: '2026-12-13' }), 'dec 13, 2026');
});

test('mergeArticles auto-assigns a series to an untagged generated article via detectPattern', () => {
  const generated = [{ id: 'new-post', title: 'New Post', date: '2026-12-20', topic: 'evals',
    summary: 'Part 6 of 6: Building Agentic Evals on Snowflake. ...', links: { substack: 'https://x' } }];
  const result = Writing.mergeArticles([], generated, series);
  assert.equal(result[0].series, 'agentic-evals');
  assert.equal(result[0].part, 6);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test lib/writing-data.test.mjs`
Expected: FAIL (`writing-data.js` does not exist)

- [ ] **Step 3: Implement the functions listed in Interfaces, in `lib/writing-data.js`**

One line on the one non-obvious piece: `assignSeries` tests the regex from `series.detectPattern` (a string, so `new RegExp(pattern)`) against `article.summary ?? article.title`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test lib/writing-data.test.mjs`
Expected: PASS (8/8)

- [ ] **Step 5: Commit**

```bash
git add lib/writing-data.js lib/writing-data.test.mjs
git commit -m "$(cat <<'EOF'
Add pure data layer for the Writing section (series/latest/archive/stats)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Fetcher parsing logic and `scripts/package.json`

**Files:**
- Create: `scripts/package.json`
- Create: `scripts/fetch-writing.mjs`
- Test: `scripts/fetch-writing.test.mjs`

**Interfaces:**
- `scripts/package.json`: `{ "name": "writing-fetcher", "private": true, "type": "module", "dependencies": { "fast-xml-parser": "^4" } }` — scoped to this directory only; the Action's workflow (Task 4) runs `npm install` inside `scripts/` before invoking the fetcher. Never referenced from `index.html`.
- Produces (pure functions, no network I/O, consumed by Task 4's `main()` in the same file):
  - `mapSubstackPost(raw: object): Article` — `{ id: raw.slug, title: raw.title, date: raw.post_date.slice(0,10), summary: raw.subtitle || raw.description, coverImage: raw.cover_image, wordcount: raw.wordcount, links: { substack: raw.canonical_url }, tags: (raw.postTags||[]).map(t => t.name) }`. (`title` was missing from this mapping in an earlier draft — a plan defect caught during Task 3's implementation, since `matchMediumToSubstack` needs `article.title` to match on, and every downstream consumer expects one. Fixed here for anyone reading this plan later.)
  - `parseMediumRss(xmlText: string): {title: string, link: string, pubDate: string}[]` — uses `fast-xml-parser`'s `XMLParser` to read the feed's `<item>` entries.
  - `publicationFromUrl(url: string): string | null` — exact table: `pub.towardsai.net` → `"Towards AI"`, `ai.plainenglish.io` → `"AI in Plain English"`, `medium.com/data-science-collective` → `"Data Science Collective"`, `medium.com/codetodeploy` → `"CodeToDeploy"`, `medium.com/@shrikantlambe` → `null`.
  - `inferTopic(tags: string[], topicMap: Record<string,string>): string` — small editable map at the top of the file: `{Evals: 'evals', 'LLM Evals': 'evals', 'Semantic Layer': 'semantic layer', AIAgents: 'agents', agents: 'agents', 'Data Engineering': 'data engineering'}`, default `"AI tools"`.
  - `matchMediumToSubstack(substackItems: Article[], mediumItems: {title,link}[]): void` — mutates `substackItems` in place: for each Medium item, find the Substack item whose `normalizeTitle(title)` matches (reuse `require('../lib/writing-data.js').normalizeTitle`), and if found set `.links.medium = link.split('?')[0]` and `.mediumPublication = publicationFromUrl(link)`.

- [ ] **Step 1: Write the failing tests**

```js
// scripts/fetch-writing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapSubstackPost, parseMediumRss, publicationFromUrl, inferTopic, matchMediumToSubstack } from './fetch-writing.mjs';

test('mapSubstackPost maps the fields the pack specifies', () => {
  const a = mapSubstackPost({ slug: 'foo', title: 'Foo', subtitle: 'Sub', post_date: '2026-12-13T00:00:00Z', wordcount: 1000, cover_image: 'c.png', canonical_url: 'https://x/p/foo', postTags: [{ name: 'Evals' }] });
  assert.equal(a.id, 'foo');
  assert.equal(a.date, '2026-12-13');
  assert.equal(a.links.substack, 'https://x/p/foo');
});

test('parseMediumRss reads item titles and links from a feed fixture', () => {
  const xml = `<rss><channel><item><title>Hello World</title><link>https://medium.com/@x/hello-1</link><pubDate>Mon, 01 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
  const items = parseMediumRss(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Hello World');
});

test('publicationFromUrl maps known hosts/paths and returns null for the bare profile', () => {
  assert.equal(publicationFromUrl('https://pub.towardsai.net/foo'), 'Towards AI');
  assert.equal(publicationFromUrl('https://medium.com/codetodeploy/foo'), 'CodeToDeploy');
  assert.equal(publicationFromUrl('https://medium.com/@shrikantlambe/foo'), null);
});

test('inferTopic maps tags to the editable topic map, defaulting to AI tools', () => {
  assert.equal(inferTopic(['Evals'], {}), 'evals');
  assert.equal(inferTopic(['Unknown'], {}), 'AI tools');
});

test('matchMediumToSubstack sets links.medium and mediumPublication by normalized title', () => {
  const substackItems = [{ id: 'hello-world', title: 'Hello, World!', links: {} }];
  matchMediumToSubstack(substackItems, [{ title: 'hello world', link: 'https://medium.com/codetodeploy/hello-1?source=x' }]);
  assert.equal(substackItems[0].links.medium, 'https://medium.com/codetodeploy/hello-1');
  assert.equal(substackItems[0].mediumPublication, 'CodeToDeploy');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd scripts && npm install && node --test fetch-writing.test.mjs`
Expected: FAIL (`fetch-writing.mjs` does not exist)

- [ ] **Step 3: Implement the functions listed in Interfaces, in `scripts/fetch-writing.mjs`**

Import `normalizeTitle` from `../lib/writing-data.js` via `require` (this file stays CommonJS-importable per Task 2's dual-export pattern, even though this script itself is ESM — use `createRequire(import.meta.url)`). Do not implement `main()` yet — that's Task 4.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd scripts && node --test fetch-writing.test.mjs`
Expected: PASS (5/5)

- [ ] **Step 5: Commit**

```bash
git add scripts/package.json scripts/package-lock.json scripts/fetch-writing.mjs scripts/fetch-writing.test.mjs
git commit -m "$(cat <<'EOF'
Add fetcher parsing logic for Substack/Medium, scoped to scripts/

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Fetcher orchestration and the nightly GitHub Action

**Files:**
- Modify: `scripts/fetch-writing.mjs` (add `main()`)
- Create: `.github/workflows/refresh-writing.yml`

**Interfaces:**
- Produces: `main()` — fetches `https://shrikantlambe.substack.com/api/v1/posts?limit=50`; on failure, falls back to parsing `https://shrikantlambe.substack.com/feed` as RSS (reuse `parseMediumRss`-style parsing, generalized); maps each via `mapSubstackPost`; fetches `https://medium.com/feed/@shrikantlambe`, parses via `parseMediumRss`, runs `matchMediumToSubstack`; sets each item's `topic` via `inferTopic` when absent; writes the resulting array as `{ "generated_at": <ISO timestamp>, "articles": [...] }` to `content/articles.generated.json`. If both Substack sources fail, `main()` logs the error and exits `0` without touching the existing file (fail-soft).
- Consumes: Task 3's pure functions, Task 1's `content/articles.json` is **not** read here (generated and manual files stay independent per the design doc).

- [ ] **Step 1: Write the failing test for fail-soft behavior**

```js
// append to scripts/fetch-writing.test.mjs
test('main() leaves the existing generated file in place when both Substack sources fail', async () => {
  const before = existsSync('content/articles.generated.json') ? readFileSync('content/articles.generated.json', 'utf8') : null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  const exitCode = await main();
  globalThis.fetch = originalFetch;
  assert.equal(exitCode, 0);
  const after = existsSync('content/articles.generated.json') ? readFileSync('content/articles.generated.json', 'utf8') : null;
  assert.equal(before, after);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd scripts && node --test fetch-writing.test.mjs`
Expected: FAIL (`main` not exported / not defined)

- [ ] **Step 3: Implement `main()` as described in Interfaces**

Export it alongside the Task 3 functions. Make `fetch` an overridable global (already true in Node 18+) so the test above can stub it without a mocking library.

- [ ] **Step 4: Run test to verify it passes, then run the real fetcher once**

Run: `cd scripts && node --test fetch-writing.test.mjs` → PASS
Run: `node scripts/fetch-writing.mjs` (live network call) → expect `content/articles.generated.json` written with ≥31 items
Run it again immediately → expect no diff (`git diff --stat content/articles.generated.json` empty)

- [ ] **Step 5: Add the GitHub Action**

```yaml
# .github/workflows/refresh-writing.yml
name: Refresh Writing content
on:
  schedule:
    - cron: '0 14 * * *'
  workflow_dispatch: {}
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm install
        working-directory: scripts
      - run: node fetch-writing.mjs
        working-directory: scripts
      - run: |
          if ! git diff --quiet -- content/articles.generated.json; then
            git config user.name "github-actions[bot]"
            git config user.email "github-actions[bot]@users.noreply.github.com"
            git add content/articles.generated.json
            git commit -m "chore(writing): refresh article index"
            git push
          fi
```

- [ ] **Step 6: Tell the user the Action exists and ask before triggering it**

This workflow will commit to `main` when it finds new posts. Before running `gh workflow run refresh-writing.yml` or merging this to `main` where the cron can fire, confirm with the user — do not trigger it unprompted (Global Constraints).

- [ ] **Step 7: Commit**

```bash
git add scripts/fetch-writing.mjs scripts/fetch-writing.test.mjs .github/workflows/refresh-writing.yml content/articles.generated.json
git commit -m "$(cat <<'EOF'
Add main() fetcher orchestration and the nightly refresh-writing Action

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Series shelf UI

**Files:**
- Modify: `index.html` (Writing section markup, `<script>` tags)
- Create: `lib/writing-render.js` (`renderSeriesShelf` only, for now)
- Modify: `styles.css` and the inline `<style>` block

**Interfaces:**
- Produces: `renderSeriesShelf(container: HTMLElement, seriesViews: SeriesView[]): void` — builds the two series cards as DOM nodes and appends them to `container`. Each card's outer element gets `id="series-${seriesView.id}"` (e.g. `id="series-agentic-evals"`) — **Task 6 and Task 8 depend on this exact id pattern** for their anchor links.
- Consumes: `window.Writing.getSeries()` from Task 2's `lib/writing-data.js`.
- Bootstrap script (small, inline or in `lib/writing-render.js`): on load, `fetch('content/articles.json')` and, separately, `fetch('content/articles.generated.json').catch(() => ({ok:false}))` (tolerate 404 — Review Focus case already covered by Task 2, but the browser fetch call itself must not throw unhandled), merge via `Writing.mergeArticles(manual, generated, seriesList)`, then call `renderSeriesShelf`. This same `merged`/`seriesList` pair is reused by Tasks 6, 7, and 8 — compute it once in the bootstrap script, not per-section.

- [ ] **Step 1: Add the markup skeleton**

In `index.html`, inside `.writing-wrap`, before `.post-list`, add `<div id="series-shelf" class="series-shelf" aria-label="Writing series"></div>`.

- [ ] **Step 2: Implement `renderSeriesShelf` in `lib/writing-render.js`**

Per card: eyebrow text (`"series · N of M published"` or `"series · complete · M parts"` from `publishedCount`/`plannedParts`/`status`), `<h3>` title, `<p>` promise, a progress row of `plannedParts` spans (filled for published, hollow for planned) wrapped in an element with `aria-label="${publishedCount} of ${plannedParts} parts published"`, a stage track built from `seriesView.stages` with numbered chips (`<a>` for published parts linking to the canonical URL, `<span class="muted">Part N · coming soon</span>` for planned), two CTA links, and a footer with total read time (`sum of readMinutes across published parts`) and available platform names. The outer card element is not itself a link — only the chips and CTAs are.

- [ ] **Step 3: Wire the bootstrap script and script tags in `index.html`**

Add `<script defer src="lib/writing-data.js"></script>` and `<script defer src="lib/writing-render.js"></script>` before the existing end-of-body script, plus the small bootstrap call described in Interfaces.

- [ ] **Step 4: Add CSS to both `styles.css` and the inline block**

`.series-shelf` (grid, 2 columns ≥1024px via existing breakpoint convention, 1 column below), `.series-card`, `.series-eyebrow` (mono, `--accent`), `.series-progress` dot/segment styling, `.stage-track`, `.stage-chip` published/planned/hover/focus states — all using existing tokens only. Progress-dot transition wrapped in `@media (prefers-reduced-motion: no-preference)`.

- [ ] **Step 5: Playwright verification**

Screenshot desktop (~1440px) and mobile (~390px). Confirm both cards render from data (temporarily set `plannedParts` to 7 in `content/series.json`, reload, confirm 7 dots appear, then revert). Tab through the page and confirm every chip/CTA receives visible focus in order. Emulate `prefers-reduced-motion: reduce` and confirm the progress animation is absent/instant.

- [ ] **Step 6: Commit**

```bash
git add index.html lib/writing-render.js styles.css
git commit -m "$(cat <<'EOF'
Add the Series shelf to the Writing section, rendered from series.json

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Latest section UI

**Files:**
- Modify: `index.html`
- Modify: `lib/writing-render.js` (add `renderLatest`)
- Modify: `styles.css` / inline block

**Interfaces:**
- Produces: `renderLatest(container: HTMLElement, latestArticles: Article[]): void`.
- Consumes: `window.Writing.getLatest(merged, 3)`; Task 5's `id="series-${id}"` anchors for the series badge link.

- [ ] **Step 1: Add markup skeleton**

`<section id="latest-section" aria-labelledby="latest-heading"><h3 id="latest-heading">Latest</h3><div class="latest-eyebrow"></div><div id="latest-list"></div></section>` after the series shelf.

- [ ] **Step 2: Implement `renderLatest`**

Reuse the existing `.post`/`.p-top`/`.p-title`/`.p-excerpt` classes for each card. Build the `.p-top` meta text as `` `${Writing.formatDate(article)} · ${article.readMinutes} min` `` — **use `formatDate`, not raw `article.date`** (see Task 2's note on this). If `article.series` is set, prepend a small badge `<a href="#series-${article.series}" class="series-badge">Part ${article.part}/${plannedParts} · ${shortTitle}</a>` before the title (look up `plannedParts`/`shortTitle` from the series list passed alongside).

- [ ] **Step 3: Wire it into the bootstrap script, set the eyebrow text to `"latest · updated ${newest article's date}"`.**

- [ ] **Step 4: CSS for `.series-badge` in both files.**

- [ ] **Step 5: Playwright verification**

Screenshot desktop and mobile. Confirm the newest post (`right-answer-failed-eval-answer-keys`, dated Dec 13, 2026) appears first with its series badge, and that the badge link scrolls to the matching series card.

- [ ] **Step 6: Commit**

```bash
git add index.html lib/writing-render.js styles.css
git commit -m "$(cat <<'EOF'
Add the Latest section, replacing the top of the old hardcoded post list

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Archive section — filters, URL state, expand

**Files:**
- Modify: `index.html`
- Modify: `lib/writing-render.js` (add `renderArchive`)
- Modify: `styles.css` / inline block

**Interfaces:**
- Produces: `renderArchive(container: HTMLElement, archive: {items, topicCounts}, initialTopic: string): void` — builds filter chips as real `<button aria-pressed="true|false">`, a year-grouped list (8 items shown by default, "Show all N →" expands inline with no layout shift — expand by changing a class, not by animating height), and wires click/keyboard handlers that call `Writing.resolveTopicFilter` and update the URL via `history.replaceState(null, '', url)`.
- Consumes: `window.Writing.getArchive()`, `window.Writing.resolveTopicFilter` (Task 2), old hardcoded `.post-list` items being removed once this renders correctly (remove them in Step 4 of this task).

- [ ] **Step 1: Write the failing test for URL-topic resolution** *(this exercises Task 2's `resolveTopicFilter`, already implemented — this step just confirms the Review Focus case end-to-end with the real topic list)*

```js
// append to lib/writing-data.test.mjs
test('resolveTopicFilter falls back to All for the real archive topic list (Review Focus)', () => {
  const { topicCounts } = Writing.getArchive(merged);
  const topics = Object.keys(topicCounts);
  assert.equal(Writing.resolveTopicFilter('garbage', topics), 'All');
});
```

Run: `node --test lib/writing-data.test.mjs` → expect PASS already (no new production code needed here, just confirming coverage before building the DOM layer on top of it).

- [ ] **Step 2: Add markup skeleton**

`<section id="archive-section" aria-labelledby="archive-heading"><h3 id="archive-heading">Archive</h3><div class="archive-eyebrow"></div><div class="filter-chips" id="archive-filters"></div><div id="archive-list"></div><button id="archive-show-all" class="chip">Show all</button></section>`.

- [ ] **Step 3: Implement `renderArchive`**

Chips: `"All"` + each topic with its count from `topicCounts`, plus a `"Series only"` toggle. Use existing `.chip`/`.chip.active` classes (`styles.css:211-215`) but render them as real `<button type="button" aria-pressed="...">` rather than plain divs. Year dividers: `<div class="year-divider">2026</div>` inserted whenever an item's year changes (group by the real `article.date`'s year — only the *displayed* day/month is affected by `datePrecision`, not the grouping). Per-item meta text uses `Writing.formatDate(article)`, same as Task 6. Read the initial topic via `new URLSearchParams(location.search).get('topic')`, resolve it with `Writing.resolveTopicFilter`, and reflect the chosen topic back into the URL on every chip click.

- [ ] **Step 4: Remove the old hardcoded `.post-list` markup from `index.html`** now that Latest + Archive cover the same content from data.

- [ ] **Step 5: CSS for `.year-divider` and the show-all expand state (no reflow jump) in both files.**

- [ ] **Step 6: Playwright verification**

Load the page with `?topic=evals` → confirm pre-filtered on load. Load with `?topic=garbage` → confirm it falls back to "All" with the full list showing, not an empty state. Click a chip with the mouse, then Tab+Enter to another chip, confirming `aria-pressed` flips and focus stays visible. Expand "Show all" and screenshot immediately before/after to confirm no layout shift.

- [ ] **Step 7: Commit**

```bash
git add index.html lib/writing-data.js lib/writing-data.test.mjs lib/writing-render.js styles.css
git commit -m "$(cat <<'EOF'
Add the filterable Archive and remove the old hardcoded post list

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Platform badges, publication credits, left newsletter card

**Files:**
- Modify: `index.html` (left `.nl-card` markup)
- Modify: `lib/writing-render.js` (add `renderPlatformBadges`, call it from `renderLatest` and `renderArchive`; add `renderNewsletterCard`)
- Modify: `styles.css` / inline block

**Interfaces:**
- Produces: `renderPlatformBadges(article: Article): HTMLElement` — small monochrome inline-SVG icons (currentColor, so they pick up `--fg-2`/`--accent` via CSS) for each platform present in `article.links`, each wrapped in an `<a>` with `aria-label="Read on ${Platform}"`, title links to `article.links[article.canonical] ?? article.links.substack`.
- Produces: `renderNewsletterCard(container: HTMLElement, stats: {essays, platforms, series}, mediumPublications: string[]): void` — replaces the two `.nl-stat` values with `stats.essays` and `stats.platforms`, and adds a third `.nl-stat` reading `` `${stats.series} series` `` (computed from the data, not the literal string `"2 series"` — it happens to be 2 today, but must come from `stats.series`). Keeps "Subscribe on Substack ↗" as the primary button, adds a secondary text link "Subscribe on LinkedIn ↗" → `https://www.linkedin.com/build-relation/newsletter-follow?entityUrn=7438338337674883072`, replaces the old single "Read the Semantic Layer series" button with two links scrolling to `#series-agentic-evals` and `#series-semantic-layer`, and appends an "As published in" text strip listing the distinct values of `mediumPublications` (no logos, text only).
- Also implement: `press` field support in a card's render path — if `article.press?.url` is set, render `"Featured in ${press.outlet} ↗"` linking to `press.url`; otherwise render nothing (no empty element, no visible placeholder). Currently no article has a `press.url` (the Data Wire piece isn't published), so this renders nothing anywhere today — that's expected, not a bug.

- [ ] **Step 1: Implement `renderPlatformBadges` and call it from `renderLatest`/`renderArchive`'s per-card rendering (modify Tasks 6/7's functions in place).**

- [ ] **Step 2: Implement the `mediumPublication` mono meta line** ("also in Towards AI") next to a card's date/read-time row, only when set.

- [ ] **Step 3: Implement `renderNewsletterCard` and call it from the bootstrap script with `Writing.getStats(merged, series)` and the distinct `mediumPublication` values computed from `merged`.**

- [ ] **Step 4: Implement the `press` badge renderer as described, wired into `renderLatest`/`renderArchive`.**

- [ ] **Step 5: CSS for platform icons, the publication meta line, and the "As published in" strip, in both files.**

- [ ] **Step 6: Playwright + manual verification**

Screenshot desktop and mobile. Spot-check a LinkedIn-only article (`salesforce-just-made-itself-headless`) shows only the LinkedIn icon, no Substack/Medium icons. Confirm no element with a press-badge class exists anywhere on the page (query `document.querySelectorAll('.press-badge')` via the browser devtools/Playwright evaluate and expect length 0). Confirm the left card shows "33" / "2 series" / correct platform count, and the LinkedIn link's href matches exactly.

- [ ] **Step 7: Commit**

```bash
git add index.html lib/writing-render.js styles.css
git commit -m "$(cat <<'EOF'
Add platform badges, publication credits, and refresh the newsletter card

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Update the Semantic Layer series hub

**Files:**
- Modify: `tdb_semantic_layer_series/index.html`

**Interfaces:**
- None exported — this is a standalone static page, consistent with how `CLAUDE.md` describes it (independent CSS, no shared JS with the main site).

- [ ] **Step 1: Update the header**

Change the byline line (`index.html:46` of that file) from `"8 issues · Updated every Tuesday · Free"` to `"8 issues · Complete · Free"`.

- [ ] **Step 2: Move #7 and #8 to published**

Replace the `scale` phase-section's two `article-link scale` entries (currently `href="#"`, class includes the dimmed/`pointer-events:none` treatment, status "Coming May 6/13") with live entries: #7 links to `content/articles.json`'s `semantic-layer-who-owns-the-numbers` Substack URL, status `"✓ Published"`; #8 links to `the-risk-of-ai-in-your-data-org`'s LinkedIn URL, title corrected to "The Risk of AI in Your Data Org Isn't the Model," status `"✓ Published · Series capstone"`. Remove the `opacity:.5;cursor:default;pointer-events:none` styling that was marking them unavailable.

- [ ] **Step 3: Add available platform links to every article row**

For each of the 8 rows, add small text links for whichever of Substack/Medium/LinkedIn exist in that article's `links` (read from `content/articles.json` by hand — this file has no JS data loading, so this is a manual but data-sourced edit, not a guess).

- [ ] **Step 4: Add `<link rel="canonical">` and Open Graph tags to `<head>`**

`canonical` = this page's own GitHub Pages URL; OG title/description from the hero copy; OG image = Part 1's cover image if present in `content/articles.generated.json`, else omit the OG image tag entirely (never fabricate one).

- [ ] **Step 5: Verification**

Run: `grep -c "Coming" tdb_semantic_layer_series/index.html` → expect `0`.
Playwright: screenshot desktop and mobile; click/read the #7 and #8 links and confirm their `href` exactly matches the URLs in `content/articles.json`.

- [ ] **Step 6: Commit**

```bash
git add tdb_semantic_layer_series/index.html
git commit -m "$(cat <<'EOF'
Finish the Semantic Layer hub: parts 7-8 published, canonical/OG tags added

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Create the Agentic Evals series hub

**Files:**
- Create: `series/agentic-evals/index.html`
- Create: `series/agentic-evals/style.css` (copy of `tdb_semantic_layer_series/style.css`, kept independent per the same sub-site convention `CLAUDE.md` already documents for the semantic layer series)

**Interfaces:**
- None exported — standalone static page, same template/visual style as Task 9's hub.

- [ ] **Step 1: Build the page using the semantic layer hub as the template**

Title "Building Agentic Evals on Snowflake," promise line from `content/series.json`'s `agentic-evals.promise`, a 4-line TL;DR block containing the literal HTML comment `<!-- TODO: owner writes TL;DR -->` in place of actual TL;DR copy (per Global Constraints: a comment is not visible text, so this satisfies "no visible TODO" while still flagging it for the owner, per the design doc's explicit instruction not to write this copy).

- [ ] **Step 2: "How to use this guide" section, by stage**

Four rows matching `agentic-evals.stages` from `content/series.json`: Why, Foundation, Agent behavior, Operate.

- [ ] **Step 3: The 6 parts with status**

Parts 1–5: published, linking to their Substack URLs from `content/articles.json`. Part 6: status "coming soon," title "Passing Once Proves Nothing: The Release Loop for AI Agent Evals" (owner-confirmed), no link.

- [ ] **Step 4: `<link rel="canonical">` and Open Graph tags**, same rules as Task 9 Step 4, image from Part 1's cover if available, else omitted.

- [ ] **Step 5: Link back to `/#writing`** (both hubs must; `CLAUDE.md`/design doc require it).

- [ ] **Step 6: Verification**

Run: `grep -o "coming soon" series/agentic-evals/index.html | wc -l` → expect `1` (only Part 6).
Check in a headless evaluation that `document.body.textContent` does not contain the substring `"TODO"` (the marker is a comment, which `textContent` never includes — confirms the Global Constraint holds).
Playwright: screenshot desktop and mobile.

- [ ] **Step 7: Commit**

```bash
git add series/agentic-evals/index.html series/agentic-evals/style.css
git commit -m "$(cat <<'EOF'
Create the Agentic Evals series hub at /series/agentic-evals/

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 11: JSON-LD and RSS head tags

**Files:**
- Modify: `index.html` (`<head>`)

**Interfaces:** None exported — static head tags.

- [ ] **Step 1: Add the RSS alternate link**

```html
<link rel="alternate" type="application/rss+xml" title="The Data Brief" href="https://shrikantlambe.substack.com/feed">
```

- [ ] **Step 2: Add a JSON-LD `<script type="application/ld+json">` block**

One `Blog` object with `blogPost` entries for the current 6 latest articles (title, url, datePublished), and one `CreativeWorkSeries` object per series with `hasPart` listing each published part's title/url. This is a one-time static snapshot as of this commit — it does not auto-regenerate nightly; note that as a known limitation in Task 13's `docs/WRITING.md`, not a gap to solve here (the design doc only asks for the tags to exist, not for a sync mechanism).

- [ ] **Step 3: Verification**

Run: `node -e "const h=require('fs').readFileSync('index.html','utf8'); const m=h.match(/<script type=\"application\/ld\+json\">([\s\S]*?)<\/script>/); JSON.parse(m[1]); console.log('valid JSON-LD')"` → expect `valid JSON-LD` with no error.
Playwright: confirm the page still renders unchanged visually (head-only edit).

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "$(cat <<'EOF'
Add JSON-LD (Blog + CreativeWorkSeries) and an RSS alternate link

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 12: Responsive/accessibility/Lighthouse QA, link-check script

**Files:**
- Create: `scripts/link-check.mjs`
- Test: `scripts/link-check.test.mjs`
- Modify: whatever `index.html`/`styles.css`/hub files turn out to need fixing from this pass (scope depends on findings; keep fixes minimal and targeted)

**Interfaces:**
- Produces: `checkLinks(articles: Article[]): Promise<{id: string, url: string, status: number|'error'}[]>` — issues a `HEAD` request (falling back to `GET` on a non-2xx/3xx or network error) to every URL in every article's `links`, pure function taking an injectable `fetchImpl` parameter defaulting to global `fetch`.

- [ ] **Step 1: Write the failing test with a mocked fetch**

```js
// scripts/link-check.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLinks } from './link-check.mjs';

test('checkLinks reports status per link using an injected fetch', async () => {
  const articles = [{ id: 'a', links: { substack: 'https://ok', medium: 'https://broken' } }];
  const fetchImpl = async (url) => ({ status: url === 'https://ok' ? 200 : 404 });
  const results = await checkLinks(articles, fetchImpl);
  assert.equal(results.find(r => r.url === 'https://ok').status, 200);
  assert.equal(results.find(r => r.url === 'https://broken').status, 404);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test scripts/link-check.test.mjs`
Expected: FAIL (`link-check.mjs` does not exist)

- [ ] **Step 3: Implement `checkLinks` in `scripts/link-check.mjs`**, with a CLI entry point that loads `content/articles.json` + `content/articles.generated.json` (if present), runs `checkLinks`, and prints any non-2xx/3xx result — it reports, it never deletes a link.

- [ ] **Step 4: Run test to verify it passes, then run the real check**

Run: `node --test scripts/link-check.test.mjs` → PASS
Run: `node scripts/link-check.mjs` (live network) → note any broken links in the final report to the user; do not silently remove them.

- [ ] **Step 5: Responsive QA**

Serve the site locally (`python3 -m http.server` from the repo root, per the design doc's accepted local-preview tradeoff) and use Playwright to screenshot `#writing`, `/tdb_semantic_layer_series/index.html`, and `/series/agentic-evals/index.html` at 375, 768, 1280, and 1536px. Confirm series cards stack cleanly, chips wrap without overlap, and the sticky left card unsticks below 1024px (`styles.css:393`'s existing breakpoint).

- [ ] **Step 6: Lighthouse pass**

Run: `npx lighthouse http://localhost:8000/ --only-categories=performance,accessibility,best-practices,seo --output=json --output-path=./lighthouse-report.json --chrome-flags="--headless"` (one-off `npx` invocation, not a persisted dependency). Fix anything scoring under 90; re-run to confirm.

- [ ] **Step 7: Commit**

```bash
git add scripts/link-check.mjs scripts/link-check.test.mjs
# plus any files touched while fixing QA findings
git commit -m "$(cat <<'EOF'
Add a link-check script and apply fixes from responsive/Lighthouse QA

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 13: Documentation — `docs/WRITING.md`, `CLAUDE.md`, `README.md`

**Files:**
- Create: `docs/WRITING.md`
- Modify: `CLAUDE.md`
- Modify: `README.md`

**Interfaces:** None exported — prose.

- [ ] **Step 1: Write `docs/WRITING.md` (≤1 page), covering exactly these 5 points**

How posts appear automatically (the nightly Action + runtime merge); how to add a LinkedIn-only post or a new series (edit `content/articles.json` / `content/series.json` directly — no code change needed for a new series per the pack's Appendix B); the `"Part N of M: <Series Name>"` subtitle convention and how `assignSeries` auto-detects it; how to trigger the Action manually (`gh workflow run refresh-writing.yml` or the Actions tab's "Run workflow" button); the one-extra-step local-preview note (`python3 -m http.server` needed only to preview `#writing` changes, since `fetch()` of local JSON is blocked under `file://`).

- [ ] **Step 2: Update `CLAUDE.md`** per the design doc's "Documentation updates" section:
  - Correct "no build step, no `package.json`, and no CI/CD pipeline" to describe the new, additive reality (a Writing-content-only GitHub Action and a `scripts/`-local `package.json` now exist; the deployed site itself still has no build step).
  - Correct "Local preview: Open `index.html` directly in a browser — no server needed" to add the Writing-section exception.
  - Add short notes on `scripts/`, `content/`, `lib/`, `series/`, `.github/workflows/` to the Files section.
  - Note that `content/articles.json` is parsed at runtime (unlike `projects.json`, which stays hardcoded-to-match per the existing text) so the two conventions don't read as an unexplained inconsistency.
  - Add a one-line pointer to `docs/WRITING.md`.

- [ ] **Step 3: Update `README.md`'s dev-workflow note** with the same local-preview caveat as Step 1.

- [ ] **Step 4: Verification**

Run: `grep -n "no CI/CD pipeline\|no server needed" CLAUDE.md` and manually confirm each remaining match (if any) is now qualified correctly, not a stale blanket claim.
Read `docs/WRITING.md` once against the 5-point checklist in Step 1 to confirm nothing was dropped.

- [ ] **Step 5: Commit**

```bash
git add docs/WRITING.md CLAUDE.md README.md
git commit -m "$(cat <<'EOF'
Document the Writing section's data model and update CLAUDE.md/README

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```
