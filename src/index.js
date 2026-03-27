#!/usr/bin/env node

import { runCampfire } from './pipeline.js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';

export function parseArgs(args) {
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--') && i + 1 < args.length) {
      const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      opts[key] = args[++i];
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  const question = opts.question;
  if (!question) {
    console.error('Usage: campfire --question "..." [--rounds N] [--output file.json] [--context "..."] [--mind-a model] [--mind-b model] [--scan model] [--judge model]');
    process.exit(1);
  }

  const apiBase = process.env.OPENAI_API_BASE || process.env.OPENAI_BASE_URL || '';
  const apiKey = process.env.OPENAI_API_KEY || '';

  if (!apiBase || !apiKey) {
    console.error('Error: OPENAI_API_BASE and OPENAI_API_KEY environment variables are required.');
    process.exit(1);
  }

  // Read context from file if it looks like a path
  let context = opts.context || null;
  if (context && !context.includes('\n') && context.length < 260) {
    if (existsSync(context)) {
      try { context = readFileSync(context, 'utf-8'); } catch (_) {}
    } else {
      process.stderr.write(`[campfire] Warning: context path not found, treating as literal text\n`);
    }
  }

  const pipelineOpts = {
    maxRounds: parseInt(opts.rounds) || 3,
    context,
    mindA: opts.mindA,
    mindB: opts.mindB,
    scan: opts.scan,
    judge: opts.judge,
    log: (msg) => process.stderr.write(`[campfire] ${msg}\n`),
  };

  try {
    const result = await runCampfire(question, apiBase, apiKey, pipelineOpts);
    const json = JSON.stringify(result, null, 2);

    if (opts.output) {
      writeFileSync(opts.output, json, 'utf-8');
      process.stderr.write(`[campfire] Result written to ${opts.output}\n`);
    } else {
      console.log(json);
    }
  } catch (err) {
    const errorResult = { status: 'error', error: err.message };
    if (opts.output) {
      writeFileSync(opts.output, JSON.stringify(errorResult, null, 2), 'utf-8');
    } else {
      console.log(JSON.stringify(errorResult, null, 2));
    }
    process.exit(1);
  }
}

// Only run as CLI entry point, not when imported by tests
if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  main();
}
