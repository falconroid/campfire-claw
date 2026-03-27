import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const promptDir = join(__dirname, '..', 'prompts');

function loadPrompt(name) {
  try {
    return readFileSync(join(promptDir, `${name}.md`), 'utf-8').trim();
  } catch (e) {
    console.error(`[campfire] Warning: prompt file ${name}.md not found, using empty prompt`);
    return '';
  }
}

export const PROMPTS = {
  mind: loadPrompt('mind'),
  scan: loadPrompt('scan'),
  judge: loadPrompt('judge'),
};

export const DEFAULT_MODELS = {
  mindA: process.env.CAMPFIRE_MIND_A || 'claude-opus-4-6',
  mindB: process.env.CAMPFIRE_MIND_B || 'gpt-5.4',
  scan:  process.env.CAMPFIRE_SCAN   || 'kimi-k2.5',
  judge: process.env.CAMPFIRE_JUDGE  || 'gemini-3.1-pro-preview',
};

export const DEFAULT_OPTIONS = {
  maxRounds: 3,
  convergenceThreshold: 4, // divergence score < 4 = converged
};
