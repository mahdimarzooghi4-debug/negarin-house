# BP-02A — domestic payment reconciliation read model

Status: implementation for review. Base: BP-01D PR #120, 8d09d65e2b8e03f5d53b60880a4057ddb9a6cb87; CI 48792397035 SUCCESS.

## Contract

Adds `GET /api/v1/admin/payment-reconciliation?page=&pageSize=`. It requires the existing authenticated Staff `finance` domain and returns `Cache-Control: no-store`. Results are bounded to 50 rows and stable by oldest update time, then attempt ID.

The bounded list includes only attempts already in `reconciliation_required`, with payment/order states, exact Toman text amounts, quote expiry and the last five coded attempt events. `GET /api/v1/admin/payment-reconciliation/:attemptId/events?page=&pageSize=` returns the complete chronological coded event history for a flagged attempt, also bounded to 50 rows per page. If a provider receipt exists, it shows amount, unit and receipt time. It omits customer identity, provider session/transaction references, redirect URLs, request hashes and private actor/request metadata.

This is a read-only projection of the existing payment attempt, order quote, receipt and audit records. It introduces no status transition, manual decision, refund, retry, provider call or settlement. An empty list means no currently flagged payment attempts; it does not assert that external provider reconciliation has run.

## Boundaries

Gateway remains disabled by default. Webhook authentication/idempotency, scheduled provider reconciliation, verified execution outcomes, refund transfer authority and settlement release policy remain separate BP-02 gates requiring their accepted provider, credential and operational contracts. No schema migration, UI redesign, new financial rule, merge or deployment.
