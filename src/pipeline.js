import { PROMPTS, DEFAULT_MODELS, DEFAULT_OPTIONS } from './config.js';

async function callModel(apiBase, apiKey, model, systemPrompt, messages) {
  const url = `${apiBase.replace(/\/+$/, '')}/chat/completions`;
  const body = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      ...messages,
    ],
    stream: false,
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API error ${res.status} (${model}): ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

export async function runCampfire(question, apiBase, apiKey, options = {}) {
  const models = {
    mindA: options.mindA || DEFAULT_MODELS.mindA,
    mindB: options.mindB || DEFAULT_MODELS.mindB,
    scan:  options.scan  || DEFAULT_MODELS.scan,
    judge: options.judge || DEFAULT_MODELS.judge,
  };
  const maxRounds = options.maxRounds || DEFAULT_OPTIONS.maxRounds;
  const threshold = DEFAULT_OPTIONS.convergenceThreshold;

  let historyA = [{ role: 'user', content: question }];
  let historyB = [{ role: 'user', content: question }];
  let finalA = '', finalB = '', scanReport = '';
  let agreementPct = 0;
  let actualRounds = 0;

  // Add context if provided
  if (options.context) {
    const contextMsg = `[附加上下文]\n${options.context}\n\n[问题]\n${question}`;
    historyA = [{ role: 'user', content: contextMsg }];
    historyB = [{ role: 'user', content: contextMsg }];
  }

  const log = options.log || (() => {});

  for (let r = 1; r <= maxRounds; r++) {
    actualRounds = r;
    log(`Round ${r}/${maxRounds}: minds analyzing...`);

    // Minds phase — parallel
    const [resA, resB] = await Promise.all([
      callModel(apiBase, apiKey, models.mindA, PROMPTS.mind, historyA),
      callModel(apiBase, apiKey, models.mindB, PROMPTS.mind, historyB),
    ]);
    finalA = resA;
    finalB = resB;

    // Scan phase
    log(`Round ${r}/${maxRounds}: scanning divergence...`);
    scanReport = await callModel(apiBase, apiKey, models.scan, PROMPTS.scan, [
      { role: 'user', content: `MIND 1:\n${resA}\n\nMIND 2:\n${resB}` },
    ]);

    // Parse score
    const scoreMatch = scanReport.match(/\[分歧度评分:\s*(\d+)\/10\]/);
    if (!scoreMatch) {
      log('Warning: scan model did not output expected score format, defaulting to high divergence');
    }
    const divergence = scoreMatch ? parseInt(scoreMatch[1]) : 10;
    agreementPct = (10 - divergence) * 10;

    // Check for clarification request
    const clarifyMatch = scanReport.match(/\[需要澄清:\s*(.+?)\]/);
    if (clarifyMatch && r === 1) {
      log(`Clarification needed: ${clarifyMatch[1]}`);
      return {
        status: 'needs_clarification',
        conclusion: null,
        insights: [],
        conflicts: [],
        agreement_pct: agreementPct,
        rounds: actualRounds,
        model_a: models.mindA,
        model_b: models.mindB,
        clarification: clarifyMatch[1],
      };
    }

    // Convergence check
    if (divergence < threshold) {
      log(`Converged at ${agreementPct}% agreement, skipping remaining rounds.`);
      break;
    }

    // Continue: feed diff back to minds
    if (r < maxRounds) {
      log(`Agreement ${agreementPct}%, continuing to round ${r + 1}...`);
      const feedback = `差分审计揭示了以下分歧：\n${scanReport}\n\n请开放整合这些信息。若你的判断有调整，明确说明改变了什么；若仍坚持，给出新的具体理由。`;
      historyA.push({ role: 'assistant', content: resA }, { role: 'user', content: feedback });
      historyB.push({ role: 'assistant', content: resB }, { role: 'user', content: feedback });
    }
  }

  // Judge phase
  log('Synthesizing final conclusion...');
  const judgeInput = `意图: ${question}\nMIND 1:\n${finalA}\nMIND 2:\n${finalB}\nDIFF:\n${scanReport}`;
  const synthesis = await callModel(apiBase, apiKey, models.judge, PROMPTS.judge, [
    { role: 'user', content: judgeInput },
  ]);

  // Parse structured output
  const conclusionMatch = synthesis.match(/## 核心结论\n([\s\S]*?)(?=\n## |$)/);
  const insightsMatch = synthesis.match(/## 关键洞见\n([\s\S]*?)(?=\n## |$)/);
  const conflictsMatch = synthesis.match(/## 遗留分歧\n([\s\S]*?)(?=\n## |$)/);

  return {
    status: 'complete',
    conclusion: conclusionMatch ? conclusionMatch[1].trim() : synthesis,
    insights: insightsMatch ? insightsMatch[1].trim().split(/\n+/).filter(l => l.trim()) : [],
    conflicts: conflictsMatch ? conflictsMatch[1].trim().split(/\n+/).filter(l => l.trim()) : [],
    agreement_pct: agreementPct,
    rounds: actualRounds,
    model_a: models.mindA,
    model_b: models.mindB,
    clarification: null,
    raw_synthesis: synthesis,
  };
}
