import { Redis } from 'ioredis'

export type { Redis }

// maxRetriesPerRequest: null -> blocking commands (BRPOP) are not aborted by retries
export const createRedis = (url: string): Redis => new Redis(url, { maxRetriesPerRequest: null })
