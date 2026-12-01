const env = (name: string, fallback: string): string => process.env[name] ?? fallback

export const config = {
  port: Number(env('PORT', '3001')), // 3000 is Grafana
  databaseUrl: env('DATABASE_URL', 'postgres://agent:agent@localhost:5432/support'),
  redisUrl: env('REDIS_URL', 'redis://localhost:6379'),
  queueName: env('QUEUE_NAME', 'queue:ticket-events'),

  // LLM - a local fake Messages API by default, real Claude with USE_REAL_CLAUDE=1
  useRealClaude: process.env.USE_REAL_CLAUDE === '1',
  fakeClaudeUrl: env('FAKE_CLAUDE_URL', 'http://localhost:4010'),
  fakeClaudePort: Number(env('FAKE_CLAUDE_PORT', '4010')),
  model: env('CLAUDE_MODEL', 'claude-opus-5-5'),

  maxDraftRounds: 2,
} as const

// USD per million tokens, for the estimated cost metric
export const prices: Record<string, { readonly input: number; readonly output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
}
