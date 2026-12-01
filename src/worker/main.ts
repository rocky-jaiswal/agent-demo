import { advanceTicket } from '../commands/triage.ts'
import { config } from '../config.ts'
import { createClaude } from '../infra/claude.ts'
import { createDb } from '../infra/db.ts'
import { createRedis } from '../infra/redis.ts'
import { safely } from '../lib/result.ts'
import { TICKET_STATES } from '../schemas/ticket.ts'
import { onStop } from '../lifecycle.ts'
import { logger } from '../logger.ts'
import { nextMessage, ticketCounts } from '../services/tickets.ts'
import { ticketsByState } from '../telemetry/metrics.ts'
import { untraced } from '../telemetry/tracing.ts'

const db = createDb(config.databaseUrl)
const redis = createRedis(config.redisUrl)
const claude = createClaude(config)
const advance = advanceTicket({ db, claude, model: config.model, queue: config.queueName })

// Report every state, 0 included - otherwise a state that emptied keeps its last count forever
ticketsByState.addCallback(async (observer) => {
  const counts = await untraced(() => ticketCounts(db))
  TICKET_STATES.forEach((state) => observer.observe(counts.find((row) => row.state === state)?.count ?? 0, { state }))
})

let running = true
onStop(async () => {
  running = false
})

logger.info({ model: config.model, llm: config.useRealClaude ? 'claude' : 'fake' }, 'support-agent started')

// oxlint-disable-next-line no-unmodified-loop-condition -- flipped by the onStop callback
while (running) {
  const polled = await untraced(() => safely(() => nextMessage(redis, config.queueName)))
  if ('ok' in polled && polled.ok != null) await advance(polled.ok)
}

await Promise.all([db.end(), redis.quit()])
