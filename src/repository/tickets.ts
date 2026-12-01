import type { Db } from '../infra/db.ts'
import type { Workflow } from '../lib/state-machine.ts'
import type { Ticket, TicketData, TicketState, TicketSummary } from '../schemas/ticket.ts'

const COLUMNS = `id,
  state,
  data,
  history,
  trace_ids        AS "traceIds",
  last_traceparent AS "lastTraceparent",
  created_at       AS "createdAt"`

export const insert = async (db: Db, ticket: Omit<Ticket, 'createdAt'>): Promise<Ticket> =>
  (
    await db.query<Ticket>(
      `INSERT INTO tickets (id, state, data, history, trace_ids, last_traceparent)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
      [
        ticket.id,
        ticket.state,
        JSON.stringify(ticket.data),
        JSON.stringify(ticket.history),
        ticket.traceIds,
        ticket.lastTraceparent,
      ],
    )
  ).rows[0]

export const findById = async (db: Db, id: string): Promise<Ticket | undefined> =>
  (await db.query<Ticket>(`SELECT ${COLUMNS} FROM tickets WHERE id = $1`, [id])).rows[0]

export const findByState = async (db: Db, state: TicketState): Promise<TicketSummary[]> =>
  (
    await db.query<TicketSummary>(
      `SELECT id, state, data->'email'->>'subject' AS subject, created_at AS "createdAt"
         FROM tickets WHERE state = $1 ORDER BY created_at LIMIT 100`,
      [state],
    )
  ).rows

export const saveWorkflow = async (db: Db, id: string, workflow: Workflow<TicketState, TicketData>): Promise<void> => {
  await db.query(`UPDATE tickets SET state = $2, data = $3, history = $4, updated_at = now() WHERE id = $1`, [
    id,
    workflow.state,
    JSON.stringify(workflow.data),
    JSON.stringify(workflow.history),
  ])
}

export const recordEpisode = async (db: Db, id: string, traceId: string, traceparent: string): Promise<void> => {
  await db.query(`UPDATE tickets SET trace_ids = array_append(trace_ids, $2), last_traceparent = $3 WHERE id = $1`, [
    id,
    traceId,
    traceparent,
  ])
}

export const countByState = async (db: Db): Promise<{ state: string; count: number }[]> =>
  (await db.query<{ state: string; count: number }>(`SELECT state, count(*)::int AS count FROM tickets GROUP BY state`))
    .rows
