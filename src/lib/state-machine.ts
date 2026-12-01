// The state machine from "Composition, currying & state machines" (2023), grown up a bit:
//  - immutable context instead of a mutable class
//  - core actions return a Result (the services stay exactly as in the Result style)
//  - every transition that runs is a span - the trace reads like the state diagram
//  - the context is persisted after every transition, so a workflow can stop (e.g. to wait
//    for a human) and be resumed later, simply by running the same pipeline again
import { SpanStatusCode } from '@opentelemetry/api'
import { isErr, unexpected, type AppError, type Result } from './result.js'
import { workflowTransitions } from '../telemetry/metrics.js'
import { markFailed, tracer } from '../telemetry/tracing.js'

export type HistoryEntry<S extends string> = {
  readonly transition: string
  readonly from: S
  readonly to: S
  readonly at: string
  readonly error?: string
}

export type Workflow<S extends string, D> = {
  readonly state: S
  readonly history: readonly HistoryEntry<S>[]
  readonly data: D
}

export type TransitionSpec<S extends string, D> = {
  readonly name: string
  readonly underCondition: S | readonly S[]
  readonly coreAction: (data: D) => Result<D> | Promise<Result<D>>
  readonly successTo: S | ((data: D) => S)
  readonly errorTo: S | ((error: AppError) => S)
}

export type Transition<S extends string, D> = (workflow: Workflow<S, D>) => Promise<Workflow<S, D>>

const applies = <S extends string>(underCondition: S | readonly S[], state: S): boolean =>
  (typeof underCondition === 'string' ? [underCondition] : underCondition).includes(state)

const resolveTarget = <S extends string, A>(target: S | ((arg: A) => S), arg: A): S =>
  typeof target === 'function' ? target(arg) : target

const runSafely = async <D>(action: (data: D) => Result<D> | Promise<Result<D>>, data: D): Promise<Result<D>> => {
  try {
    return await action(data)
  } catch (cause) {
    return { error: unexpected(cause) }
  }
}

const moveTo = <S extends string, D>(
  workflow: Workflow<S, D>,
  transition: string,
  to: S,
  data: D,
  error?: AppError,
): Workflow<S, D> => ({
  state: to,
  data,
  history: [
    ...workflow.history,
    { transition, from: workflow.state, to, at: new Date().toISOString(), ...(error ? { error: error.message } : {}) },
  ],
})

const next = <S extends string, D>(spec: TransitionSpec<S, D>, workflow: Workflow<S, D>, result: Result<D>) =>
  isErr(result)
    ? moveTo(workflow, spec.name, resolveTarget(spec.errorTo, result.error), workflow.data, result.error)
    : moveTo(workflow, spec.name, resolveTarget(spec.successTo, result.ok), result.ok)

// Runs `coreAction` only when the workflow is in one of the `underCondition` states.
// Otherwise the workflow passes through untouched - and no span is created.
export const transitionState =
  <S extends string, D>(spec: TransitionSpec<S, D>): Transition<S, D> =>
  async (workflow) =>
    !applies(spec.underCondition, workflow.state)
      ? workflow
      : tracer.startActiveSpan(
          spec.name,
          { attributes: { 'workflow.transition': spec.name, 'workflow.state.from': workflow.state } },
          async (span) => {
            const result = await runSafely(spec.coreAction, workflow.data)
            const moved = next(spec, workflow, result)
            span.setAttribute('workflow.state.to', moved.state)
            isErr(result) ? markFailed(span, spec.name, result.error) : span.setStatus({ code: SpanStatusCode.OK })
            workflowTransitions.add(1, {
              transition: spec.name,
              from: workflow.state,
              to: moved.state,
              outcome: isErr(result) ? result.error.kind : 'ok',
            })
            span.end()
            return moved
          },
        )

// Picks a core action based on the data - e.g. only refund requests issue a refund
export const match =
  <D, K extends string>(
    selector: (data: D) => K,
    cases: Partial<Record<K, (data: D) => Result<D> | Promise<Result<D>>>>,
    otherwise: (data: D) => Result<D> | Promise<Result<D>>,
  ) =>
  (data: D): Result<D> | Promise<Result<D>> =>
    (cases[selector(data)] ?? otherwise)(data)

// Runs all transitions in order and persists after every state change.
// Running it again on a persisted workflow resumes where it stopped: finished steps don't match anymore.
export const runWorkflow =
  <S extends string, D>(transitions: readonly Transition<S, D>[], persist: (workflow: Workflow<S, D>) => Promise<unknown>) =>
  (start: Workflow<S, D>): Promise<Workflow<S, D>> =>
    transitions.reduce(async (previous, transition) => {
      const before = await previous
      const after = await transition(before)
      if (after !== before) await persist(after)
      return after
    }, Promise.resolve(start))
