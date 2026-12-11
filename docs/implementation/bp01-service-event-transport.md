# BP-01B — durable service-event transport

Status: implementation for review. Baseline: PR #117, 811c0da2563700205de9e2da78efb49af9db0e5e; CI 48777456975, Artist APK 48777456969 and Customer APK 48777456962 SUCCESS.

## Delivery authority and transport

The existing immutable ServiceRequestEvent, PostgreSQL outbox and internal service_event_v1 receipt remain authoritative. No new business state, migration, external recipient or notification is introduced. The dedicated BullMQ service-events-v1 queue accepts only a source-event UUID pointer, with exact name and deterministic job ID service-event-<UUID>. The worker checks the pointer before any database operation. It does not trust a Redis payload for source fields or interpret a Redis completed job as delivery evidence.

The producer scans due pending rows, up to 50 per sweep, with a rotating UUID cursor; it resets after the end. No global or aggregate ordering guarantee. It holds no database row locks during Redis I/O and records no dispatched flag that could strand a row when Redis loses a job. Concurrent producers may offer the same deterministic ID; queued/active duplicates are deduplicated by BullMQ. Jobs removed after completion/failure can be offered again while the database remains pending. The database row lock and atomic receipt make duplicates harmless even after Redis deduplication has ended. A pending row remains discoverable after a lost job or an ambiguous enqueue response. The scan does not advance on offer failure. Redis producer reconnect attempts are bounded; the next sweep recreates a failed producer. Worker connections reconnect using BullMQ conventions.

A queue attempt is not a consumer failure. Database retry availability and five-attempt dead state from BP-01A remain authoritative. Missing, terminal, locked or not-yet-due source pointers return idle without mutation. The queue is a wakeup transport, not a second retry ledger. The service worker has concurrency two and the database pool has four connections. Polling interval and bounds are technical defaults, subject to operational load tests. The previous direct database drain is replaced by enqueue plus worker processing; the existing foundation queue remains unchanged. Logs report safe aggregate counts and coded errors only. No raw payload or exception text is logged by the new transport.

## Tests

Five worker integration cases include a real isolated BullMQ/Redis queue with repeated duplicate offers and intentional loss of a waiting job, simulated enqueue rejection followed by reconciliation, malformed/mismatched pointer rejection, duplicate database consumer claims, and invalid scan limits. Existing BP-01A database and HTTP tests remain in the full CI. The simulated rejection and waiting-job deletion are not evidence of a complete infrastructure outage/restart drill. Real multi-replica deployment, latency/throughput and Redis persistence/reconnect/rolling shutdown behavior still require Stage verification.

## Remaining BP-01

Protected operational read model and metrics/alerts; authorized, reason-bound, audited dead-letter redrive preserving prior failure and receipt history; additional consumers and sources only with approved contracts; actual external delivery semantics, recipient authorization and providers. No automatic dead-event replay and no external notification are enabled. No merge, Stage or Production deployment; no visual changes.
