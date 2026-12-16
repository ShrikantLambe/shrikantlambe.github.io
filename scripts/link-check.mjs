// scripts/link-check.mjs
//
// Checks every link URL across a list of articles with a HEAD request,
// falling back to GET on a non-2xx/3xx status or a network error (some
// hosts, e.g. LinkedIn, reject HEAD outright as anti-bot behavior). Pure
// function — takes an injectable fetchImpl (defaults to global fetch) so
// it's testable without the network. Reports only; never deletes a link.
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { mergeArticles } = require('../lib/writing-data.js');

function isOk(status) {
  return typeof status === 'number' && status >= 200 && status < 400;
}

/** Issues HEAD, falling back to GET on a non-2xx/3xx status or thrown error. */
async function checkOneLink(url, fetchImpl) {
  try {
    const headResponse = await fetchImpl(url, { method: 'HEAD' });
    if (isOk(headResponse.status)) return headResponse.status;
  } catch {
    // fall through to GET
  }
  try {
    const getResponse = await fetchImpl(url, { method: 'GET' });
    return getResponse.status;
  } catch {
    return 'error';
  }
}

/**
 * Checks every URL in every article's `links` map. Returns one
 * {id, url, status} entry per link, where status is an HTTP status code
 * or the string 'error' for a request that failed outright on both HEAD
 * and the GET fallback.
 */
export async function checkLinks(articles, fetchImpl = fetch) {
  const results = [];
  for (const article of articles) {
    if (!article.links) continue;
    for (const url of Object.values(article.links)) {
      const status = await checkOneLink(url, fetchImpl);
      results.push({ id: article.id, url, status });
    }
  }
  return results;
}

const isEntryPoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isEntryPoint) {
  const manual = JSON.parse(readFileSync('content/articles.json', 'utf8')).articles;
  const generatedPath = 'content/articles.generated.json';
  const generated = existsSync(generatedPath)
    ? JSON.parse(readFileSync(generatedPath, 'utf8')).articles
    : [];
  const seriesList = existsSync('content/series.json')
    ? JSON.parse(readFileSync('content/series.json', 'utf8')).series
    : [];

  const articles = mergeArticles(manual, generated, seriesList);
  const totalLinks = articles.reduce((n, a) => n + (a.links ? Object.keys(a.links).length : 0), 0);
  console.log(`Checking ${totalLinks} links across ${articles.length} merged articles...`);

  const results = await checkLinks(articles);
  const broken = results.filter((r) => !isOk(r.status));

  console.log(`${results.length} links checked, ${broken.length} non-2xx/3xx.`);
  for (const r of broken) {
    console.log(`  [${r.status}] ${r.id}: ${r.url}`);
  }
  // Reports only — never deletes or modifies a link. Exit 0 regardless so
  // this never blocks a deploy; a human judges the findings above.
}
