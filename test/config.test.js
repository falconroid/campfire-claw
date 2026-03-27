import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMPTS, DEFAULT_MODELS, DEFAULT_OPTIONS } from '../src/config.js';

test('DEFAULT_OPTIONS has correct values', () => {
  assert.equal(DEFAULT_OPTIONS.maxRounds, 3);
  assert.equal(DEFAULT_OPTIONS.convergenceThreshold, 4);
});

test('PROMPTS are non-empty strings', () => {
  assert.equal(typeof PROMPTS.mind,  'string');
  assert.equal(typeof PROMPTS.scan,  'string');
  assert.equal(typeof PROMPTS.judge, 'string');
  assert.ok(PROMPTS.mind.length  > 0, 'prompts/mind.md missing or empty');
  assert.ok(PROMPTS.scan.length  > 0, 'prompts/scan.md missing or empty');
  assert.ok(PROMPTS.judge.length > 0, 'prompts/judge.md missing or empty');
});

test('DEFAULT_MODELS uses hardcoded fallbacks when env vars absent', () => {
  // Guard: only assert fallback if env var is not set in this test run.
  if (!process.env.CAMPFIRE_MIND_A) assert.equal(DEFAULT_MODELS.mindA, 'claude-opus-4-6');
  if (!process.env.CAMPFIRE_MIND_B) assert.equal(DEFAULT_MODELS.mindB, 'gpt-5.4');
  if (!process.env.CAMPFIRE_SCAN)   assert.equal(DEFAULT_MODELS.scan,  'kimi-k2.5');
  if (!process.env.CAMPFIRE_JUDGE)  assert.equal(DEFAULT_MODELS.judge, 'gemini-3.1-pro-preview');
});
