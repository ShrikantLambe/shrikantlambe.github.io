// scripts/fetch-writing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mapSubstackPost, parseMediumRss, publicationFromUrl, inferTopic, matchMediumToSubstack, main } from './fetch-writing.mjs';

test('mapSubstackPost maps the fields the pack specifies', () => {
  const a = mapSubstackPost({ slug: 'foo', title: 'Foo', subtitle: 'Sub', post_date: '2026-12-13T00:00:00Z', wordcount: 1000, cover_image: 'c.png', canonical_url: 'https://x/p/foo', postTags: [{ name: 'Evals' }] });
  assert.equal(a.id, 'foo');
  assert.equal(a.title, 'Foo');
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

test('main() leaves the existing generated file in place when both Substack sources fail', async () => {
  // Resolved the same way main()'s own OUTPUT_FILE is (relative to this
  // file via import.meta.url, not process.cwd()) so the assertion checks
  // the actual file main() writes to, regardless of which directory this
  // test is run from (e.g. `cd scripts && node --test fetch-writing.test.mjs`
  // vs. running from the repo root).
  const outputFile = new URL('../content/articles.generated.json', import.meta.url);
  const before = existsSync(outputFile) ? readFileSync(outputFile, 'utf8') : null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  const exitCode = await main();
  globalThis.fetch = originalFetch;
  assert.equal(exitCode, 0);
  const after = existsSync(outputFile) ? readFileSync(outputFile, 'utf8') : null;
  assert.equal(before, after);
});
