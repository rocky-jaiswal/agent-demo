import type { Db } from '../infra/db.ts'

export type OutgoingEmail = {
  readonly ticketId: string
  readonly to: string
  readonly subject: string
  readonly body: string
}

export const insert = async (db: Db, email: OutgoingEmail): Promise<string> =>
  (
    await db.query<{ id: string }>(
      `INSERT INTO sent_emails (ticket_id, to_address, subject, body) VALUES ($1, $2, $3, $4) RETURNING id`,
      [email.ticketId, email.to, email.subject, email.body],
    )
  ).rows[0].id
