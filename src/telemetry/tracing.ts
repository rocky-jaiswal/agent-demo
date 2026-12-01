import {
  context,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type Span,
} from '@opentelemetry/api'
import { suppressTracing } from '@opentelemetry/core'
import { logger } from '../logger.js'
import { err, isErr, unexpected, type AppError, type Result, type Step } from '../lib/result.js'
import type { Carrier } from './propagation.js'

export const tracer = trace.getTracer('agent-demo')

type TraceOptions<A> = {
  readonly kind?: SpanKind
  readonly attributes?: Attributes
  // Continue a trace that started somewhere else (a queue message)
  readonly parentFrom?: (input: A) => Carrier
}

const parentOf = <A>(input: A, parentFrom?: (input: A) => Carrier): Context =>
  parentFrom ? propagation.extract(ROOT_CONTEXT, parentFrom(input)) : context.active()

export const markFailed = (span: Span, step: string, error: AppError): void => {
  span.setStatus({ code: SpanStatusCode.ERROR, message: error.message })
  span.setAttribute('error.type', error.kind)
  if ('cause' in error && error.cause instanceof Error) span.recordException(error.cause)
  logger.warn({ step, errorKind: error.kind }, error.message)
}

// Wraps a Result-returning step in a span (see the first post / otel-demo)
export const traced =
  <A, B>(name: string, step: Step<A, B>, options: TraceOptions<A> = {}) =>
  (input: A): Promise<Result<B>> =>
    tracer.startActiveSpan(
      name,
      { kind: options.kind ?? SpanKind.INTERNAL, attributes: options.attributes },
      parentOf(input, options.parentFrom),
      async (span) => {
        try {
          const result = await step(input)
          if (isErr(result)) markFailed(span, name, result.error)
          return result
        } catch (cause) {
          const error = unexpected(cause)
          markFailed(span, name, error)
          return err(error)
        } finally {
          span.end()
        }
      },
    )

export const untraced = <T>(work: () => Promise<T>): Promise<T> =>
  context.with(suppressTracing(context.active()), work)

export const annotate = (attributes: Attributes): void => {
  trace.getActiveSpan()?.setAttributes(attributes)
}

// A long-running workflow is several traces ("episodes"), not one trace that stays open for
// hours. Each episode links back to the previous one.
export const linkTo = (carrier: Carrier | null, attributes: Attributes = {}): void => {
  const spanContext = carrier && trace.getSpanContext(propagation.extract(ROOT_CONTEXT, carrier))
  if (spanContext) trace.getActiveSpan()?.addLink({ context: spanContext, attributes })
}

export const currentTraceId = (): string | undefined => trace.getActiveSpan()?.spanContext().traceId
