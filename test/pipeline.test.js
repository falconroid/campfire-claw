import test from 'node:test';
import assert from 'node:assert/strict';
import { runCampfire } from '../src/pipeline.js';

// Creates a fetch mock that serves preset responses in sequence.
// ok:true → { choices:[{message:{content}}] }
// { status: N, body: '...' } → error response
// fn.calls records every { url, body } for inspection.
function makeFetch(responses) {
  const calls = [];
  let i = 0;
  const fn = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    const r = responses[i < responses.length ? i++ : responses.length - 1];
    if (r.status && r.status !== 200) {
      return { ok: false, status: r.status, text: async () => r.body ?? '' };
    }
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: r.content } }] }),
    };
  };
  fn.calls = calls;
  return fn;
}

const API_BASE = 'https://api.test';
const API_KEY  = 'test-key';

// Reusable fixtures
const mind = (n) => `Mind ${n} analysis.`;
const scanConverged = '[分歧度评分: 2/10]\nBoth minds agree on key points.';
const scanDiverged  = '[分歧度评分: 6/10]\nSignificant disagreement on approach.';
const judgeOutput   =
  '## 核心结论\nUse option A.\n\n' +
  '## 关键洞见\n- Speed matters\n- Cost matters\n\n' +
  '## 遗留分歧\n- Timeline unclear';

test('converges in round 1 when divergence score < 4', async () => {
  globalThis.fetch = makeFetch([
    { content: mind('A') },     // mindA
    { content: mind('B') },     // mindB
    { content: scanConverged }, // scan → score 2, break
    { content: judgeOutput },   // judge
  ]);
  const result = await runCampfire('test question', API_BASE, API_KEY, { maxRounds: 3 });
  assert.equal(result.status, 'complete');
  assert.equal(result.rounds, 1);
  assert.equal(result.agreement_pct, 80);
});

test('iterates to round 2 when score >= 4 on round 1', async () => {
  globalThis.fetch = makeFetch([
    { content: mind('A') },     // R1 mindA
    { content: mind('B') },     // R1 mindB
    { content: scanDiverged },  // R1 scan → 6/10, continue
    { content: mind('A2') },    // R2 mindA
    { content: mind('B2') },    // R2 mindB
    { content: scanConverged }, // R2 scan → 2/10, break
    { content: judgeOutput },   // judge
  ]);
  const result = await runCampfire('test question', API_BASE, API_KEY, { maxRounds: 3 });
  assert.equal(result.status, 'complete');
  assert.equal(result.rounds, 2);
});

test('returns needs_clarification when scan R1 contains clarify tag', async () => {
  const scanClarify = '[分歧度评分: 8/10]\n[需要澄清: 请说明你的具体场景]';
  globalThis.fetch = makeFetch([
    { content: mind('A') },
    { content: mind('B') },
    { content: scanClarify },
  ]);
  const result = await runCampfire('test question', API_BASE, API_KEY);
  assert.equal(result.status, 'needs_clarification');
  assert.equal(result.clarification, '请说明你的具体场景');
  assert.equal(result.conclusion, null);
});

test('defaults to divergence=10 when scan output has no score tag', async () => {
  globalThis.fetch = makeFetch([
    { content: mind('A') },
    { content: mind('B') },
    { content: 'No score here.' }, // missing [分歧度评分: X/10]
    { content: judgeOutput },       // maxRounds=1 → goes to judge
  ]);
  const result = await runCampfire('test question', API_BASE, API_KEY, { maxRounds: 1 });
  assert.equal(result.status, 'complete');
  assert.equal(result.agreement_pct, 0); // (10 - 10) * 10
  assert.equal(result.rounds, 1);
});

test('prepends context to first user message when context option provided', async () => {
  const mock = makeFetch([
    { content: mind('A') },
    { content: mind('B') },
    { content: scanConverged },
    { content: judgeOutput },
  ]);
  globalThis.fetch = mock;
  await runCampfire('my question', API_BASE, API_KEY, { context: 'background info here' });
  // First call is mindA; its messages[0] is the user turn
  const userMsg = mock.calls[0].body.messages.find(m => m.role === 'user');
  assert.ok(userMsg.content.includes('background info here'), 'context missing from message');
  assert.ok(userMsg.content.includes('my question'), 'question missing from message');
});

test('throws when API returns an error status', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = makeFetch([{ status: 401, body: 'Unauthorized' }]);
  try {
    await assert.rejects(
      () => runCampfire('test question', API_BASE, API_KEY),
      (err) => {
        assert.ok(err.message.includes('401'), `expected 401 in error, got: ${err.message}`);
        return true;
      }
    );
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('parses judge structured markdown into conclusion/insights/conflicts', async () => {
  globalThis.fetch = makeFetch([
    { content: mind('A') },
    { content: mind('B') },
    { content: scanConverged },
    { content: judgeOutput },
  ]);
  const result = await runCampfire('test question', API_BASE, API_KEY, { maxRounds: 1 });
  assert.equal(result.conclusion, 'Use option A.');
  assert.deepEqual(result.insights, ['- Speed matters', '- Cost matters']);
  assert.deepEqual(result.conflicts, ['- Timeline unclear']);
});

test('uses custom mindA model passed in options', async () => {
  const mock = makeFetch([
    { content: mind('A') },
    { content: mind('B') },
    { content: scanConverged },
    { content: judgeOutput },
  ]);
  globalThis.fetch = mock;
  await runCampfire('test question', API_BASE, API_KEY, { mindA: 'my-custom-model' });
  // Promise.all calls mindA first — it is always mock.calls[0]
  assert.equal(mock.calls[0].body.model, 'my-custom-model');
  // mindB (calls[1]) must use the default model, not the custom one
  assert.notEqual(mock.calls[1].body.model, 'my-custom-model');
  // Verify total calls: mindA + mindB + scan + judge = 4
  assert.equal(mock.calls.length, 4);
});
