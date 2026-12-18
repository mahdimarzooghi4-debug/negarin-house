#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]]
sha="$(git rev-parse HEAD)"
name="negarin-smoke-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
net="${name}-internal"
recovery="${name}-recovery"
backup="$(mktemp -d)"
chmod 700 "$backup"
api="negarin-api:${sha}"
web="negarin-web:${sha}"
worker="negarin-worker:${sha}"
minio_fixture="negarin-minio-ci:9e49d5e7"
build_id=(--build-arg "NEGARIN_SOURCE_SHA=$sha")
db_url="postgresql://negarin_smoke:synthetic_only@database:5432/negarin_smoke?schema=public"
api_env=(-e "DATABASE_URL=$db_url" -e REDIS_URL=redis://redis:6379 -e WEB_URL=http://web:3000
   -e S3_ENDPOINT=http://minio:9000 -e S3_BUCKET=negarin-smoke
   -e S3_ACCESS_KEY_ID=negarin_smoke -e S3_SECRET_ACCESS_KEY=synthetic_storage_only -e OTEL_SDK_DISABLED=true)
cleanup() {
  docker rm -f "${name}-database" "${name}-redis" "${name}-api" "${name}-web" "${name}-worker" "${name}-minio" >/dev/null 2>&1 || true
  for service in db redis minio api web; do docker rm -f "$recovery-$service" >/dev/null 2>&1 || true; done
  docker network rm "$net" "$recovery" >/dev/null 2>&1 || true
  rm -rf "$backup"
}
trap cleanup EXIT

docker build "${build_id[@]}" --target api -t "$api" .
docker build "${build_id[@]}" --target web -t "$web" .
docker build "${build_id[@]}" --target worker -t "$worker" .
for image in "$api" "$web" "$worker"; do
  [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" == "$sha" ]]
  [[ "$(docker image inspect --format '{{.Config.User}}' "$image")" == node ]]
  docker run --rm --network none --entrypoint test "$image" ! -e /app/apps/api/scripts/domestic-smoke-seed.mjs
done

# The anonymous upstream image tag vanished. Build the fixture from a fixed upstream
# commit through the Go module checksum database instead of using an unverified mirror.
docker build -t "$minio_fixture" - <<'DOCKER'
FROM golang:1.24.8-bookworm AS build
RUN CGO_ENABLED=0 GOBIN=/out GOTOOLCHAIN=local go install -p 2 github.com/minio/minio@9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a
FROM debian:bookworm-slim
COPY --from=build /out/minio /usr/local/bin/minio
USER 65534:65534
ENV HOME=/tmp
ENTRYPOINT ["/usr/local/bin/minio"]
DOCKER

docker network create --internal "$net"
docker run -d --name "${name}-database" --network "$net" --network-alias database \
  -e POSTGRES_USER=negarin_smoke -e POSTGRES_PASSWORD=synthetic_only -e POSTGRES_DB=negarin_smoke postgres:17-alpine
docker run -d --name "${name}-redis" --network "$net" --network-alias redis redis:8-alpine
docker run -d --name "${name}-minio" --network "$net" --network-alias minio \
  -e MINIO_ROOT_USER=negarin_smoke -e MINIO_ROOT_PASSWORD=synthetic_storage_only \
  --tmpfs /data:rw,mode=1777 "$minio_fixture" server /data

ready=0
for _ in {1..30}; do
  if docker exec "${name}-database" pg_isready -h 127.0.0.1 -U negarin_smoke -d negarin_smoke >/dev/null 2>&1 &&
     [[ "$(docker exec "${name}-redis" redis-cli ping)" == PONG ]]; then ready=1; break; fi
  sleep 2
done
[[ "$ready" == 1 ]]

# Explicit one-shot migration, never run during application startup.
docker run --rm --network "$net" "${api_env[@]}" "$api" node node_modules/prisma/build/index.js migrate deploy
docker run -d --name "${name}-api" --network "$net" --network-alias api "${api_env[@]}" "$api"
docker run -d --name "${name}-web" --network "$net" --network-alias web \
  -e NEGARIN_API_URL=http://api:4000 -e NEGARIN_WEB_ORIGIN=http://web:3000 "$web"

# Fixture stays in the CI checkout; execution is piped over stdin and nothing is embedded in an image.
docker run --rm -i --network "$net" -e NEGARIN_DISPOSABLE_CONTAINER_SMOKE=1 "${api_env[@]}" \
  "$api" node --input-type=module < infra/stage/domestic-container-fixture.mjs

docker run -d --name "${name}-worker" --network "$net" "${api_env[@]}" "$worker"
docker run --rm -i --network "$net" -e NEGARIN_WORKER_MEDIA_SMOKE=1 "${api_env[@]}" \
  "$api" node --input-type=module < infra/stage/worker-media-container-fixture.mjs

umask 077
docker run --rm -i --network "$net" "${api_env[@]}" -e NEGARIN_FIXTURE_MODE=source \
  "$api" node --input-type=module < infra/stage/recovery-fixture.mjs > "$backup/image.json"
docker stop "${name}-web" "${name}-api" "${name}-worker" >/dev/null
docker exec "${name}-database" pg_dump -Fc --no-owner --no-acl -U negarin_smoke -d negarin_smoke > "$backup/pg.dump"
test -s "$backup/pg.dump"
test -s "$backup/image.json"
docker stop "${name}-database" "${name}-redis" "${name}-minio" >/dev/null
assert_source_off() {
  for service in database redis minio api web worker; do
    [[ "$(docker inspect --format '{{.State.Running}}' "$name-$service")" == false ]]
  done
}
assert_source_off

docker network create --internal "$recovery"
restored=(-e 'DATABASE_URL=postgresql://restore_ci:synthetic_only@restore-db:5432/negarin_restored?schema=public'
  -e REDIS_URL=redis://restore-redis:6379 -e WEB_URL=http://restore-web:3000 -e OTEL_SDK_DISABLED=true
  -e S3_ENDPOINT=http://restore-minio:9000 -e S3_BUCKET=negarin-restored -e S3_ACCESS_KEY_ID=restore_ci
  -e S3_SECRET_ACCESS_KEY=synthetic_restore_only)
docker run -d --name "$recovery-db" --network "$recovery" --network-alias restore-db \
  -e POSTGRES_USER=restore_ci -e POSTGRES_PASSWORD=synthetic_only -e POSTGRES_DB=negarin_restored postgres:17-alpine
docker run -d --name "$recovery-redis" --network "$recovery" --network-alias restore-redis redis:8-alpine
docker run -d --name "$recovery-minio" --network "$recovery" --network-alias restore-minio \
  -e MINIO_ROOT_USER=restore_ci -e MINIO_ROOT_PASSWORD=synthetic_restore_only --tmpfs /data:rw,mode=1777 "$minio_fixture" server /data
ready=0
for _ in {1..30}; do
  if docker exec "$recovery-db" pg_isready -h 127.0.0.1 -U restore_ci -d negarin_restored >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[[ "$ready" == 1 ]]
docker exec -i "$recovery-db" pg_restore --no-owner --no-acl --exit-on-error -U restore_ci -d negarin_restored < "$backup/pg.dump"
docker run -d --name "$recovery-api" --network "$recovery" --network-alias restore-api "${restored[@]}" "$api"
docker run -d --name "$recovery-web" --network "$recovery" --network-alias restore-web \
  -e NEGARIN_API_URL=http://restore-api:4000 -e NEGARIN_WEB_ORIGIN=http://restore-web:3000 "$web"
docker run --rm -i --network "$recovery" --user "$(id -u):$(id -g)" "${restored[@]}" \
  --mount "type=bind,source=$backup/image.json,target=/tmp/negarin-restore.json,readonly" \
  -e NEGARIN_FIXTURE_MODE=restore "$api" node --input-type=module < infra/stage/recovery-fixture.mjs
assert_source_off
