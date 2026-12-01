import type { Response } from 'express'
import { isErr, type AppError, type Result } from '../../lib/result.js'
import { currentTraceId } from '../../telemetry/tracing.js'

const statusOf = {
  validation: 400,
  'not-found': 404,
  conflict: 409,
  unexpected: 500,
} as const satisfies Record<AppError['kind'], number>

// Never leak internals - hand out the trace id instead, it leads straight to the problem
const bodyOf = (error: AppError) => ({
  error: error.kind === 'unexpected' ? 'something went wrong' : error.message,
  traceId: currentTraceId(),
})

export const respond =
  <T>(res: Response, successStatus: number) =>
  (result: Result<T>): void => {
    isErr(result)
      ? res.status(statusOf[result.error.kind]).json(bodyOf(result.error))
      : res.status(successStatus).json(result.ok)
  }
