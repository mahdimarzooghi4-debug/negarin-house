# BP-01C — service event operations and governed redrive

Status: implementation for review. Baseline PR #118 d3fe9d338494b792e52427441e23a69bb2bf21fd, CI 48779612843 SUCCESS.

## Operational API

All endpoints are guarded by existing authenticated active-role authorization and Cache-Control: no-store. Staff services permission is required for reads. Redrive requires both services and settings permissions: a conservative technical access decision, not a new business approval policy. No other role has access.

- GET /api/v1/admin/service-event-outbox/summary: exact decimal string counts of pending, due, processed and dead rows, oldest due timestamp and snapshot time. Scope is internal processing only; this does not assert Redis connectivity, external delivery or worker liveness.
- GET /api/v1/admin/service-event-outbox?state=&page=&pageSize=: bounded list, state optional; no raw source command, service content or secrets.
- GET /api/v1/admin/service-event-outbox/:id/history?page=&pageSize=: consistent current state and paginated immutable redrive history.
- POST /api/v1/admin/service-event-outbox/:id/redrive: exact current terminal generation, canonical failedAt timestamp, UUID idempotencyKey and reason (trimmed 1–1000, no control/bidi characters).

An explicit redrive locks the outbox row, checks the exact dead state and prior failure, checks absence of a receipt, and inserts an append-only audit row. The DB trigger atomically starts the next generation with zero failed attempts. Original terminal evidence (generation inferred as redrive generation minus one, time, five failures, code) stays in immutable history. The guard forbids a direct unaudited reset. Unique source+generation and source+key constraints protect concurrency. Identical replay by the same actor returns the original audit with current state; changed actor, reason or expected failure conflicts. A stale key cannot reopen a later generation. No auto redrive, bulk reset, arbitrary payload injection or deletion. Processed receipts remain immutable and cannot be reopened. Queue pointers remain wakeups only: the worker reads the current DB state; an old pointer cannot override an authorized generation or create a second receipt.

## Verification and limitations

Additive migration; existing rows start generation zero without changing state. HTTP/PG test covers role denial, privacy, exact-state requirement, direct reset rejection, concurrent identical retry, actor/payload mismatch and audit immutability. Worker PG test exercises a test-prepared terminal failure, audited reopening, concurrent receipt creation and preserved failure history. Full CI required. Stage load and outage rehearsal remain pending. No new external consumer, real notification, financial or service state mutation. External telemetry/alert delivery and real infrastructure health verification remain follow-up. No new UI or visual work. No merge or deployment.
