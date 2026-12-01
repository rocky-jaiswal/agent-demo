// Close app resources on Ctrl-C / docker stop. The telemetry SDK flushes itself (see sdk.ts).
export const onStop = (cleanup: () => Promise<unknown>): void => {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      cleanup().catch((error: unknown) => console.error('cleanup failed', error))
    })
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
