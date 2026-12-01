import { conflict, err, ok, pipeAsync, type Result } from '../lib/result.ts'
import { parseWith } from '../lib/validation.ts'
import { logger } from '../logger.ts'
import { ReviewSchema, type Review, type Ticket, type TicketData } from '../schemas/ticket.ts'
import { reviewWait, ticketReviews } from '../telemetry/metrics.ts'
import { annotate } from '../telemetry/tracing.ts'

export const validateReview = (input: unknown) =>
  pipeAsync(input, parseWith(ReviewSchema), (review): Result<Review> =>
    ok({ ...review, reviewedAt: new Date().toISOString() }),
  )

export const ensureAwaitingApproval = (ticket: Ticket): Result<Ticket> =>
  ticket.state === 'AWAITING_APPROVAL' ?
    ok(ticket)
  : err(conflict(`ticket ${ticket.id} is ${ticket.state}, not AWAITING_APPROVAL`))

// The core action of the review transition: just remember the human's decision
export const recordReview =
  (review: Review) =>
  (data: TicketData): Result<TicketData> =>
    ok({ ...data, review })

const waitingSince = (ticket: Ticket): number | undefined => {
  const entered = ticket.history.findLast((entry) => entry.to === 'AWAITING_APPROVAL')
  return entered && Date.parse(entered.at)
}

export const recordReviewOutcome = (ticket: Ticket): void => {
  const decision = ticket.data.review?.approved ? 'approved' : 'rejected'
  const since = waitingSince(ticket)
  ticketReviews.add(1, { decision })
  if (since) reviewWait.record((Date.parse(ticket.data.review?.reviewedAt ?? '') - since) / 1000)
  annotate({ 'ticket.review.decision': decision, 'ticket.state': ticket.state })
  logger.info({ ticketId: ticket.id, decision, state: ticket.state }, 'ticket reviewed')
}
