# Writing Section

How the Writing section's data flows, and how to maintain it without touching code.

## How posts appear automatically

A nightly GitHub Action (`.github/workflows/refresh-writing.yml`, cron `0 14 * * *`, plus a manual `workflow_dispatch` trigger) runs `scripts/fetch-writing.mjs` against the Substack API and Medium RSS feeds, maps each post into this project's article shape, and writes the result to `content/articles.generated.json`. If that file changed, the Action commits and pushes it straight to `main` as `github-actions[bot]`.

At page load (and in Node, for tests), `lib/writing-data.js`'s `mergeArticles()` merges `content/articles.generated.json` with the hand-maintained `content/articles.json`, matching articles by `id` (falling back to a normalized-title match when no `id` lines up). Manual fields always win on conflict; generated fields only fill in whatever the manual entry leaves undefined. So editing `content/articles.json` is always safe — nothing the Action writes can clobber it. The merged list then feeds series grouping, the latest-posts list, and the archive view, all rendered client-side by `lib/writing-render.js`.

Because Substack and Medium are the only two sources the Action fetches, this pipeline never sees LinkedIn posts — those are added by hand (see below).

## Adding a LinkedIn-only post, or a new series

No code change is needed for either.

- **A LinkedIn-only post** (or anything you want live before the Action would pick it up): add an object directly to the `articles` array in `content/articles.json` — at minimum `id`, `title`, `date`, `summary`, `canonical: "linkedin"`, and `links: { "linkedin": "<url>" }`. See the existing LinkedIn-only entries in that file (e.g. "Salesforce Just Made Itself Headless") for the exact shape.
- **A new series**: add one object to the `series` array in `content/series.json` — `id`, `title`, `promise`, `plannedParts`, `stages`, and `detectPattern` (per the original prompt pack's Appendix B). `getSeries()` in `lib/writing-data.js` picks up any series object in that file automatically; there's nothing else to register.

## The "Part N of M" convention and `assignSeries`

If an article already has an explicit `series` (and `part`) field set in `content/articles.json`, that's used as-is — this is how every manually curated article in the repo is assigned today.

Otherwise — the normal case for anything the nightly Action pulls in on its own — `assignSeries()` in `lib/writing-data.js` checks the article's `summary` (falling back to `title` if there's no summary) against each series' `detectPattern` regex from `content/series.json`, e.g. `"Part (\\d+) of (\\d+)\\s*:\\s*Building Agentic Evals on Snowflake"`. If it matches, the first capture group becomes the part number and the series is assigned automatically. In practice: if a new Substack post's subtitle follows the "Part N of M: `<Series Name>`" convention, it slots into the right series on the site with no manual edit at all.

## Triggering the Action manually

Don't want to wait for the nightly cron? Either:

- `gh workflow run refresh-writing.yml`, or
- open the Actions tab on GitHub, select "Refresh Writing content," and click "Run workflow."

Both run the same `fetch-writing.mjs` script and commit `content/articles.generated.json` only if it changed.

## Local preview

The rest of the site opens fine straight from `index.html` via `file://`. The Writing section is the exception: it loads `content/articles.json`, `content/articles.generated.json`, and `content/series.json` with `fetch()`, which browsers block under `file://`. To preview `#writing` changes, serve the repo root over HTTP first — `python3 -m http.server` from the repo root, then open `http://localhost:8000/`.
