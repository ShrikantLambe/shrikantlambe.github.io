// lib/writing-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// NOTE: the brief's literal test code imports via `import * as Writing from
// './writing-data.js'`. That doesn't work together with the brief's pinned
// export pattern (`const api = {...}; module.exports = api;`): Node's
// CJS->ESM interop (cjs-module-lexer) only synthesizes named exports when
// `module.exports` is assigned an object literal directly, not through an
// intermediate variable, so `import * as Writing` would yield only
// `{ default, 'module.exports' }` and every `Writing.fn` call below would be
// undefined. A plain default import gets the same `api` object (since
// `module.exports = api`), so `Writing.fn(...)` works exactly as written.
// Verified empirically in a scratch repro before writing this file. See
// task-2-report.md for details.
import Writing from './writing-data.js';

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

test('mergeArticles resolves readMinutes to the 2-minute floor, not NaN, when neither readMinutes nor wordcount is present', () => {
  // the-semantic-layer-lets-build-it has neither field in content/articles.json today.
  const article = merged.find(a => a.id === 'the-semantic-layer-lets-build-it');
  assert.equal(article.readMinutes, 2);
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

test('resolveTopicFilter falls back to All for the real archive topic list (Review Focus)', () => {
  const { topicCounts } = Writing.getArchive(merged);
  const topics = Object.keys(topicCounts);
  assert.equal(Writing.resolveTopicFilter('garbage', topics), 'All');
});
