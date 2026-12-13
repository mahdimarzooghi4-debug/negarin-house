# Phase 1 — backend-first completion packages

Status: proposed engineering execution plan; owner-confirmed visual acceptance, not release approval.
Date: 2026-12-11.
Baseline: stacked Draft PR #115, `c582eede8d987b4fba762a8c4d9bd2f2f9971165`; main `fc753d0c015c0f9cfa75bf25629a9f74e3be2253`.
Exact-baseline checks: CI 48772116798, Customer Android APK 48772116759, Artist Android APK 48772116790 — SUCCESS.

## Direction

The product owner confirmed that the product has already been visually checked and is acceptable, and requested larger packages for remaining backend development. Preserve the accepted Figma visual reference; do not reopen general redesign or perform a new exhaustive visual review by default. Functional wiring and technical accessibility, RTL, device behavior, error states, security and end-to-end testing still matter. Visual acceptance is not Stage QA, functional completion or authorization to release.

Move from isolated screen slices to coherent backend capabilities, with existing approved UI wired to them. Each package includes accepted contract → technical design → schema/service/API as needed → authorized consumers → migration and integration tests → fixes → exact-head CI → technical review. A package can contain several substantial coherent commits or sub-PRs, but no unrelated changes and no unapproved business rules. Keep Draft/Open; no merge, Ready for Review, Stage or Production without explicit instruction.

Sources: [product handoff](../product/phase-1-handoff.md), [engineering backlog](./phase-1-engineering-backlog.md), [domain model](../architecture/domain-model.md), [integration architecture](../architecture/api-and-integration.md), [operations baseline](../architecture/operations-security-and-quality.md). Current Prisma schema, controller inventory, worker entrypoint and implementation documents were inspected at the baseline. This is a package-level inventory, not a complete line-by-line audit or a progress percentage.

## Existing foundations — reuse, do not rebuild

- Identity, active role and staff domains; secure web sessions, native session storage; real SMS not configured.
- Product lifecycle, ownership, price, inventory, publication and media; public catalog, stories and storefront.
- Customer address/cart/favorites, reservation/expiry/cancellation, payment core, independent preparation/shipment/receipt/issues/refund review.
- Domestic finance positions and append-only sourced financial events. Settlement/refund execution and real provider integration are absent.
- Service catalog, Artist request intake/recovery, assignment, schedule/execution/review and private deliverables.
- Support program/relationship/allocation lifecycle and scoped reports. ArtistReferral state machine is absent.
- Corporate PurchaseRequest draft/submission, organization-scoped catalog and live initial UI. No CorporateProposal/CorporateOrder aggregate.
- Growth registry only; no personal GrowthRecord/history or approved transition rules.
- Foundation queue/worker and telemetry; no general durable domain outbox in inspected schema.
- Export preview and accepted high-level domain vocabulary; no operational export aggregates or controller in inspected inventory.

A separate **existing-contract integration lane** may connect Artist support relationships/allocations/report/activity and financial event history, Service Partner execution, Supporting Organization program/credit/reporting and Admin trace/review workflows. Existing API contracts are authoritative: map actual routes and controls, implement only missing binding or necessary contract-safe fixes. Do not count these as new backend engines. Customer home/discovery and remaining web parity are functional wiring, not a reason to redesign. Following is not yet a backend contract.

## BP-01 — Shared backend reliability and operational event delivery (first)

Epics E0/E11; applies across later domains.
**Code-ready technical subset:** build on the accepted outbox/idempotent consumer and worker architecture. Design a durable transactional domain-event outbox with exact source identity, atomic persistence with selected existing authoritative transitions, bounded worker claims/retries, duplicate-safe delivery/consumer receipt, failure visibility and safe redrive. Start with a clearly selected existing service/support or verified payment source; preserve current authoritative states. Define the technical event schema and retry/failure handling as engineering decisions, with tests; do not imply an external notification was sent. Integrate with existing Redis/BullMQ and PostgreSQL without replacing the existing financial journal or fabricating a second balance. Add operational health/metrics for the actual pipeline, redacted logs and integration traces.

**Acceptance:** transaction rollback and replay cannot produce duplicate or orphan events; multiple workers safe; crash/restart and failure recovery tested; tenant and recipient scope; no raw sensitive payloads in logs; no state change caused solely by notification delivery. Explicitly disabled external transport until configured. No arbitrary event injection/administrative replay bypass. Migrations additive and verified in CI. Scope source transitions and consumer authority before implementation.

## BP-02 — Domestic commerce: shipping quote, real payment, refunds and settlement

Epics E4/E5/E10. Reuse payment core, immutable quote, source journal and finance projection.
**Code-ready/technical:** audit the real provider-neutral adapters, evidence checks, reconciliation read models and webhook ingress/idempotency boundaries; extend only where missing and contract-compatible. Keep payment/receipt/order/refund/settlement independent. Design disabled-by-default integration contracts; existing verified sale and refund decisions remain separate.
**Product/external dependencies:** approved shipping quote source and authority, gateway selection/protocol/credentials and callback rules, real SMS adapter/provider, refund execution authorization/evidence, settlement eligibility/release policy, banking rail, accounting ownership/reconciliation decisions. Do not expose arbitrary fee-setting or payout endpoint or assume unknown shipping cost zero.
**Acceptance:** exact amounts in Toman, real verified provider evidence, no client-declared payment success, replay/race/late receipt tests, audited execution linked to original records, no duplicate payout/refund, external failure fail-closed. No live execution until configuration and authorization are real. No commission on Artist sales.

## BP-03 — Artist commercial services, membership, education and support

Epics E3/E6/E7/E10. Reuse catalog/assignment/execution and support ledger, not duplicate it.
**Code-ready/technical:** complete read/operational contracts where already accepted, investigate gaps in service and support integrity. Independent byte digest verification for deliverables is implemented in Draft PR #123. Next technical slice: durable command recovery and explicit terminal abandonment of unresolved intake after service deactivation, with a lock and immutable marker that prevent a late create. Expose existing support and activity facts to authorized consumers. 
**Product decisions required before new aggregates:** Membership plans/terms, renewal/upgrade/proration/payment/refund entitlements; education/content product and completion/access rights; commercial service/packaging scope and charges; referral states, transition authority, review/evidence and relationship boundary; any machine-readable support-program rules. Design separately and deliver in substantial coherent subsets after acceptance.
**Acceptance:** preserve sponsor plus Negarin approval, referral not automatically approval or relationship, full-allocation reserve-before-consume, append-only allocated/reserved/consumed/released/reversed, no expiry/transfer/cash withdrawal, Negarin-only reversal, no Service Partner credit access, no coupling service/training purchase to Growth. Never derive paid membership or education completion from preview data.

## BP-04 — Personal Growth and trusted Artist discovery

Epics E3/E5/E11. Registry remains exact and non-purchasable.
**Contract-first:** GrowthRecord, historical evidence and actor ownership, promotion/demotion workflow, eligible verified sales facts, accepted criteria, effective versions and review/audit. Real verified sales are a primary criterion; no formula, initial level, threshold or automatic promotion is specified. Code-ready inputs may use existing authoritative verified-sale journal only after explicit data-use contract; no fabricated score. Customer following requires accepted follow/unfollow identity, visibility, notification and privacy contract; distinguish following from favorites.
**Acceptance:** four levels only (جوانه، شکوفه، سرو زرین، سفیر جهانی); no level purchase or direct training/service effect; no personal state without evidence; explicit transition authority and history; scope/privacy and negative tests. Following must not expose private Artist records.

## BP-05 — Corporate procurement engine

Epic E8/E10. PurchaseRequest is already operational; keep demand intent separate.
**Contract-first:** define exact Negarin review ownership, versioned CorporateProposal and line snapshot, validity/revision/Buyer confirmation semantics, CorporateOrder creation/idempotency, multi-Artist allocation/reservation/release, delivery, issue and cancellation states. Confirm commercial terms, payment obligations and inventory authority before executable behavior. High-level object names and order flow are approved; they are not a complete executable contract.
**After acceptance:** implement aggregate persistence, commands, audit, organization and per-Artist projections, allocation/fulfillment integration, Admin/Buyer/Artist contracts. Reuse current fulfillment primitives only when their semantics fit; no generic status coupling or retail-stock bypass.
**Acceptance:** no Buyer price mutation, no direct Artist payment, request contains no commercial price, proposal confirmation binds exact version/terms, cross-tenant access denied, stable order ID across portals, no other Artist allocation data, delivery and payment/settlement independent. Cover concurrency and ambiguous command recovery.

## BP-06 — Export and protected international transaction engine

Epic E9/E10. Largest new domain; deliver as three coherent milestones rather than one unsafe giant migration.
- A: ExportEligibility, ExportPublicationApproval, MarketAvailability, localized content, market-scoped product projection. Agree actors/criteria/visibility first.
- B: PartnerOrder, commercial terms snapshots, foreign payment evidence, protected-funds state, per-Artist allocation and fulfillment. Agree order/reservation/financial contracts before writes.
- C: delivery/quality confirmation, dispute/claim resolution, settlement eligibility and Artist domestic settlement integration. Requires accepted final quality actor, dispute authority, protected-funds/legal terms, FX policy, fee rules/visibility and banking execution.
**Acceptance:** consistent XORD across Partner/Admin/Artist/finance; seven locales exactly tr-TR/ar/ru/en/zh-CN/fr/es, Arabic RTL; currency market/transaction-derived, never language-derived. No legal escrow claim, no direct Partner-to-Artist payment, no invented FX or fee values, no release of protected funds solely because delivery happened, no leakage of domestic/foreign financial internals. Negative multi-tenant and version/idempotency tests at every milestone. External payment/banking integration conditional on BP-02 and explicit accepted international policy.

## BP-07 — Admin operations, reporting, notifications and functional readiness

Epics E10/E11/E12. Admin work is incremental inside BP-01–06; this package closes cross-domain gaps, not a separate monolithic Admin engine.
**Code-ready/technical:** existing scoped reads, unified trace by canonical object ID, authorized operational reporting and notification delivery records atop BP-01, redacted observability, retry/failure views and export scope checks. No generic arbitrary finance/credit mutations. Notification preference/delivery semantics and any recipient rules must be accepted before send. Complete integration checks, migration compatibility and security/role matrix. External SMS/notification, storage, payment and telemetry services are configured and verified only against real approved targets.
**Acceptance:** no report bypass, audit and role restrictions, no notification treated as business truth, regression and E2E cases for all implemented roles, accessibility/RTL/real device and recovery tests. 
**Release remains separate:** explicit approved merge order, Stage with PostgreSQL/Redis/private S3/HTTPS/secrets, full functional QA, defect repair, actual integration/backup-restore evidence, release approval, Production, monitoring. No visual redesign requested; test functional rendering against the accepted baseline, and only fix actual defects.

## Execution priorities and gate discipline

1. BP-01 technical foundation first, no wait for undecided commercial rules. In parallel where useful within the current turn, use accepted existing-contract wiring and technical work on BP-02/BP-03.
2. Collect specific unresolved decisions at the first dependency, not broad speculative product rules. Continue independent ready work if a policy/credential blocks a different package.
3. BP-03/BP-04 personal/commercial capabilities after acceptance; BP-05 and BP-06 contracts can be prepared while earlier work is underway. No implementing a guessed state machine.
4. BP-07 incrementally and final cross-domain functional hardening; then Stage/QA, defect repair and explicit release.

Every package records source contract, in/out-of-scope, readiness by sub-slice, exact baseline and CI, tests, migration impact, authorization, risks, review and next ready step. Refresh exact HEAD and CI before writes; red CI fixes only. PRs #97–115 remain stacked Draft/Open; do not merge. No AI in Negarin. No time/percentage promise. This plan records engineering priorities, not new business policy approvals or a claim that the packages have been implemented.
