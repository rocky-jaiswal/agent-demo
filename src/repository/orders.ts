import type { Db } from '../infra/db.js'
import type { Order } from '../schemas/ticket.js'

const COLUMNS = `id,
  customer_email AS "customerEmail",
  status,
  total_cents    AS "totalCents",
  tracking_code  AS "trackingCode"`

export const findById = async (db: Db, id: string): Promise<Order | undefined> =>
  (await db.query<Order>(`SELECT ${COLUMNS} FROM orders WHERE id = $1`, [id])).rows[0]

export const refund = async (db: Db, id: string): Promise<Order | undefined> =>
  (
    await db.query<Order>(
      `UPDATE orders SET status = 'refunded'
        WHERE id = $1 AND status IN ('processing', 'shipped', 'delivered')
    RETURNING ${COLUMNS}`,
      [id],
    )
  ).rows[0]
