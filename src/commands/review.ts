import type { Db } from '../infra/db.js'
import { pipeAsync, safely, tap } from '../lib/result.js'
import { runWorkflow, transitionState } from '../lib/state-machine.js'
import type { Review, Ticket, TicketData, TicketState } from '../schemas/ticket.js'
import { ensureAwaitingApproval, recordReview, recordReviewOutcome, validateReview } from '../services/review.js'
import { routeReview } from '../services/routing.js'
import { enqueueTicket, loadTicket, persistWorkflow, startEpisode, validateTicketId } from '../services/tickets.js'
import { traced } from '../telemetry/tracing.js'
import { publishOptions, type QueueDeps } from './intake.js'

// The human decision is a transition like any other - same machinery, same tracing
const reviewTransition = (review: Review) =>
  transitionState<TicketState, TicketData>({
    name: 'ticket.review',
    underCondition: 'AWAITING_APPROVAL',
    coreAction: recordReview(review),
    successTo: routeReview, // -> APPROVED | REVISION_REQUESTED | ESCALATED
    errorTo: 'ESCALATED',
  })

const applyReview = (db: Db, review: Review) => (ticket: Ticket) =>
  safely(async (): Promise<Ticket> => ({
    ...ticket,
    ...(await runWorkflow([reviewTransition(review)], persistWorkflow(db, ticket.id))(ticket)),
  }))

const decide = (deps: QueueDeps, review: Review) => (ticketId: unknown) =>
  pipeAsync(
    ticketId,
    traced('ticket.validate_id', validateTicketId),
    traced('ticket.load', loadTicket(deps.db)),
    traced('ticket.ensure_awaiting_approval', ensureAwaitingApproval),
    traced('episode.start', startEpisode(deps.db)), // new trace, linked to the episode that drafted the reply
    applyReview(deps.db, review),
    traced('queue.publish', enqueueTicket(deps.redis, deps.queue), publishOptions(deps.queue)),
    tap(recordReviewOutcome),
  )

// Episode 2+ starts here: a human approves or rejects the drafted reply - minutes or days later
export const reviewTicket = (deps: QueueDeps) => (ticketId: unknown, input: unknown) =>
  pipeAsync(
    input,
    traced('review.validate', validateReview),
    (review) => decide(deps, review)(ticketId),
  )
