// Pure decisions: where does the workflow go next? No I/O - trivially unit testable.
import { config } from '../config.ts'
import type { TicketData, TicketState } from '../schemas/ticket.ts'

export const routeByClassification = (data: TicketData): TicketState => {
  const classification = data.classification
  if (!classification || classification.confidence < 0.7) return 'ESCALATED' // not sure -> a human decides
  if (classification.category === 'spam') return 'CLOSED_SPAM'
  if (classification.category === 'complaint' || classification.category === 'other') return 'ESCALATED'
  return 'NEEDS_REPLY'
}

export const routeReview = (data: TicketData): TicketState => {
  if (data.review?.approved) return 'APPROVED'
  return (data.draft?.round ?? 0) >= config.maxDraftRounds ? 'ESCALATED' : 'REVISION_REQUESTED'
}
