import pg from 'pg'
import { err, isErr, safely, unexpected, type Result } from '../lib/result.ts'

export type Db = pg.Pool
export type Tx = pg.PoolClient

export const createDb = (connectionString: string): Db => new pg.Pool({ connectionString })

const runInTransaction = async <T>(tx: Tx, work: (tx: Tx) => Promise<Result<T>>): Promise<Result<T>> => {
  try {
    await tx.query('BEGIN')
    const result = await work(tx)
    await tx.query(isErr(result) ? 'ROLLBACK' : 'COMMIT')
    return result
  } catch (cause) {
    await tx.query('ROLLBACK').catch(() => undefined)
    return err(unexpected(cause))
  } finally {
    tx.release()
  }
}

// Result-aware transaction: an error Result rolls back, an ok Result commits.
export const inTransaction = async <T>(db: Db, work: (tx: Tx) => Promise<Result<T>>): Promise<Result<T>> => {
  const connected = await safely(() => db.connect())
  return isErr(connected) ? connected : runInTransaction(connected.ok, work)
}
