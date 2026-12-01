# agent-demo

A support-inbox agent, built as a **persisted state machine** and fully observable with **OpenTelemetry**.

An email comes in. Claude classifies it, drafts a reply (looking up the order with a tool), and the draft **waits for a human** to approve or reject it. That wait can take minutes or days. After approval the reply is sent and refunds are issued.

```
RECEIVED ─classify─┬─► NEEDS_REPLY ─draft_reply─► AWAITING_APPROVAL ─review─┬─► APPROVED ─send_reply─► REPLY_SENT ─resolve─┬─► RESOLVED
                   ├─► CLOSED_SPAM                     ▲                     │                                               └─► REFUND_FAILED
                   ├─► ESCALATED                       └──── draft_reply ────┼─◄ REVISION_REQUESTED  (redraft with feedback)
                   └─► CLASSIFY_FAILED                                       └─► ESCALATED  (after 2 rejected drafts)
```

## Run it

```bash
npm install
npm run infra     # lgtm + postgres + redis
npm start         # fake Claude (:4010), support-api (:3001), support-agent worker
npm run load      # second terminal: sends ~20 support emails
npm run review    # play the human: approve ~75% of waiting drafts, reject the rest
```

**Fake vs. real Claude.** By default the app talks to `src/fake-claude`, a tiny local stand-in for the Messages API. It's free and needs no API key. The app still uses the **real Anthropic SDK**, with only the base URL changed, so structured output parsing, the tool runner and the SDK's own OpenTelemetry spans all run for real. To use Claude itself, run `npm run start:real` with `ANTHROPIC_API_KEY` set, or after `ant auth login`. The model defaults to `claude-opus-5-5`; override it with `CLAUDE_MODEL`.

## Look at it

- **Grafana → Dashboards → agent-demo → Support Agent**: tickets by state, transitions, approval rate, time to human decision, tokens, cost per resolved ticket, failed transitions.
- **Tempo**: `{ span.ticket.id = "<ticket id>" }` finds every episode of a ticket. Each episode is its own trace, linked to the one before.
- **API**: `GET /tickets/:id` returns the state, the full transition history, the data (classification, draft, review) and `traceIds`, one per episode.

## Code layout

| Layer        | Folder                        | Rule                                                            |
| ------------ | ----------------------------- | --------------------------------------------------------------- |
| Foundational | `repository/`, `infra/`       | Raw SQL / Redis / LLM calls, no business logic                  |
| Service      | `services/`                   | One thing per function, returns a `Result`; prompts and routing |
| Command      | `commands/`                   | The workflow as a list of `transitionState(...)`, or `pipeAsync` |
| Controller   | `api/controllers/`            | Maps `AppError.kind` to an HTTP status                          |
| State machine| `lib/state-machine.ts`        | `transitionState`, `match`, `runWorkflow` - tracing built in    |

## Known simplifications

- **The queue is a plain Redis list.** `BRPOP` removes a message before it's processed, so a crash at the wrong moment leaves the ticket parked in its current state. Use a Redis Stream with consumer groups, or a broker, for real use.
- **The API writes the ticket and then enqueues it, in two steps.** If the enqueue fails, the ticket waits until something re-queues it. Use an outbox, or a sweeper that re-queues tickets in actionable states.
- **There is one worker and no row locking.** For several workers, claim tickets with `SELECT … FOR UPDATE SKIP LOCKED`.
