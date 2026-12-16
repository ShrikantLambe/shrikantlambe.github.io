// scripts/validate-content.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from './validate-content.mjs';

const series = [{ id: 'evals' }];

test('valid data has no errors', () => {
  const articles = [{ id: 'a', title: 'T', date: '2026-01-01', topic: 'evals', links: {} }];
  assert.deepEqual(validate(articles, series), []);
});

test('missing required field is reported', () => {
  const articles = [{ id: 'a', title: 'T', date: '2026-01-01', links: {} }]; // no topic
  assert.equal(validate(articles, series).length, 1);
});

test('duplicate part number within a series is reported', () => {
  const articles = [
    { id: 'a', title: 'A', date: '2026-01-01', topic: 'evals', links: {}, series: 'evals', part: 1 },
    { id: 'b', title: 'B', date: '2026-01-02', topic: 'evals', links: {}, series: 'evals', part: 1 },
  ];
  assert.equal(validate(articles, series).length, 1);
});

test('reference to an unknown series id is reported', () => {
  const articles = [{ id: 'a', title: 'A', date: '2026-01-01', topic: 'evals', links: {}, series: 'ghost' }];
  assert.equal(validate(articles, series).length, 1);
});
