import type { Redis } from '../infra/redis.js'

// A simple Redis list queue: LPUSH to produce, BRPOP to consume.
// BRPOP removes the message before it is processed - fine for a demo, use a Redis Stream with
// consumer groups (or a proper broker) when messages must not be lost.

export const push = async (redis: Redis, queue: string, message: unknown): Promise<void> => {
  await redis.lpush(queue, JSON.stringify(message))
}

export const pop = async (redis: Redis, queue: string, timeoutSeconds: number): Promise<unknown> => {
  const popped = await redis.brpop(queue, timeoutSeconds)
  return popped ? (JSON.parse(popped[1]) as unknown) : null
}
