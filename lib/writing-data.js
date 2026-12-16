// lib/writing-data.js
//
// Pure data layer for the Writing section. No DOM access, no fetch, no
// side effects — every function here takes plain data in and returns plain
// data out, so it can be unit tested in Node and also run unmodified in the
// browser as `window.Writing`. See the bottom of this file for the export
// guard that makes both work.

/**
 * Lowercase, strip punctuation, collapse whitespace. Used to dedupe articles
 * by title when they don't share an `id`.
 */
function normalizeTitle(title) {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns article.readMinutes if present, else estimates from wordcount
 * (230 wpm, floor of 2 minutes). If wordcount is missing/non-finite too,
 * falls back to the 2-minute floor rather than Math.max(2, NaN), which
 * would otherwise return NaN (Math.max doesn't skip NaN arguments).
 */
function computeReadMinutes(article) {
  if (article.readMinutes != null) return article.readMinutes;
  if (!Number.isFinite(article.wordcount)) return 2;
  return Math.max(2, Math.round(article.wordcount / 230));
}

/**
 * If article.series is already set, return it unchanged (as a
 * {series, part} pair). Otherwise test article.summary (falling back to
 * article.title) against each series' detectPattern regex and return the
 * first match's {series: series.id, part: Number(match[1])}. Returns {} if
 * nothing matches.
 */
function assignSeries(article, seriesList) {
  if (article.series) {
    return { series: article.series, part: article.part };
  }
  const text = article.summary ?? article.title;
  for (const series of seriesList) {
    if (!series.detectPattern) continue;
    const match = text.match(new RegExp(series.detectPattern));
    if (match) {
      return { series: series.id, part: Number(match[1]) };
    }
  }
  return {};
}

/** Manual fields win on conflict; generated fields fill undefined gaps. */
function mergeOne(manual, generated) {
  if (!manual) return { ...generated };
  if (!generated) return { ...manual };
  const out = { ...generated };
  for (const [key, value] of Object.entries(manual)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Merge manual and generated article lists by id; items without a matching
 * id are deduped by normalizeTitle(title) instead. Manual fields win on
 * conflict, generated fields fill undefined gaps. Excludes the
 * 'coming-soon' placeholder id and, for articles that exist ONLY in the
 * generated list (no manual counterpart in articles.json), any whose
 * wordcount is defined and under 150 (too short to be real). An article a
 * human hand-curated into articles.json is real by definition and is never
 * dropped by a generated-side wordcount, however small — the generated
 * fetcher's wordcount is a heuristic for auto-discovered posts, not a
 * verdict on a post the owner already vetted. Finally, assigns a series to
 * any surviving article that doesn't already have one, and resolves
 * readMinutes via computeReadMinutes so every returned article has a
 * concrete number (never undefined, never NaN).
 */
function mergeArticles(manual, generated, seriesList = []) {
  const manualList = manual || [];
  const generatedList = generated || [];

  const generatedById = new Map();
  const generatedByTitle = new Map();
  for (const item of generatedList) {
    if (item.id) {
      generatedById.set(item.id, item);
    } else {
      generatedByTitle.set(normalizeTitle(item.title), item);
    }
  }

  const usedGeneratedIds = new Set();
  const usedGeneratedTitles = new Set();
  const merged = [];

  for (const item of manualList) {
    let match;
    if (item.id && generatedById.has(item.id)) {
      match = generatedById.get(item.id);
      usedGeneratedIds.add(item.id);
    } else {
      const titleKey = normalizeTitle(item.title);
      if (generatedByTitle.has(titleKey)) {
        match = generatedByTitle.get(titleKey);
        usedGeneratedTitles.add(titleKey);
      }
    }
    merged.push({ article: mergeOne(item, match), hasManual: true });
  }

  for (const item of generatedList) {
    const titleKey = normalizeTitle(item.title);
    const alreadyUsed = (item.id && usedGeneratedIds.has(item.id)) || usedGeneratedTitles.has(titleKey);
    if (alreadyUsed) continue;
    merged.push({ article: mergeOne(undefined, item), hasManual: false });
  }

  const filtered = merged
    .filter(({ article, hasManual }) => {
      if (article.id === 'coming-soon') return false;
      if (!hasManual && typeof article.wordcount === 'number' && article.wordcount < 150) return false;
      return true;
    })
    .map(({ article }) => article);

  return filtered.map((article) => {
    const withSeries = article.series ? article : { ...article, ...assignSeries(article, seriesList) };
    // Always resolve readMinutes here so every article the data layer hands
    // out has a concrete, correct number — UI tasks read article.readMinutes
    // directly and shouldn't need to remember to call computeReadMinutes.
    return { ...withSeries, readMinutes: computeReadMinutes(withSeries) };
  });
}

/** Builds one PartView from a published article. */
function publishedPartView(article) {
  const canonicalUrl = article.links ? article.links[article.canonical] ?? Object.values(article.links)[0] : undefined;
  return {
    part: article.part,
    published: true,
    id: article.id,
    title: article.title,
    date: article.date,
    datePrecision: article.datePrecision,
    readMinutes: computeReadMinutes(article),
    canonical: article.canonical,
    canonicalUrl,
    links: article.links,
  };
}

/** Builds one PartView from a series.upcoming entry. */
function plannedPartView(upcoming) {
  return {
    part: upcoming.part,
    published: false,
    title: upcoming.title,
    eta: upcoming.eta ?? null,
  };
}

/**
 * One SeriesView per seriesList item, in series.order, combining the
 * series' own metadata with published parts (from articles) and planned
 * parts (from series.upcoming), sorted by part number ascending.
 */
function getSeries(articles, seriesList) {
  const sortedSeries = [...seriesList].sort((a, b) => a.order - b.order);

  return sortedSeries.map((series) => {
    const publishedArticles = articles.filter((article) => article.series === series.id);
    const publishedByPart = new Map(publishedArticles.map((article) => [article.part, publishedPartView(article)]));

    const plannedViews = (series.upcoming || [])
      .filter((upcoming) => !publishedByPart.has(upcoming.part))
      .map(plannedPartView);

    const parts = [...publishedByPart.values(), ...plannedViews].sort((a, b) => a.part - b.part);
    const publishedParts = parts.filter((part) => part.published);
    const plannedParts = parts.filter((part) => !part.published);

    return {
      id: series.id,
      title: series.title,
      shortTitle: series.shortTitle,
      promise: series.promise,
      accent: series.accent,
      stages: series.stages,
      hubPath: series.hubPath,
      publishedCount: publishedArticles.length,
      plannedParts: series.plannedParts,
      status: series.status,
      parts,
      nextUpcoming: plannedParts.length ? plannedParts[0] : undefined,
      firstPart: parts.length ? parts[0] : undefined,
      latestPart: publishedParts.length ? publishedParts[publishedParts.length - 1] : undefined,
    };
  });
}

/** Newest-by-date-descending articles, first n. Series posts included. */
function getLatest(articles, n = 3) {
  return [...articles].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, n);
}

/** Newest-first article list, plus a topic -> count map across all articles. */
function getArchive(articles) {
  const items = [...articles].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const topicCounts = {};
  for (const article of articles) {
    if (article.topic === undefined) continue;
    topicCounts[article.topic] = (topicCounts[article.topic] || 0) + 1;
  }
  return { items, topicCounts };
}

/** essays = article count, platforms = distinct link keys, series = series count. */
function getStats(articles, seriesList) {
  const platformNames = new Set();
  for (const article of articles) {
    if (!article.links) continue;
    for (const platform of Object.keys(article.links)) platformNames.add(platform);
  }
  return {
    essays: articles.length,
    platforms: platformNames.size,
    series: seriesList.length,
  };
}

/** Falls back to 'All' when topic isn't one of the known topics. */
function resolveTopicFilter(topic, knownTopics) {
  return knownTopics.includes(topic) ? topic : 'All';
}

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Lowercase "mon yyyy" when datePrecision is 'month' (no day asserted),
 * else lowercase "mon d, yyyy". Matches the date format already used by the
 * site's existing cards.
 */
function formatDate(article) {
  const date = new Date(article.date);
  const month = MONTH_NAMES[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  if (article.datePrecision === 'month') {
    return `${month} ${year}`;
  }
  return `${month} ${date.getUTCDate()}, ${year}`;
}

const api = {
  normalizeTitle,
  computeReadMinutes,
  assignSeries,
  mergeArticles,
  getSeries,
  getLatest,
  getArchive,
  getStats,
  resolveTopicFilter,
  formatDate,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
} else {
  window.Writing = api;
}
