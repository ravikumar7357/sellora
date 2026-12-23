# The new Sellora backend. Build context: backend.
#   docker build -t sellora-backend backend
# Stage 1 installs everything and compiles TypeScript (strict) to dist/; stage 2 keeps only the runtime packages and runs
# as the non-root "node" user. Settings come from the environment (never baked into the image).
# The deploy workflow passes --build-arg SELLORA_COMMIT=<sha> --build-arg SELLORA_BUILT_AT=<time>: GET /version answers them.
# PARITY INSIDE THE IMAGE: build with  --build-context tools=tools  (from the repository's top folder: CI, deploy-test.yml
# and infra/docker-compose.yml do). tools/parity.ts and the one file it imports (core/lib/diff.ts) go to /app/parity in the
# same layout, so `sellora parity` on the droplet runs exactly this commit's examples (Node 24 runs .ts directly).
# THE PAGE'S CODE INSIDE THE IMAGE (24 Dec 2026, Vishesh): build with  --build-context page=frontend  too (CI, deploy-test.yml and
# infra/docker-compose.yml do). The ads timer `today` makes the Advertising lists of the night with the page's own code, in a process of its
# own (modules/ads/timers/page-run.ts): the page's files, its config and the two night scripts go to /app/page, nothing else of frontend/. They
# are the LAST thing copied, so a change of the page builds only that layer again where layers are kept. Built without it, the image
# is as before and that timer says it is WAITING for the files.
# The final image is Alpine: its busybox `wget` is what the health checks use (tools/infra-server.test.js checks it).

# what --build-context page=frontend takes the place of: no page's files
FROM node:24-alpine AS page
RUN mkdir -p src/app config scripts && echo '{}' > package.json && touch src/app/.none config/.none scripts/night-none.js

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=tools parity.ts ./parity/tools/parity.ts
COPY --from=build /app/src/core/lib/diff.ts ./parity/backend/src/core/lib/diff.ts
COPY --from=page package.json ./page/package.json
COPY --from=page config ./page/config
COPY --from=page scripts/night-*.js ./page/scripts/
COPY --from=page src/app ./page/src/app
ARG SELLORA_COMMIT=
ARG SELLORA_BUILT_AT=
ENV SELLORA_COMMIT=$SELLORA_COMMIT SELLORA_BUILT_AT=$SELLORA_BUILT_AT
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/index.js"]
