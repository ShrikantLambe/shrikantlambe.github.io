// Validates content/articles.json and content/series.json.
// Usage: node scripts/validate-content.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REQUIRED_ARTICLE_FIELDS = ['id', 'title', 'date', 'topic', 'links'];

export function validate(articles, series) {
  const errors = [];
  const seriesIds = new Set(series.map((s) => s.id));
  const seenParts = new Set();

  for (const article of articles) {
    const label = article.id ?? '(no id)';

    for (const field of REQUIRED_ARTICLE_FIELDS) {
      if (article[field] === undefined || article[field] === null) {
        errors.push(`${label}: missing required field "${field}"`);
      }
    }

    if (article.series !== undefined) {
      if (!seriesIds.has(article.series)) {
        errors.push(`${label}: references unknown series "${article.series}"`);
      }
      if (article.part !== undefined) {
        const key = `${article.series}#${article.part}`;
        if (seenParts.has(key)) {
          errors.push(`${label}: duplicate part ${article.part} in series "${article.series}"`);
        }
        seenParts.add(key);
      }
    }
  }

  return errors;
}

const isEntryPoint =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isEntryPoint) {
  const articles = JSON.parse(readFileSync('content/articles.json', 'utf8')).articles;
  const series = JSON.parse(readFileSync('content/series.json', 'utf8')).series;
  const errors = validate(articles, series);
  console.log(`${articles.length} articles, ${series.length} series, ${errors.length} errors`);
  for (const error of errors) console.error(error);
  process.exit(errors.length ? 1 : 0);
}
