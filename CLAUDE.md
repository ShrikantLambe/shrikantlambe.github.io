# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

A static single-page portfolio website hosted on GitHub Pages (`shrikantlambe.github.io`). No build process, no framework, no dependencies — pure HTML/CSS/JS. Pushing to `main` deploys automatically via GitHub Pages.

## Development Workflow

**Local preview:** Open `index.html` directly in a browser — no server needed, *except* to preview the Writing section (`#writing`). That section loads `content/articles.json`, `content/articles.generated.json`, and `content/series.json` via `fetch()`, which browsers block under `file://`. To see Writing-section changes, serve the repo root over HTTP first (`python3 -m http.server` from the repo root, then open `http://localhost:8000/`). See `docs/WRITING.md` for the full data model.

**Deploy:** `git push origin main` — GitHub Pages auto-deploys on push. The site is also mirrored on Vercel (Vercel Speed Insights is loaded from `/_vercel/speed-insights/script.js`), so Vercel deployments happen automatically on push as well.

The deployed site itself still has no build step. But a nightly GitHub Action (`.github/workflows/refresh-writing.yml`) now exists, scoped entirely to refreshing Writing-section content — it fetches new posts and writes `content/articles.generated.json`. That Action has its own `scripts/`-local `package.json`/`package-lock.json`, used only by the Action and never by the deployed site. So "no build step, no `package.json`, no CI/CD pipeline" is no longer accurate for the repo as a whole — it's still true of the site's own deployment path, with this one additive, content-only exception.

## Visual QA Workflow

The Playwright MCP server is configured for this project (`claude mcp add playwright -- npx @playwright/mcp@latest`; Chromium binaries are already installed, no extra setup needed). **After any change that touches layout, CSS, or animation, use it before calling the change done:**

1. Navigate to the local `index.html` and screenshot at a desktop width (~1440px) and a mobile width (~390px).
2. Actually look at both screenshots — check for layout breakage, overlapping elements, illegible text, and whether the intended visual effect is really there, not just assumed from reading the CSS.
3. For scroll-triggered, timed, or hover-driven effects, screenshot at more than one scroll position / state — a single snapshot at rest can miss an effect that only shows up mid-animation or on interaction.
4. Critique the result like a reviewer, not the author: would this pass if someone else had shipped it?

This exists because of two real bugs shipped in this project before Playwright was available: a grain overlay that was mathematically invisible due to a `mix-blend-mode` mismatch with the near-black background, and a scroll-triggered heading animation whose `animation-range` was too short to perceive. Both were reasoned about from CSS source and assumed correct; neither was actually looked at until the user manually tested and reported "I see no change." A real screenshot before declaring a visual change done would have caught both immediately.

## Architecture

`index.html` contains all markup and a large inline `<style>` block (lines 65–368) that is a **full duplicate** of `styles.css` — not just `:root` overrides. `index.html` also has a `<link rel="stylesheet" href="styles.css">` tag (line 36), so the inline block is currently redundant with the external file; when editing any styles, update **both** to keep them from drifting apart. A JS script at the end of the body handles scroll animations, active nav tracking, project filter chips, and GA4 outbound click tracking.

- All styling uses CSS custom properties defined in `:root`; prefer editing those over hardcoding values.
- CSS Grid drives the layout; mobile breakpoint is at 720px.
- `.reveal` elements animate in via `IntersectionObserver` when they enter the viewport; the active nav link is tracked by a second `IntersectionObserver` on `section[id]` elements.
- Project filter chips (All / AI / Agents / Analytics Engineering / Data Engineering / FinTech / Product Builds) use `data-category` attributes on `.flagship` cards; selected filter persists in `localStorage`.

**`projects.json`** stores project metadata (title, GitHub link, live link, article links, tech stack). This file is not parsed at runtime — the HTML project cards are hardcoded to match it. When adding or editing a project, update both `projects.json` and the corresponding card in `index.html` to keep them in sync.

**`content/articles.json`** (plus `content/articles.generated.json` and `content/series.json`) is the opposite convention from `projects.json`: it *is* parsed at runtime, via `fetch()` in the browser (see `lib/writing-data.js` and `lib/writing-render.js`). There's no hardcoded HTML to keep in sync — editing the JSON is the whole change. These are sibling data files with deliberately opposite conventions (one static-and-hardcoded, one fetched-and-rendered), not an inconsistency. See `docs/WRITING.md` for the full data model and maintenance workflow.

## Files

- `index.html` — main portfolio page (~1522 lines)
- `styles.css` — stylesheet linked from `index.html`, duplicated into its inline `<style>` block (see Architecture above) (~302 lines)
- `projects.json` — project metadata (source of truth for project data, not loaded at runtime)
- `sitemap.xml`, `robots.txt` — SEO assets; update `sitemap.xml` when adding new pages
- `Shrikant_Lambe_Resume.pdf` — linked from the nav CTA and hero; replace in-place to update
- `tdb_semantic_layer_series/` — self-contained sub-site ("The Data Brief" newsletter series); has its own `index.html`, `style.css`, and `article1.html`–`article6.html`. Reuses the same dark `:root` color tokens as the main site (visually consistent) but the CSS files are independent — the sub-site loads only `tdb_semantic_layer_series/style.css`, not the root `styles.css`. The index page applies a few light card overrides inline; article pages are full dark theme. Linked from the Writing section of `index.html` ("Read the Semantic Layer series") and listed in `sitemap.xml`, but has **no GA4 or Vercel Speed Insights tags** — unlike every other HTML file in the repo (see Conventions below).
- `content/` — Writing-section data: `articles.json` (hand-maintained, parsed at runtime), `articles.generated.json` (written nightly by the Action, parsed at runtime), `series.json` (hand-maintained, parsed at runtime). See `docs/WRITING.md`.
- `lib/` — `writing-data.js` (dual Node/browser data module: merging, series/latest/archive views — no DOM access) and `writing-render.js` (browser-only DOM rendering for the Writing section). Both are loaded by `index.html` via `<script defer>`.
- `scripts/` — Node scripts for maintaining Writing-section content (`fetch-writing.mjs`, `link-check.mjs`, `validate-content.mjs`, each with a `.test.mjs`) and their own `package.json`/`package-lock.json`. Only `fetch-writing.mjs` is invoked by `.github/workflows/refresh-writing.yml`; `link-check.mjs` and `validate-content.mjs` are standalone, manual-run tools that no workflow calls. Scoped entirely to content maintenance; never loaded by the deployed site.
- `series/` — `agentic-evals/index.html` + `style.css`, a standalone series hub page, same independent-CSS convention as `tdb_semantic_layer_series/`.
- `.github/workflows/refresh-writing.yml` — the nightly GitHub Action that runs `scripts/fetch-writing.mjs` and commits `content/articles.generated.json` if it changed.
- `docs/WRITING.md` — maintenance doc for the Writing section's data model (automatic refresh, adding posts/series by hand, local-preview caveat).

## Content Sections (in order)

Section IDs match the nav links. Order in `index.html`:

1. **Hero** — intro, metrics card, contact links
2. **About** (`id="about"`) — photo + bio blurb
3. **Credentials** (`id="credentials"`) — 8 featured certs in a 3-column grid (3 rows, last row partial); "12 on LinkedIn ↗" sec-head count link goes to the full list.
4. **Projects** (`id="work"`) — 13 project cards, all with equal full treatment (pitch, outcome, key-specs, mockup preview), with filter chips (All / AI / Agents / Analytics Engineering / Data Engineering / FinTech / Product Builds). `projects.json` has an optional `"evidence_note"` field on a few entries documenting which metrics are illustrative/simulated vs. real (e.g. LoanLens's synthetic loan data, Pipeline Sentinel's demo-scenario confidence numbers) — the corresponding card copy states this directly rather than linking back to the JSON, so keep both in sync when changing a project's claims.
5. **Writing** (`id="writing"`) — newsletter card + article list
6. **Experience** (`id="experience"`) — timeline of job entries
7. **Stack** (`id="stack"`) — two-tier categorized tech tags (Core / Proficient)
8. **Contact** (`id="contact"`) — contact cards and role preferences
9. **Footer**

## Conventions

- Fonts: Archivo (headings and body), JetBrains Mono (code/labels) — loaded from Google Fonts.
- Color/spacing tokens are CSS custom properties in `:root` inside `styles.css`; prefer editing those over hardcoding values.
- GA4 property ID is `G-89FHE2QN8M`; the tag appears at the top of `<head>` in `index.html`. The `tdb_semantic_layer_series/` sub-site does not have it.
- Vercel Speed Insights snippet also appears immediately after the GA4 block in `index.html`, and is likewise absent from the sub-site.
