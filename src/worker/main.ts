import { advanceTicket } from '../commands/triage.js'
import { config } from '../config.js'
import { createClaude } from '../infra/claude.js'
import { createDb } from '../infra/db.js'
import { createRedis } from '../infra/redis.js'
import { safely } from '../lib/result.js'
import { TICKET_STATES } from '../schemas/ticket.js'
import { onStop } from '../lifecycle.js'
import { logger } from '../logger.js'
import { nextMessage, ticketCounts } from '../services/tickets.js'
import { ticketsByState } from '../telemetry/metrics.js'
import { untraced } from '../telemetry/tracing.js'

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

while (running) {
  const polled = await untraced(() => safely(() => nextMessage(redis, config.queueName)))
  if ('ok' in polled && polled.ok != null) await advance(polled.ok)
}

await Promise.all([db.end(), redis.quit()])
