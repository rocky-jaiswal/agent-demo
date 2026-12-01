// The whole Result "framework". Mirrors {:ok v} / {:error e} from Clojure.

export type AppError =
  | { readonly kind: 'validation'; readonly message: string }
  | { readonly kind: 'not-found'; readonly message: string }
  | { readonly kind: 'conflict'; readonly message: string }
  | { readonly kind: 'unexpected'; readonly message: string; readonly cause?: unknown }

export type Failure = { readonly error: AppError }
export type Result<T> = { readonly ok: T } | Failure
export type Step<A, B> = (input: A) => Result<B> | Promise<Result<B>>

export const ok = <T>(value: T): Result<T> => ({ ok: value })
export const err = (error: AppError): Failure => ({ error })
export const isErr = <T>(result: Result<T>): result is Failure => 'error' in result

export const validation = (message: string): AppError => ({ kind: 'validation', message })
export const notFound = (message: string): AppError => ({ kind: 'not-found', message })
export const conflict = (message: string): AppError => ({ kind: 'conflict', message })
export const unexpected = (cause: unknown): AppError => ({
  kind: 'unexpected',
  message: cause instanceof Error ? cause.message : String(cause),
  cause,
})

// null / undefined -> not-found
export const found =
  <T>(message: string) =>
  (value: T | null | undefined): Result<T> =>
    value == null ? err(notFound(message)) : ok(value)

// Run a side effect (metrics, logging) and pass the value through untouched
export const tap =
  <T>(effect: (value: T) => void): Step<T, T> =>
  (value) => {
    effect(value)
    return ok(value)
  }

// Exceptions from the outside world (DB, Redis, HTTP) become Results here - and only here
export const safely = async <T>(thunk: () => Promise<T>): Promise<Result<T>> => {
  try {
    return ok(await thunk())
  } catch (cause) {
    return err(unexpected(cause))
  }
}

export const andThen = async <A, B>(result: Result<A>, step: Step<A, B>): Promise<Result<B>> =>
  isErr(result) ? result : step(result.ok)

// Short-circuits on the first error
export function pipeAsync<A, B>(input: A, s1: Step<A, B>): Promise<Result<B>>
export function pipeAsync<A, B, C>(input: A, s1: Step<A, B>, s2: Step<B, C>): Promise<Result<C>>
export function pipeAsync<A, B, C, D>(input: A, s1: Step<A, B>, s2: Step<B, C>, s3: Step<C, D>): Promise<Result<D>>
export function pipeAsync<A, B, C, D, E>(
  input: A,
  s1: Step<A, B>,
  s2: Step<B, C>,
  s3: Step<C, D>,
  s4: Step<D, E>,
): Promise<Result<E>>
export function pipeAsync<A, B, C, D, E, F>(
  input: A,
  s1: Step<A, B>,
  s2: Step<B, C>,
  s3: Step<C, D>,
  s4: Step<D, E>,
  s5: Step<E, F>,
): Promise<Result<F>>
export function pipeAsync<A, B, C, D, E, F, G>(
  input: A,
  s1: Step<A, B>,
  s2: Step<B, C>,
  s3: Step<C, D>,
  s4: Step<D, E>,
  s5: Step<E, F>,
  s6: Step<F, G>,
): Promise<Result<G>>
export function pipeAsync<A, B, C, D, E, F, G, H>(
  input: A,
  s1: Step<A, B>,
  s2: Step<B, C>,
  s3: Step<C, D>,
  s4: Step<D, E>,
  s5: Step<E, F>,
  s6: Step<F, G>,
  s7: Step<G, H>,
): Promise<Result<H>>
// oxlint-disable-next-line typescript/no-explicit-any -- implementation signature; the overloads above carry the types
export function pipeAsync(input: unknown, ...steps: Step<any, any>[]): Promise<Result<unknown>> {
  return steps.reduce<Promise<Result<unknown>>>(
    async (previous, step) => andThen(await previous, step),
    Promise.resolve(ok(input)),
  )
}
