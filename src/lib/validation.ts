import type { z } from 'zod'
import { err, ok, validation, type Result } from './result.ts'

const describe = (error: z.ZodError): string =>
  error.issues.map((issue) => `${issue.path.map(String).join('.') || 'input'}: ${issue.message}`).join('; ')

export const parseWith =
  <T>(schema: z.ZodType<T>) =>
  (input: unknown): Result<T> => {
    const parsed = schema.safeParse(input)
    return parsed.success ? ok(parsed.data) : err(validation(describe(parsed.error)))
  }
