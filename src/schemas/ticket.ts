import { z } from 'zod'
import type { Workflow } from '../lib/state-machine.js'

// ---- States ----

export const TICKET_STATES = [
  'RECEIVED',
  'CLASSIFY_FAILED',
  'CLOSED_SPAM',
  'ESCALATED',
  'NEEDS_REPLY',
  'DRAFT_FAILED',
  'AWAITING_APPROVAL',
  'REVISION_REQUESTED',
  'APPROVED',
  'SEND_FAILED',
  'REPLY_SENT',
  'REFUND_FAILED',
  'RESOLVED',
] as const

export type TicketState = (typeof TICKET_STATES)[number]

// ---- Incoming data (validated) ----

export const EmailSchema = z.object({
  from: z.email(),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(10_000),
})

export const ReviewSchema = z.object({
  approved: z.boolean(),
  feedback: z.string().max(2_000).optional(),
  reviewer: z.string().min(1).max(100),
})

export const TicketIdSchema = z.uuid()

export const TicketStateSchema = z.enum(TICKET_STATES)

export const TicketMessageSchema = z.object({
  ticketId: z.uuid(),
  headers: z.record(z.string(), z.string()),
})

// ---- LLM output (structured output schema) ----

export const ClassificationSchema = z.object({
  category: z
    .enum(['order_status', 'refund', 'complaint', 'spam', 'other'])
    .describe('What the customer wants'),
  urgency: z.enum(['low', 'normal', 'high']),
  confidence: z.number().describe('How sure you are about the category, from 0 to 1'),
  orderId: z.string().nullable().describe('The order id (a UUID) if the email mentions one, otherwise null'),
  summary: z.string().describe('One sentence: what the customer wants'),
})

export const OrderLookupSchema = z.object({
  orderId: z.string().describe('The order id (a UUID)'),
})

// ---- Domain data ----

export type Email = z.infer<typeof EmailSchema>
export type Classification = z.infer<typeof ClassificationSchema>
export type Category = Classification['category']
export type Review = z.infer<typeof ReviewSchema> & { readonly reviewedAt: string }

export type Draft = {
  readonly text: string
  readonly round: number
}

export type TicketData = {
  readonly ticketId: string
  readonly email: Email
  readonly classification?: Classification
  readonly draft?: Draft
  readonly review?: Review
  readonly replyId?: string
  readonly refundedOrderId?: string
}

export type Ticket = Workflow<TicketState, TicketData> & {
  readonly id: string
  readonly traceIds: readonly string[] // one trace per episode - the support lookup
  readonly lastTraceparent: string | null // to link the next episode to this one
  readonly createdAt: Date
}

export type TicketSummary = Pick<Ticket, 'id' | 'state' | 'createdAt'> & { readonly subject: string }

export type Order = {
  readonly id: string
  readonly customerEmail: string
  readonly status: string
  readonly totalCents: number
  readonly trackingCode: string | null
}

export type QueueMessage = z.infer<typeof TicketMessageSchema>
