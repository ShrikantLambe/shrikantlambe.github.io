// scripts/fetch-writing.mjs
//
// Pure parsing logic for the nightly Writing-section fetcher. No network
// I/O lives here — that's main() in Task 4, which imports these functions
// and does the actual fetching/writing. Keeping this split means the
// parsing/mapping rules (the part most likely to need tweaking as feeds
// change shape) can be unit tested without ever hitting the network.
import { createRequire } from 'node:module';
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
    match.mediumPublication = publicationFromUrl(link);
  }
}

export { mapSubstackPost, parseMediumRss, publicationFromUrl, inferTopic, matchMediumToSubstack };
