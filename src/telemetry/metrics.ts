import { metrics } from '@opentelemetry/api'

const meter = metrics.getMeter('agent-demo')

// ---- workflow ----

// workflow_transitions_total{transition, from, to, outcome}
export const workflowTransitions = meter.createCounter('workflow.transitions', {
  description: 'State machine transitions that ran',
})

// tickets_by_state{state}
export const ticketsByState = meter.createObservableGauge('tickets.by_state', {
  description: 'Tickets currently in each state',
})

// ---- humans in the loop ----

// ticket_reviews_total{decision="approved|rejected"} - the approval rate is the agent's quality metric
export const ticketReviews = meter.createCounter('ticket.reviews', {
  description: 'Human reviews of drafted replies',
})

// ticket_review_wait_seconds_bucket - how long drafts wait for a human
export const reviewWait = meter.createHistogram('ticket.review.wait', {
  unit: 's',
  description: 'Time from AWAITING_APPROVAL to the human decision',
  advice: { explicitBucketBoundaries: [1, 5, 15, 30, 60, 300, 900, 3600, 14400, 86400] },
})

// ---- LLM (GenAI semantic convention metric names) ----

// gen_ai_client_token_usage_bucket{gen_ai_token_type="input|output", ...}
export const tokenUsage = meter.createHistogram('gen_ai.client.token.usage', {
  unit: '{token}',
  description: 'Tokens used per LLM call',
  advice: { explicitBucketBoundaries: [64, 256, 1024, 4096, 16384, 65536, 262144] },
})

// gen_ai_client_operation_duration_seconds_bucket
export const operationDuration = meter.createHistogram('gen_ai.client.operation.duration', {
  unit: 's',
  description: 'Duration of LLM calls',
  advice: { explicitBucketBoundaries: [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60] },
})

// llm_estimated_cost_usd_total{gen_ai_request_model, operation}
export const estimatedCost = meter.createCounter('llm.estimated_cost', {
  unit: 'usd',
  description: 'Estimated LLM spend, from token usage and list prices',
})
