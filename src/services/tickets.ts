import { randomUUID } from 'node:crypto'
import type { Db } from '../infra/db.js'
import type { Redis } from '../infra/redis.js'
import { found, pipeAsync, safely } from '../lib/result.js'
import type { Workflow } from '../lib/state-machine.js'
import { parseWith } from '../lib/validation.js'
import { logger } from '../logger.js'
import * as queueRepo from '../repository/queue.js'
import * as ticketsRepo from '../repository/tickets.js'
import {
  EmailSchema,
  TicketIdSchema,
  TicketMessageSchema,
  TicketStateSchema,
  type Email,
  type Ticket,
  type TicketData,
  type TicketState,
} from '../schemas/ticket.js'
import { currentTraceHeaders } from '../telemetry/propagation.js'
import { annotate, currentTraceId, linkTo } from '../telemetry/tracing.js'

export const validateEmail = parseWith(EmailSchema)
export const validateTicketId = parseWith(TicketIdSchema)
export const validateState = parseWith(TicketStateSchema)
export const parseTicketMessage = parseWith(TicketMessageSchema)

// ---- Episodes: every external event (email received, human review) starts a new trace ----

const currentEpisode = () => ({
  traceId: currentTraceId() ?? null,
  traceparent: currentTraceHeaders().traceparent ?? null,
})

const newTicket = (email: Email): Omit<Ticket, 'createdAt'> => {
  const id = randomUUID()
  const episode = currentEpisode()
  return {
    id,
    state: 'RECEIVED',
    history: [],
    data: { ticketId: id, email },
    traceIds: episode.traceId ? [episode.traceId] : [],
    lastTraceparent: episode.traceparent,
  }
}

// Link this episode's trace to the previous one, and remember it for the next one
export const startEpisode = (db: Db) => (ticket: Ticket) => {
  annotate({ 'ticket.id': ticket.id })
  linkTo(ticket.lastTraceparent ? { traceparent: ticket.lastTraceparent } : null, { 'link.reason': 'previous episode' })
  const { traceId, traceparent } = currentEpisode()
  return safely(async () => {
    if (traceId && traceparent) await ticketsRepo.recordEpisode(db, ticket.id, traceId, traceparent)
    return ticket
  })
}

// ---- Persistence ----

export const createTicket = (db: Db) => (email: Email) => safely(() => ticketsRepo.insert(db, newTicket(email)))

export const loadTicket = (db: Db) => (id: string) =>
  pipeAsync(
    id,
    (ticketId) => safely(() => ticketsRepo.findById(db, ticketId)),
    found<Ticket>(`ticket ${id} not found`),
  )

export const listTickets = (db: Db) => (state: TicketState) => safely(() => ticketsRepo.findByState(db, state))

export const persistWorkflow = (db: Db, ticketId: string) => (workflow: Workflow<TicketState, TicketData>) =>
  ticketsRepo.saveWorkflow(db, ticketId, workflow)

export const ticketCounts = (db: Db) => ticketsRepo.countByState(db)

// ---- Queue ----

export const enqueueTicket = (redis: Redis, queue: string) => (ticket: Ticket) =>
  safely(async () => {
    await queueRepo.push(redis, queue, { ticketId: ticket.id, headers: currentTraceHeaders() })
    return ticket
  })

export const nextMessage = (redis: Redis, queue: string): Promise<unknown> => queueRepo.pop(redis, queue, 5)

// ---- Side effects for the pipelines ----

export const recordReceived = (ticket: Ticket): void => {
  annotate({ 'ticket.id': ticket.id })
  logger.info({ ticketId: ticket.id }, 'email received')
}

export const recordEpisodeEnd = (ticket: Ticket): void => {
  annotate({ 'ticket.id': ticket.id, 'ticket.state': ticket.state })
  logger.info({ ticketId: ticket.id, state: ticket.state }, 'episode finished')
}
