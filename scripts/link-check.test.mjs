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

test('checkLinks falls back to GET when HEAD returns a non-2xx/3xx status', async () => {
  const articles = [{ id: 'b', links: { substack: 'https://head-rejected' } }];
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(options?.method ?? 'GET');
    if (options?.method === 'HEAD') return { status: 405 };
    return { status: 200 };
  };
  const results = await checkLinks(articles, fetchImpl);
  assert.deepEqual(calls, ['HEAD', 'GET']);
  assert.equal(results.find(r => r.url === 'https://head-rejected').status, 200);
});

test('checkLinks falls back to GET when HEAD throws a network error, and reports "error" if GET also throws', async () => {
  const articles = [{ id: 'c', links: { substack: 'https://head-throws', medium: 'https://both-throw' } }];
  const fetchImpl = async (url, options) => {
    if (url === 'https://head-throws') {
      if (options?.method === 'HEAD') throw new Error('network down');
      return { status: 200 };
    }
    throw new Error('always down');
  };
  const results = await checkLinks(articles, fetchImpl);
  assert.equal(results.find(r => r.url === 'https://head-throws').status, 200);
  assert.equal(results.find(r => r.url === 'https://both-throw').status, 'error');
});
