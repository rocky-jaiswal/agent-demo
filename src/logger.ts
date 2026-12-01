import { pino } from 'pino'

// Plain pino. @opentelemetry/instrumentation-pino (part of the auto-instrumentations)
// adds trace_id / span_id to every line AND ships the records over OTLP to Loki.
export const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' })
