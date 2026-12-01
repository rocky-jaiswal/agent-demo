import type { Db } from '../infra/db.js'
import { err, found, ok, pipeAsync, safely, validation, type Result } from '../lib/result.js'
import * as ordersRepo from '../repository/orders.js'
import * as sentEmailsRepo from '../repository/sent-emails.js'
import type { Order, TicketData } from '../schemas/ticket.js'

const replyFor = (data: TicketData, body: string): sentEmailsRepo.OutgoingEmail => ({
  ticketId: data.ticketId,
  to: data.email.from,
  subject: `Re: ${data.email.subject}`,
  body,
})

export const sendReply = (db: Db) => (data: TicketData) =>
  data.draft
    ? safely(async () => ({ ...data, replyId: await sentEmailsRepo.insert(db, replyFor(data, data.draft!.text)) }))
    : err(validation('there is no approved draft to send'))

// A refund request without an order id got a reply asking for it - there is nothing to refund (yet)
export const resolutionFor = (data: TicketData): 'refund' | 'reply_only' =>
  data.classification?.category === 'refund' && data.classification.orderId ? 'refund' : 'reply_only'

export const issueRefund = (db: Db) => (data: TicketData) =>
  pipeAsync(
    data.classification?.orderId,
    found<string>('the email does not mention an order id'),
    (orderId) => safely(() => ordersRepo.refund(db, orderId)),
    found<Order>(`order ${data.classification?.orderId} not found or not refundable`),
    (order): Result<TicketData> => ok({ ...data, refundedOrderId: order.id }),
  )

export const keepAsIs = (data: TicketData): Result<TicketData> => ok(data)
