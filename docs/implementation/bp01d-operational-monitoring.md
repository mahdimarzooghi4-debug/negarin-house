# BP-01D — service-event monitoring signals

Status: implementation for review. Base: PR #119, 67e182aa7ebd6c363207f24c771abd516fafffd3; CI 48781695875 SUCCESS.

## Operational monitoring

Adds `GET /api/v1/admin/service-event-outbox/monitoring`, guarded by the same authenticated staff services permission as the existing operational reads and returned with `Cache-Control: no-store`. The endpoint combines PostgreSQL outbox counts with a bounded BullMQ/Redis availability and queue-count inspection. Queue payloads and connection errors are never returned.

Alert signals are stable and suitable for an external poller:
- `service_event_dead_letters`: critical when any PostgreSQL outbox row is terminal.
- `redis_unavailable`: critical when the bounded queue inspection cannot connect.
- `service_event_worker_missing`: critical when Redis is reachable but no connected Worker is registered for the service-event queue.
- `queue_failed_jobs`: warning when BullMQ reports failed queue jobs.
- `service_event_backlog_overdue`: critical when the oldest due PostgreSQL event is at least 120 seconds overdue.

The two-minute due-event threshold is a technical default; it should be confirmed against Stage processing latency before production alert routing. Any active alert makes the endpoint status `degraded`; no alert signal means the measured dependencies and backlog are within these checks.

## Scope and remaining operations

The endpoint reports database and Redis reachability, connected Worker clients, and outbox/queue pressure. Worker presence is based on Redis client registration and is not proof of successful event processing. It does not claim that events reached an external recipient, or that Stage/Production infrastructure has passed an outage drill. The response is a read-only signal source; no alert destination, secret, notification provider, or automated remediation is configured. External alert delivery, destination ownership and Stage outage/recovery verification remain the next operational gates. No migration, UI change, automatic replay, merge or deployment.
