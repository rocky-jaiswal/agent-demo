import type { Request, Response } from 'express'
import { receiveEmail, type QueueDeps } from '../../commands/intake.js'
import { reviewTicket } from '../../commands/review.js'
import { getTicket, ticketsInState } from '../../commands/tickets.js'
import { respond } from './respond.js'

export const postEmail = (deps: QueueDeps) => async (req: Request, res: Response) =>
  respond(res, 202)(await receiveEmail(deps)(req.body))

export const listTickets = (deps: QueueDeps) => async (req: Request, res: Response) =>
  respond(res, 200)(await ticketsInState(deps.db)(req.query.state ?? 'AWAITING_APPROVAL'))

export const showTicket = (deps: QueueDeps) => async (req: Request, res: Response) =>
  respond(res, 200)(await getTicket(deps.db)(req.params.id))

export const postReview = (deps: QueueDeps) => async (req: Request, res: Response) =>
  respond(res, 202)(await reviewTicket(deps)(req.params.id, req.body))
