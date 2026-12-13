// Numbers from the real evaluation run (eval/results/2026-12-13T07-00-40-890Z.md):
// 30 Indian small businesses, Groq free tier, model qwen/qwen3.8-27b.
export const EVAL = {
  runAt: '13 Dec 2026',
  model: 'qwen/qwen3.8-27b on Groq (free tier)',
  businesses: 30,
  workflowsCompleted: 100,
  aiCopy: 93.3,
  aiMarketing: 66.7,
  allChecksPassed: 90,
  auditScore: 84.8,
  llmP50ms: 1907,
  llmP95ms: 2673,
  endToEndP50s: 85.4,
  costPerSiteUsd: 0.000133,
  recoveredByRetry: 38,
  gaveUp: 12,
  checks: [
    ['Specific headline (not generic)', 93.3],
    ['3+ services listed', 100],
    ['SEO description 50–160 chars', 96.7],
    ['3+ SEO keywords', 100],
    ['Page names the business', 100],
    ['No unfilled placeholders', 100],
    ['No invented testimonials', 100]
  ]
};
