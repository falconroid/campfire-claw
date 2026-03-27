import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from '../src/index.js';

test('parses single --flag value pair', () => {
  assert.deepEqual(parseArgs(['--question', 'foo']), { question: 'foo' });
});

test('converts kebab-case flag name to camelCase key', () => {
  assert.deepEqual(parseArgs(['--mind-a', 'modelX']), { mindA: 'modelX' });
});

test('parses multiple flags', () => {
  assert.deepEqual(
    parseArgs(['--rounds', '2', '--output', 'f.json']),
    { rounds: '2', output: 'f.json' }
  );
});

test('returns empty object for empty args', () => {
  assert.deepEqual(parseArgs([]), {});
});
