# BP-01A — durable service-request event outbox and internal processing

Status: implementation for review; no release approval. Baseline: PR #116, f10262d9f4f2cb0ca49f5da94cc94cea482fedb4, CI 48774778157 SUCCESS.

## Technical contract

The first producer is the immutable ServiceRequestEvent stream (created, assigned, accepted, declined), for Artist and Staff creation and authorized assignment/partner responses. An AFTER INSERT trigger creates one outbox row with the exact source-event UUID in the same PostgreSQL transaction. Source identity is a primary key and foreign key to the existing append-only event; no source payload, description, actor name, token, phone or command JSON is copied. A rolled-back business transaction has no outbox row. A replay returning an existing source creates no new row. Existing pre-migration historical events are not backfilled or treated as new delivery instructions. No new public command or permission.

The first consumer, service_event_v1, checks the immutable action/version/assignment shape, persists an internal append-only receipt, and updates the outbox to processed in the same transaction. Both a before-update guard and a deferred receipt constraint enforce matching state and timestamp. This receipt attests **internal processing only**, not notification delivery, service execution, payment, or any business action.

A worker claims due rows using FOR UPDATE SKIP LOCKED, with one short transaction per row. No external I/O inside the lock. Savepoint rollback removes partial consumer effects. Five failed consumer attempts lead to terminal dead; retry delay is 5, 10, 20, 40 seconds before the fifth attempt (technical defaults, no business policy). An uncommitted attempt is rolled back on process/database failure and remains claimable. Connection/transaction errors do not claim delivery success. Terminal rows and receipts are immutable. There is intentionally no automatic replay of dead rows or arbitrary redrive endpoint. Redrive must be a separately authorized and audited contract. No per-aggregate delivery ordering is promised; the first consumer does not depend on order.

## Runtime integration

Existing Redis/BullMQ foundation worker is unchanged in its job semantics. For this first durable database-only consumer, use PostgreSQL polling directly rather than adding a second transport truth: poll every two seconds, up to 50 claims per drain; process at most one drain per instance, permit multiple replicas. Dedicated pg pool uses the existing locked client dependency versions. Shutdown stops the timer and awaits the in-flight drain before closing connections. Transaction statement and lock deadlines are bounded. Worker emits redacted aggregate counts and retry/dead/error codes, no resource identifiers or raw error text. Redis transport for external consumers, delivery acknowledgements, audited redrive, per-consumer routing, ordering policy, protected metrics/alerts and role-scoped operational views are follow-up BP-01 work; this slice does not claim them complete.

## Validation

- New additive migration and matching Prisma models; verify reset/deploy/validate in CI.
- HTTP test exercises real service creation/assignment and exact idempotent replay.
- Five PostgreSQL worker tests: source rollback/visibility, concurrent claims and duplicate prevention, orphan receipt rejection, claim rollback recovery, bounded retry/dead state. Test fixtures use real tables and no external action.
- Full exact-head CI and technical review required. No Stage migration or actual operational worker deployment validated. No real notifications or money movement. No visual changes. No merge/deployment.

Next: validate exact-head CI, review migration, worker lifecycle and failure evidence; then add the real transport/consumer contract and governed dead-letter recovery as a coherent technical package.
