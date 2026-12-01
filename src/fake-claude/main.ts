// A tiny stand-in for the Claude Messages API (POST /v1/messages), for running the demo without
// an API key and at zero cost. The app uses the REAL Anthropic SDK against it - only the base URL
// differs - so the SDK's tracing, structured output parsing and tool runner all run for real.
//
// It understands just enough: structured-output requests (classification), tool-runner
// requests (drafting, with one lookup_order round trip), token usage, and the odd overload error.
import { randomUUID } from 'node:crypto'
import express, { type Request, type Response } from 'express'

import { config } from '../config.ts'
import { sleep } from '../lifecycle.ts'

type Block = { type: string; text?: string; content?: unknown; name?: string }
type Message = { role: 'user' | 'assistant'; content: string | Block[] }
type MessagesRequest = {
  model: string
  messages: Message[]
  tools?: { name: string }[]
  output_config?: { format?: unknown }
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const FAILURE_RATE = 0.04

const blocksOf = (message: Message): Block[] =>
  typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : message.content

const userText = (request: MessagesRequest): string =>
  request.messages
    .filter((message) => message.role === 'user')
    .flatMap(blocksOf)
    .flatMap((block) => (block.type === 'text' && block.text ? [block.text] : []))
    .join('\n')

const toolResultOf = (request: MessagesRequest): string | undefined => {
  const block = request.messages.flatMap(blocksOf).find((candidate) => candidate.type === 'tool_result')
  if (!block) return undefined
  return typeof block.content === 'string' ?
      block.content
    : (block.content as Block[] | undefined)?.map((part) => part.text ?? '').join('')
}

// The customer's email only - not our instructions around it
const emailOf = (text: string): string => text.match(/<email>([\s\S]*?)<\/email>/)?.[1] ?? text

// ---- "Model" behaviour ----

const classify = (text: string) => {
  const email = emailOf(text).toLowerCase()
  const [category, confidence] =
    /win |prize|crypto|lottery|click here/.test(email) ? ['spam', 0.97]
    : /refund|money back/.test(email) ? ['refund', 0.92]
    : /where|tracking|arrive|status|deliver/.test(email) ? ['order_status', 0.9]
    : /terrible|angry|disappointed|worst/.test(email) ? ['complaint', 0.86]
    : ['other', 0.55]
  return {
    category,
    urgency: /urgent|asap|immediately/.test(email) ? 'high' : 'normal',
    confidence,
    orderId: email.match(UUID)?.[0] ?? null,
    summary: `Customer email about ${category.replace('_', ' ')}.`,
  }
}

const replyFor = (text: string, toolResult: string | undefined): string => {
  const wantsRefund = /refund|money back/i.test(emailOf(text))
  const revised = /<feedback>/.test(text) ? 'Thank you for your patience. ' : ''
  const order = toolResult ? (JSON.parse(toolResult) as Record<string, string>) : undefined
  const body =
    !order ? 'Could you send us your order id? Then we can look into this right away.'
    : order.error ? `We could not find an order with that id - could you double check it for us?`
    : wantsRefund && order.status !== 'refunded' ?
      `We're sorry the order didn't work out. Your refund of ${(Number(order.totalCents) / 100).toFixed(2)} EUR will be issued as soon as a colleague has approved it.`
    : order.status === 'shipped' ?
      `Good news - your order is on its way! You can follow it with tracking code ${order.trackingCode}.`
    : order.status === 'processing' ? 'Your order is being prepared and will ship within the next two working days.'
    : `Our records show your order as ${order.status}.`
  return `Hi,\n\n${revised}${body}\n\nWarm regards,\nThe Bean There Support Team`
}

// ---- Wire format ----

const usageFor = (request: MessagesRequest, output: string) => ({
  input_tokens: Math.ceil(JSON.stringify(request).length / 4),
  output_tokens: Math.ceil(output.length / 4) + Math.floor(50 + Math.random() * 250), // + "thinking"
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
})

const message = (request: MessagesRequest, content: Block[] | object[], stopReason: string) => ({
  id: `msg_fake_${randomUUID().replaceAll('-', '')}`,
  type: 'message',
  role: 'assistant',
  model: request.model,
  content,
  stop_reason: stopReason,
  stop_sequence: null,
  stop_details: null,
  usage: usageFor(request, JSON.stringify(content)),
})

const respondTo = (request: MessagesRequest) => {
  const text = userText(request)
  const toolResult = toolResultOf(request)
  const orderId = emailOf(text).match(UUID)?.[0]

  if (request.output_config?.format) {
    return message(request, [{ type: 'text', text: JSON.stringify(classify(text)) }], 'end_turn')
  }
  if (request.tools?.some((tool) => tool.name === 'lookup_order') && orderId && !toolResult) {
    return message(
      request,
      [
        { type: 'text', text: 'Let me look up that order.' },
        {
          type: 'tool_use',
          id: `toolu_fake_${randomUUID().slice(0, 8)}`,
          name: 'lookup_order',
          input: { orderId },
        },
      ],
      'tool_use',
    )
  }
  return message(request, [{ type: 'text', text: replyFor(text, toolResult) }], 'end_turn')
}

const handle = async (req: Request, res: Response) => {
  const request = req.body as MessagesRequest
  await sleep(request.output_config?.format ? 300 + Math.random() * 600 : 600 + Math.random() * 1400)
  Math.random() < FAILURE_RATE ?
    res.status(529).json({
      type: 'error',
      error: { type: 'overloaded_error', message: 'Overloaded (fake)' },
    })
  : res.json(respondTo(request))
}

express()
  .use(express.json({ limit: '5mb' }))
  .post('/v1/messages', handle)
  .listen(config.fakeClaudePort, () => console.log(`fake Claude listening on :${config.fakeClaudePort}`))
