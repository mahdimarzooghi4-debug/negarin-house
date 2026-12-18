# Stage Deployment Contract

Status: **Sprint 0 baseline**

Stage is the first production-like environment. It is not Production and it does not imply Release Approval.

## Artifact contract

Deploy immutable artifacts produced from one Git commit:

- `negarin-web:<git-sha>`
- `negarin-api:<git-sha>`
- `negarin-worker:<git-sha>`

All three artifacts for a release candidate use the same Git SHA.

## Required Stage dependencies

- PostgreSQL
- Redis
- S3-compatible private object storage
- application secret/config store
- HTTPS ingress for web/API

Provider choice is intentionally not hardcoded in Sprint 0.

## Deployment order

1. select an artifact SHA that passed CI
2. validate Stage configuration
3. run `prisma migrate deploy` as a controlled migration step
4. deploy API/worker/web artifacts
5. verify API health/readiness
6. run smoke/E2E checks
7. record QA evidence

## Rollback

Application rollback uses the previous immutable artifact SHA.

Database migrations must be forward-safe. Destructive migrations require an explicit migration/rollback plan before merge.

## Production boundary

Merging to `main` may deploy to Stage later, but must never automatically promote to Production.

Production requires:

Stage → QA/Testing → Release Approval → Production.

## Built-runtime domestic rehearsal

CI runs a separate Chromium smoke against built Next and Nest processes and the
disposable migrated PostgreSQL/Redis services. Preview and web dev-session
attachment are disabled. The fixture injects sessions issued by the real
identity core with an in-process fake OTP transport, never via production
provisioning. Browser reads/actions go through the real BFF and API; no browser
route mocks. The smoke checks owner cart read/confirmed clear/reload, another
customer's empty cart and anonymous/wrong-role denials. It creates no real
orders, payments, shipments or external messages.

This is not the immutable image/HTTPS/worker deployment rehearsal. The
root Compose file provisions dependencies only; provider/image packaging and
real public login remain separate acceptance gates. Do not copy fixture
credentials or the fixture script into a deployable artifact.

## Bounded domestic container candidate

The `Dockerfile` provides web and API targets for one exact checked-out
source revision. CI builds these with clean repository contents and inspects
their image revision and non-root user. The targets are not pushed anywhere.
Use a clean checkout, then build:

```sh
sha="$(git rev-parse HEAD)"
docker build --target api --build-arg NEGARIN_SOURCE_SHA="$sha" -t "negarin-api:$sha" .
docker build --target web --build-arg NEGARIN_SOURCE_SHA="$sha" -t "negarin-web:$sha" .
```

Record image IDs as well as the Git revision. Configure a private network,
PostgreSQL and Redis and inject real settings at runtime through an operator
secret mechanism. Do not copy fixture credentials or scripts. In an
independently approved environment run the migration explicitly as a one-shot
API container, with the same private DB settings:
`node node_modules/prisma/build/index.js migrate deploy`. Neither application automatically migrates.
Set the web `NEGARIN_API_URL` to the private API origin and
`NEGARIN_WEB_ORIGIN` to the exact public HTTPS web origin (no path or credentials).
This explicit value keeps same-origin commands working behind ingress without
trusting a forwarded host to grant authority. The web target
defaults to preview and dev-session attachment off. Place HTTPS ingress in
front of the web; do not expose the database, Redis or private API.

The CI rehearsal uses only an internal Docker network, a disposable DB and
Redis, a nonpersistent synthetic identity fixture streamed from the CI checkout,
and actual Next BFF + Nest + PostgreSQL user-scoped cart and internal product-review requests. It does not
assert real public sign-in/SMS, HTTPS, storage/media, background worker, live
commerce/shipping, export, backup/restore or operational readiness. The complete
three-artifact Stage contract above remains the separate acceptance target.

### Additional isolated worker and private image checks

The same Dockerfile also builds a non-root `worker` target tagged to the same
source revision. CI proves the existing domestic service-request command
creates a single immutable event across an identical replay, that a worker is
registered on the real Redis queue, and that the exact event gets its single
internal PostgreSQL receipt. This is not external notification or business
delivery, and it does not exercise failover or scaling.

Separately, CI provisions a disposable private MinIO bucket (CI-only fixed upstream source commit,
not the removed Docker Hub tag) on the internal
network, then uploads a generated 12×9 PNG through the existing artist form
API boundary. It reads the resulting authorized signed WebP and checks actual
decoded dimensions and red pixels; another artist, an anonymous request and
the unsigned object URL are denied. No real files or storage hosts are used.
Do not use the test MinIO service name or credentials in deployment. A
browser-reachable private S3 endpoint with the correct signing host, actual
TLS and bucket policy must be validated on the destination. Story video uses
a separate synchronous FFmpeg path. The API image includes Debian's
FFmpeg/FFprobe package pinned to the tested Debian `7:5.1.9-0+deb12u1`;
CI records its exact version and must be rerun when updating this pin. The isolated fixture generates
1 second of blue 32×32 MPEG-4, submits as the owner, verifies the signed
MinIO result is H.264/yuv420p and decodes to the expected blue pixels. Anonymous,
other-artist, draft-public, unsigned and stale-version accesses are denied.
No external media source, video workload/scale, physical client playback or
production ingress is verified.

### Source-off synthetic recovery rehearsal

CI captures a native custom-format PostgreSQL dump and a manifest of exactly
one generated private image (object key, bytes and SHA-256). Source app,
database, Redis and MinIO then remain stopped. A new private network, fresh
PostgreSQL and independent private bucket, web and API are started.
`pg_restore --exit-on-error` recovers the database; an immutable write
recovers the one object. The owner sees the same product/image IDs and
identical signed bytes; another artist, anonymous and unsigned access are
denied. Synthetic credentials and backups stay in a private host temporary
directory, cleaned on exit, never uploaded.

This is not evidence of bulk historical object or queue recovery, live
snapshot consistency, backup retention/encryption policy, RPO/RTO, a session
invalidation plan, or operational production disaster recovery.
