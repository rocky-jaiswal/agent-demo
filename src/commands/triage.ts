import { SpanKind } from '@opentelemetry/api'
import type { Claude } from '../infra/claude.ts'
import type { Db } from '../infra/db.ts'
import { pipeAsync, safely, tap } from '../lib/result.ts'
import { match, runWorkflow, transitionState } from '../lib/state-machine.ts'
import type { Ticket, TicketData, TicketState } from '../schemas/ticket.ts'
import { classifyEmail } from '../services/classification.ts'
import { draftReply } from '../services/drafting.ts'
import { issueRefund, keepAsIs, resolutionFor, sendReply } from '../services/resolution.ts'
import { routeByClassification } from '../services/routing.ts'
import { loadTicket, parseTicketMessage, persistWorkflow, recordEpisodeEnd } from '../services/tickets.ts'
import { carrierOf } from '../telemetry/propagation.ts'
import { traced } from '../telemetry/tracing.ts'

export type TriageDeps = {
  readonly db: Db
  readonly claude: Claude
  readonly model: string
  readonly queue: string
}

const transition = transitionState<TicketState, TicketData>

// The whole support workflow, top to bottom. Each step only runs in its `underCondition` state,
// so running this list again on a persisted ticket resumes it where it stopped.
export const triageWorkflow = ({ db, claude, model }: TriageDeps) => [
  transition({
    name: 'ticket.classify',
    underCondition: 'RECEIVED',
    coreAction: classifyEmail(claude, model),
    successTo: routeByClassification, // -> NEEDS_REPLY | CLOSED_SPAM | ESCALATED
    errorTo: 'CLASSIFY_FAILED',
  }),
  transition({
    name: 'ticket.draft_reply',
    underCondition: ['NEEDS_REPLY', 'REVISION_REQUESTED'],
    coreAction: draftReply(claude, model, db),
    successTo: 'AWAITING_APPROVAL',
    errorTo: 'DRAFT_FAILED',
  }),

  // ---- the workflow stops here until a human reviews the draft (commands/review.ts) ----

  transition({
    name: 'ticket.send_reply',
    underCondition: 'APPROVED',
    coreAction: sendReply(db),
    successTo: 'REPLY_SENT',
    errorTo: 'SEND_FAILED',
  }),
  transition({
    name: 'ticket.resolve',
    underCondition: 'REPLY_SENT',
    coreAction: match(resolutionFor, { refund: issueRefund(db) }, keepAsIs),
    successTo: 'RESOLVED',
    errorTo: 'REFUND_FAILED',
  }),
]

const runEpisode = (deps: TriageDeps) => (ticket: Ticket) =>
  safely(async (): Promise<Ticket> => ({
    ...ticket,
    ...(await runWorkflow(triageWorkflow(deps), persistWorkflow(deps.db, ticket.id))(ticket)),
  }))

// One queue message = one episode: load the ticket, advance it as far as it can go
export const advanceTicket = (deps: TriageDeps) =>
  traced(
    'ticket.advance',
    (message: unknown) =>
      pipeAsync(
        message,
        parseTicketMessage,
        (parsed) => loadTicket(deps.db)(parsed.ticketId),
        runEpisode(deps),
        tap(recordEpisodeEnd),
      ),
    {
      kind: SpanKind.CONSUMER,
      parentFrom: carrierOf, // continue the trace of the API request that queued this
      attributes: {
        'messaging.system': 'redis',
        'messaging.destination.name': deps.queue,
        'messaging.operation.type': 'process',
      },
    },
  )
