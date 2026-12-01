import Anthropic from '@anthropic-ai/sdk'

export type Claude = Anthropic

// The real SDK in both modes - only the base URL differs. So the fake run exercises the same
// code path, including the SDK's built-in OpenTelemetry spans (gen_ai.* attributes, token usage).
export const createClaude = (options: { readonly useRealClaude: boolean; readonly fakeClaudeUrl: string }): Claude =>
  options.useRealClaude
    ? new Anthropic() // ANTHROPIC_API_KEY or an `ant auth login` profile
    : new Anthropic({ baseURL: options.fakeClaudeUrl, apiKey: 'fake-key', maxRetries: 0 })
