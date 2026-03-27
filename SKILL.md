---
name: campfire
description: >
  Multi-model comparative analysis engine. Use when you need high-confidence
  answers, want to cross-validate your reasoning, or face ambiguous questions
  with multiple valid interpretations. Runs two independent AI models in
  parallel on the same question, quantifies their agreement level, and
  synthesizes a final conclusion. Think of it as ordering a second medical
  opinion before making a diagnosis.
version: 1.0.0
metadata:
  openclaw:
    requires:
      env: [OPENAI_API_BASE, OPENAI_API_KEY]
    primaryEnv: OPENAI_API_KEY
    emoji: "🔥"
    homepage: https://github.com/Falconroid/campfire-html
---

# Campfire — Multi-Model Comparative Analysis

## When to use

- The question involves a **decision where being wrong is costly** (strategy, investment, architecture choices)
- You are **not confident** in your own answer and want cross-validation
- The question is **ambiguous** with multiple valid interpretations
- You need to **fact-check claims** before presenting them
- The user explicitly asks for a "deeper analysis", "second opinion", or "thorough review"

## When NOT to use

- Simple factual lookups ("What is the capital of France?")
- Creative writing, brainstorming, or code generation
- Casual conversation or greetings
- Questions the user wants answered quickly — campfire takes 30-90 seconds

## How to invoke

Run the campfire script with the question as the `--question` argument:

```bash
node <skill-dir>/src/index.js --question "Should we migrate from PostgreSQL to MongoDB for our real-time analytics pipeline?"
```

### Options

| Flag | Default | Description |
|------|---------|-------------|
| `--question` | (required) | The question to analyze |
| `--rounds` | `3` | Max debate rounds (1-5) |
| `--output` | stdout | Write JSON to file instead of stdout |
| `--context` | | Additional context (file content, background info) |
| `--mind-a` | `claude-opus-4-6` | Model for Mind α |
| `--mind-b` | `gpt-5.4` | Model for Mind β |
| `--scan` | `kimi-k2.5` | Model for divergence scanner |
| `--judge` | `gemini-3.1-pro-preview` | Model for final synthesis |

Models can also be configured via environment variables: `CAMPFIRE_MIND_A`, `CAMPFIRE_MIND_B`, `CAMPFIRE_SCAN`, `CAMPFIRE_JUDGE`.

## Async pattern (recommended for complex questions)

For questions that need deep analysis, run campfire in the background so you don't block the conversation:

```bash
node <skill-dir>/src/index.js --question "..." --output campfire_result.json &
```

Tell the user: "I'm running a deeper comparative analysis on this. I'll have results shortly."

Then check the result:
```bash
cat campfire_result.json
```

Progress logs go to stderr, so the agent can monitor:
```
[campfire] Round 1/3: minds analyzing...
[campfire] Round 1/3: scanning divergence...
[campfire] Agreement 40%, continuing to round 2...
[campfire] Synthesizing final conclusion...
```

## Understanding the output

### Successful analysis (`status: "complete"`)

```json
{
  "status": "complete",
  "conclusion": "Direct answer to the question...",
  "insights": ["Key finding 1", "Key finding 2"],
  "conflicts": ["Unresolved disagreement (if any)"],
  "agreement_pct": 70,
  "rounds": 2,
  "model_a": "claude-opus-4-6",
  "model_b": "gpt-5.4",
  "clarification": null,
  "raw_synthesis": "Full unstructured judge output (markdown)..."
}
```

### Ambiguous question (`status: "needs_clarification"`)

If the divergence stems from question ambiguity (not analytical disagreement), campfire returns early:

```json
{
  "status": "needs_clarification",
  "conclusion": null,
  "insights": [],
  "conflicts": [],
  "agreement_pct": 20,
  "rounds": 1,
  "model_a": "claude-opus-4-6",
  "model_b": "gpt-5.4",
  "clarification": "Are you asking about remote work for ICs or for managers?"
}
```

When you see this, ask the user the clarification question, then re-run with their answer appended to `--question`.

### Error (`status: "error"`)

```json
{
  "status": "error",
  "error": "API error 401 (claude-opus-4-6): Unauthorized"
}
```

### Agreement percentage guide

| Range | Meaning | What to do |
|-------|---------|------------|
| 80-100% | Strong consensus | Present the conclusion confidently |
| 50-79% | Partial agreement | Present conclusion but mention the conflicts |
| 20-49% | Significant disagreement | Present both sides, let the user decide |
| 0-19% | Fundamental opposition | The question may need reframing — check `clarification` |

### Clarification requests

If `clarification` is not null, the question was ambiguous. Ask the user for the missing information before presenting results. Example: `"clarification": "Are you asking about remote work for individual contributors or for managers?"`.

## How it works internally

1. Two independent AI models (Mind α and Mind β) analyze the question in parallel
2. A scan engine compares their outputs and scores agreement (1-10)
3. If agreement is low, both minds receive the diff report and iterate
4. A judge model synthesizes the final conclusion from both perspectives

The human user is part of the campfire too — via clarification requests when the question is ambiguous.
