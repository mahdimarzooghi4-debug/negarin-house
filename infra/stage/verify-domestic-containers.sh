#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]]
sha="$(git rev-parse HEAD)"
name="negarin-smoke-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
net="${name}-internal"
api="negarin-api:${sha}"
web="negarin-web:${sha}"
build_id=(--build-arg "NEGARIN_SOURCE_SHA=$sha")
db_url="postgresql://negarin_smoke:synthetic_only@database:5432/negarin_smoke?schema=public"
api_env=(-e "DATABASE_URL=$db_url" -e REDIS_URL=redis://redis:6379 -e WEB_URL=http://web:3000
   -e S3_ENDPOINT=http://127.0.0.1:9000 -e OTEL_SDK_DISABLED=true)
cleanup() {
  docker rm -f "${name}-database" "${name}-redis" "${name}-api" "${name}-web" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build "${build_id[@]}" --target api -t "$api" .
docker build "${build_id[@]}" --target web -t "$web" .
for image in "$api" "$web"; do
  [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" == "$sha" ]]
  [[ "$(docker image inspect --format '{{.Config.User}}' "$image")" == node ]]
  docker run --rm --network none --entrypoint test "$image" ! -e /app/apps/api/scripts/domestic-smoke-seed.mjs
done

docker network create --internal "$net"
docker run -d --name "${name}-database" --network "$net" --network-alias database \
  -e POSTGRES_USER=negarin_smoke -e POSTGRES_PASSWORD=synthetic_only -e POSTGRES_DB=negarin_smoke postgres:17-alpine
docker run -d --name "${name}-redis" --network "$net" --network-alias redis redis:8-alpine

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
