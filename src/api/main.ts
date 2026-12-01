import express, { type NextFunction, type Request, type Response } from 'express'
import { config } from '../config.js'
import { createDb } from '../infra/db.js'
import { createRedis } from '../infra/redis.js'
import { onStop } from '../lifecycle.js'
import { logger } from '../logger.js'
import { currentTraceId } from '../telemetry/tracing.js'
import { listTickets, postEmail, postReview, showTicket } from './controllers/tickets.js'

const deps = {
  db: createDb(config.databaseUrl),
  redis: createRedis(config.redisUrl),
  queue: config.queueName,
}

const traceIdHeader = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('x-trace-id', currentTraceId() ?? 'none')
  next()
}

const app = express()
  .use(express.json())
  .use(traceIdHeader)
  .post('/emails', postEmail(deps)) // the support inbox
  .get('/tickets', listTickets(deps)) // ?state=AWAITING_APPROVAL
  .get('/tickets/:id', showTicket(deps)) // state, history, data, trace ids
  .post('/tickets/:id/review', postReview(deps)) // { approved, feedback?, reviewer }

const server = app.listen(config.port, () => logger.info({ port: config.port }, 'support-api listening'))

onStop(async () => {
  server.close()
  await Promise.all([deps.db.end(), deps.redis.quit()])
})
