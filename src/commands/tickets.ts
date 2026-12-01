import type { Db } from '../infra/db.ts'
import { pipeAsync } from '../lib/result.ts'
import { listTickets, loadTicket, validateState, validateTicketId } from '../services/tickets.ts'
import { traced } from '../telemetry/tracing.ts'

export const getTicket = (db: Db) => (id: unknown) =>
  pipeAsync(id, traced('ticket.validate_id', validateTicketId), traced('ticket.load', loadTicket(db)))

export const ticketsInState = (db: Db) => (state: unknown) =>
  pipeAsync(state, traced('ticket.validate_state', validateState), traced('ticket.list', listTickets(db)))
