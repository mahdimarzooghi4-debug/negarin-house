FROM node:22.20.0-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/* \
  && npm install --global pnpm@12.7.0
COPY . .
RUN pnpm install --frozen-lockfile --filter negarin-house --filter @negarin/api... --filter @negarin/web... --filter @negarin/worker...
RUN DATABASE_URL=postgresql://build.invalid:5432/not_used pnpm exec turbo build --filter=@negarin/api --filter=@negarin/web --filter=@negarin/worker

FROM build AS versioned-runtime
ARG NEGARIN_SOURCE_SHA
RUN node -e 'if(!/^[a-f0-9]{40}$/.test(process.argv[1] || ""))process.exit(1)' "$NEGARIN_SOURCE_SHA" \
  && mkdir -p /app/apps/web/.next/cache && chown -R node:node /app/apps/web/.next/cache
LABEL org.opencontainers.image.revision=$NEGARIN_SOURCE_SHA
ENV NODE_ENV=production
USER node

FROM versioned-runtime AS web
ENV NEGARIN_UI_PREVIEW=0 NEGARIN_DEV_SESSION_ATTACH=0
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]

FROM versioned-runtime AS api
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg=7:5.1.9-0+deb12u1 \
    && dpkg-query -W ffmpeg && rm -rf /var/lib/apt/lists/*
USER node
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]

FROM versioned-runtime AS worker
WORKDIR /app/apps/worker
CMD ["node", "dist/main.js"]
