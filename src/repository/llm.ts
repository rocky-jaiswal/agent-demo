// Foundational LLM calls: build the request, call Claude, record usage. No business logic.
//
// Every call is traced by the Claude SDK itself: an `anthropic.messages.create` span with
// gen_ai.* attributes (model, token usage), nested under whatever span is active. With
// `conversationId` set to the ticket id, all LLM calls of one ticket - across episodes - share
// gen_ai.conversation.id.
import type { BetaMessage, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { BetaRunnableTool } from '@anthropic-ai/sdk/lib/tools/BetaRunnableTool'
import type { z } from 'zod'
import { prices } from '../config.ts'
import type { Claude } from '../infra/claude.ts'
import { estimatedCost, operationDuration, tokenUsage } from '../telemetry/metrics.ts'

// On a refusal, the API retries the request on a fallback model it picks by refusal category
const fallback = () => ({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const })

export type Prompt = {
  readonly model: string
  readonly system: string
  readonly messages: BetaMessageParam[]
  readonly effort: 'low' | 'medium' | 'high'
  readonly maxTokens: number
}

const recordUsage = (operation: string, model: string, messages: readonly BetaMessage[], seconds: number) => {
  const attributes = {
    'gen_ai.operation.name': operation,
    'gen_ai.request.model': model,
    'gen_ai.provider.name': 'anthropic',
  }
  const input = messages.reduce((sum, message) => sum + message.usage.input_tokens, 0)
  const output = messages.reduce((sum, message) => sum + message.usage.output_tokens, 0)
  const price = prices[model] ?? { input: 0, output: 0 }

  tokenUsage.record(input, { ...attributes, 'gen_ai.token.type': 'input' })
  tokenUsage.record(output, { ...attributes, 'gen_ai.token.type': 'output' })
  operationDuration.record(seconds, attributes)
  estimatedCost.add((input * price.input + output * price.output) / 1_000_000, attributes)
}

const timed = async <T>(work: () => Promise<T>): Promise<{ readonly value: T; readonly seconds: number }> => {
  const started = performance.now()
  const value = await work()
  return { value, seconds: (performance.now() - started) / 1000 }
}

// Structured output: the response is validated against the zod schema
export const parse = async <T>(claude: Claude, prompt: Prompt, schema: z.ZodType<T>, conversationId: string) => {
  const { value, seconds } = await timed(() =>
    claude.beta.messages.parse(
      {
        ...fallback(),
        model: prompt.model,
        max_tokens: prompt.maxTokens,
        system: prompt.system,
        messages: prompt.messages,
        output_config: { effort: prompt.effort, format: betaZodOutputFormat(schema) },
      },
      { openTelemetry: { conversationId } },
    ),
  )
  recordUsage('classify', prompt.model, [value], seconds)
  return value
}

// Agentic step: the SDK's tool runner loops until Claude stops calling tools
export const runWithTools = async (
  claude: Claude,
  prompt: Prompt,
  tools: BetaRunnableTool[],
  conversationId: string,
): Promise<BetaMessage | undefined> => {
  const { value: messages, seconds } = await timed(async () => {
    const runner = claude.beta.messages.toolRunner(
      {
        ...fallback(),
        model: prompt.model,
        max_tokens: prompt.maxTokens,
        max_iterations: 5,
        system: prompt.system,
        messages: prompt.messages,
        tools,
        output_config: { effort: prompt.effort },
      },
      { openTelemetry: { conversationId } },
    )
    const collected: BetaMessage[] = []
    for await (const message of runner) collected.push(message)
    return collected
  })
  recordUsage('draft', prompt.model, messages, seconds)
  return messages.at(-1)
}
