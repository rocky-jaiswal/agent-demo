import { context, propagation } from '@opentelemetry/api'

// W3C trace context as plain data: { traceparent: '00-<trace-id>-<span-id>-01', tracestate?: '...' }
export type Carrier = Record<string, string>

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

// Snapshot the current trace context so it can be stored (outbox row) or sent (queue message)
export const currentTraceHeaders = (): Carrier => {
  const carrier: Carrier = {}
  propagation.inject(context.active(), carrier)
  return carrier
}

// Read the trace context back from an (as yet unvalidated) message
export const carrierOf = (message: unknown): Carrier =>
  isRecord(message) && isRecord(message.headers) ?
    Object.fromEntries(
      Object.entries(message.headers).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    )
  : {}
