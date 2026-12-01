import { SpanKind } from '@opentelemetry/api'
import type { Db } from '../infra/db.ts'
import type { Redis } from '../infra/redis.ts'
import { pipeAsync, tap } from '../lib/result.ts'
import { createTicket, enqueueTicket, recordReceived, validateEmail } from '../services/tickets.ts'
import { traced } from '../telemetry/tracing.ts'

export type QueueDeps = {
  readonly db: Db
  readonly redis: Redis
  readonly queue: string
}

export const publishOptions = (queue: string) => ({
  kind: SpanKind.PRODUCER,
  attributes: {
    'messaging.system': 'redis',
    'messaging.destination.name': queue,
    'messaging.operation.type': 'send',
  },
})

// Episode 1 starts here: an email arrives
export const receiveEmail = (deps: QueueDeps) => (input: unknown) =>
  pipeAsync(
    input,
    traced('email.validate', validateEmail),
    traced('ticket.create', createTicket(deps.db)),
    traced('queue.publish', enqueueTicket(deps.redis, deps.queue), publishOptions(deps.queue)),
    tap(recordReceived),
  )
