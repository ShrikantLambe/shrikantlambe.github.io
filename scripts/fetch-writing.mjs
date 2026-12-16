// scripts/fetch-writing.mjs
//
// Pure parsing logic for the nightly Writing-section fetcher (Task 3), plus
// main() (Task 4), which is the only part of this file that touches the
// network or the filesystem. Keeping the split means the parsing/mapping
// rules (the part most likely to need tweaking as feeds change shape) can
// be unit tested without ever hitting the network.
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { XMLParser } from 'fast-xml-parser';

const require = createRequire(import.meta.url);
const { normalizeTitle } = require('../lib/writing-data.js');

// Editable tag -> topic map. `inferTopic`'s `topicMap` argument is merged on
// top of this (caller-supplied entries win), so this is the place to add a
// new tag mapping without touching call sites.
const TOPIC_MAP = {
  Evals: 'evals',
  'LLM Evals': 'evals',
  'Semantic Layer': 'semantic layer',
  AIAgents: 'agents',
  agents: 'agents',
  'Data Engineering': 'data engineering',
};
const DEFAULT_TOPIC = 'AI tools';

/** Maps a raw Substack API post into this project's Article shape. */
function mapSubstackPost(raw) {
  return {
    id: raw.slug,
    title: raw.title,
    date: raw.post_date.slice(0, 10),
    summary: raw.subtitle || raw.description,
    coverImage: raw.cover_image,
    wordcount: raw.wordcount,
    links: { substack: raw.canonical_url },
    tags: (raw.postTags || []).map((t) => t.name),
  };
}

/** Reads a Medium RSS feed's <item> entries into {title, link, pubDate}. */
function parseMediumRss(xmlText) {
  const parser = new XMLParser();
  const parsed = parser.parse(xmlText);
  const rawItems = parsed?.rss?.channel?.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  return items.map((item) => ({
    title: String(item.title),
    link: String(item.link),
    pubDate: String(item.pubDate),
  }));
}

/** Maps a Medium article URL to its publication name, or null for the bare profile. */
function publicationFromUrl(url) {
  const { hostname, pathname } = new URL(url);

  if (hostname === 'pub.towardsai.net') return 'Towards AI';
  if (hostname === 'ai.plainenglish.io') return 'AI in Plain English';

  if (hostname === 'medium.com') {
    const firstSegment = pathname.split('/').filter(Boolean)[0];
    if (firstSegment === 'data-science-collective') return 'Data Science Collective';
    if (firstSegment === 'codetodeploy') return 'CodeToDeploy';
  }

  return null;
}

/** Looks up each tag in TOPIC_MAP (overridden by topicMap), defaulting to "AI tools". */
function inferTopic(tags, topicMap) {
  const map = { ...TOPIC_MAP, ...topicMap };
  for (const tag of tags) {
    if (map[tag]) return map[tag];
  }
  return DEFAULT_TOPIC;
}

/**
 * Mutates substackItems in place: for each Medium item, finds the Substack
 * item with the same normalized title and records the Medium crosspost link
 * (query string stripped) and its publication name.
 */
function matchMediumToSubstack(substackItems, mediumItems) {
  const byNormalizedTitle = new Map(substackItems.map((item) => [normalizeTitle(item.title), item]));

  for (const mediumItem of mediumItems) {
    const match = byNormalizedTitle.get(normalizeTitle(mediumItem.title));
    if (!match) continue;

    const link = mediumItem.link.split('?')[0];
    match.links.medium = link;
    try {
      match.mediumPublication = publicationFromUrl(link);
    } catch {
      // publicationFromUrl calls `new URL(url)` with no try/catch of its
      // own. That's fine for the well-formed fixtures Task 3 tested it
      // against, but main() (Task 4) feeds it live Medium feed links this
      // project doesn't control. A malformed one shouldn't crash the whole
      // nightly run — treat it the same as "no publication match."
      match.mediumPublication = null;
    }
  }
}

// --- main() (Task 4): orchestration, network I/O, and the write to disk ---
// Everything above this line is pure and network-free (Task 3). main() is
// the only place that calls fetch() or touches the filesystem, which is
// also what lets the fail-soft test below stub `globalThis.fetch` without
// a mocking library.

const SUBSTACK_API_URL = 'https://shrikantlambe.substack.com/api/v1/posts?limit=50';
const SUBSTACK_FEED_URL = 'https://shrikantlambe.substack.com/feed';
const MEDIUM_FEED_URL = 'https://medium.com/feed/@shrikantlambe';
// Resolved relative to this file, not process.cwd() — the GitHub Action
// runs `node fetch-writing.mjs` with `working-directory: scripts`, so a
// cwd-relative path would silently write to the wrong place there.
const OUTPUT_FILE = new URL('../content/articles.generated.json', import.meta.url);

/**
 * Fallback parser for Substack's own RSS feed (`/feed`), used only when the
 * richer `/api/v1/posts` endpoint fails. Generalizes parseMediumRss's
 * item-extraction approach to pull the extra fields mapSubstackPost expects
 * (post_date, canonical_url, a derived slug) so a fallback item can flow
 * through the exact same mapper as the primary API path. Substack's feed
 * carries no per-post tags or wordcount, so those come back empty/undefined
 * on this path — acceptable degradation since it only runs when the API is
 * already down.
 */
function parseSubstackRss(xmlText) {
  const parser = new XMLParser();
  const parsed = parser.parse(xmlText);
  const rawItems = parsed?.rss?.channel?.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  return items.map((item) => {
    const canonicalUrl = String(item.guid ?? item.link);
    const slug = canonicalUrl.split('/').filter(Boolean).pop();
    return {
      slug,
      title: String(item.title),
      subtitle: '',
      description: item.description != null ? String(item.description) : undefined,
      post_date: new Date(String(item.pubDate)).toISOString(),
      wordcount: undefined,
      cover_image: undefined,
      canonical_url: String(item.link),
      postTags: [],
    };
  });
}

/**
 * Fetches raw Substack posts via the API, falling back to the RSS feed if
 * the API call fails. Returns null only if both sources fail — that's the
 * fail-soft trigger in main(). Deliberately returns *raw* posts rather than
 * mapping them here: mapping (mapSubstackPost) is a separate step the
 * caller runs outside this try/catch, so a data-shape bug in a post (which
 * would make mapSubstackPost throw) is not swallowed and misreported as a
 * network/API failure — it should surface as its own distinct error.
 */
async function fetchSubstackPostsRaw() {
  try {
    const res = await fetch(SUBSTACK_API_URL);
    if (!res.ok) throw new Error(`Substack API responded with ${res.status}`);
    const data = await res.json();
    return data.posts || [];
  } catch (apiError) {
    try {
      const res = await fetch(SUBSTACK_FEED_URL);
      if (!res.ok) throw new Error(`Substack feed responded with ${res.status}`);
      const xml = await res.text();
      return parseSubstackRss(xml);
    } catch (feedError) {
      console.error('Substack API fetch failed:', apiError.message);
      console.error('Substack RSS fallback also failed:', feedError.message);
      return null;
    }
  }
}

/**
 * Fetches and parses Medium's RSS feed. Medium crossposts are a bonus, not
 * required for a usable run, so any failure here is logged and swallowed
 * (returns []) rather than aborting the whole fetch.
 */
async function fetchMediumItems() {
  try {
    const res = await fetch(MEDIUM_FEED_URL);
    if (!res.ok) throw new Error(`Medium feed responded with ${res.status}`);
    const xml = await res.text();
    return parseMediumRss(xml);
  } catch (error) {
    console.error('Medium feed fetch/parse failed, continuing without crosspost links:', error.message);
    return [];
  }
}

/**
 * Orchestrates the nightly refresh: Substack (API, falling back to RSS) +
 * Medium (RSS, best-effort) -> merged/topic-tagged articles ->
 * content/articles.generated.json. Returns the process exit code (always
 * 0; this script never fails the Action over a transient fetch error).
 * Fail-soft: if both Substack sources fail, logs and returns without
 * touching the existing generated file.
 */
async function main() {
  const rawPosts = await fetchSubstackPostsRaw();
  if (!rawPosts) {
    console.error('Both Substack sources failed; leaving content/articles.generated.json untouched.');
    return 0;
  }

  // Mapping runs outside fetchSubstackPostsRaw's try/catch on purpose: if a
  // post's shape makes mapSubstackPost throw, that's a real bug to fix, not
  // a transient fetch failure, and must not be masked as one.
  const substackArticles = rawPosts.map(mapSubstackPost);

  const mediumItems = await fetchMediumItems();
  matchMediumToSubstack(substackArticles, mediumItems);

  const articles = substackArticles.map((article) => {
    const { tags, ...rest } = article;
    return { ...rest, topic: article.topic ?? inferTopic(tags || [], {}) };
  });

  // Skip the write entirely when the article data hasn't actually changed
  // since the last run. Without this, generated_at would advance on every
  // run even with zero new posts, which would (a) fail the "run it twice,
  // expect no diff" check and (b) make the Action's git-diff-based commit
  // guard fire every night regardless of whether there's anything new.
  // A missing or corrupted previous file is treated as "no previous data"
  // (so the write proceeds) rather than crashing a run whose fetch itself
  // succeeded — it's a transient commit/file-content problem to fix, not a
  // reason to fail the Action.
  let previous = null;
  try {
    if (existsSync(OUTPUT_FILE)) previous = JSON.parse(readFileSync(OUTPUT_FILE, 'utf8'));
  } catch (error) {
    console.error('Could not parse existing content/articles.generated.json, will overwrite:', error.message);
  }
  if (previous && JSON.stringify(previous.articles) === JSON.stringify(articles)) {
    return 0;
  }

  const output = { generated_at: new Date().toISOString(), articles };
  writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2) + '\n');
  return 0;
}

export { mapSubstackPost, parseMediumRss, publicationFromUrl, inferTopic, matchMediumToSubstack, main };

// CLI entry point: `node fetch-writing.mjs` runs main() and exits with its
// code. Guarded so importing this module (tests) never triggers a run.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((code) => process.exit(code));
}
