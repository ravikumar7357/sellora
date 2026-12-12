# The Sellora page, served by nginx. Build context: frontend (it needs nothing outside it).
#   docker build -t sellora-frontend frontend
# Stage 1 joins src/ + config/ + runtime/ into public/index.html (scripts/assemble.js); stage 2 serves public/ as a
# non-root user on port 8080.

FROM node:24-alpine AS build
WORKDIR /app
COPY scripts ./scripts
COPY config ./config
COPY runtime ./runtime
COPY src ./src
COPY public ./public
RUN node scripts/assemble.js
# The page's own documents (settings, rules, tasks, …) read and saved in Supabase, the way old Sellora is deployed: the same
# step as ridhi-apps' sellora-hosting.yml "ERP data mode", with its files copied into vendor/erp-data/ (see FROM.txt).
# Only the built copy changes. build.js stops the build when the page changed in a way it cannot rewrite exactly.
# ERP_DATA_REF: empty (the default) = PREVIEW: a "TEST LINK" badge, and every POST to Apps Script is stopped, so nothing
# can be sent from the page while it is checked. "refs/heads/main" = LIVE (nothing stopped) — a later, reviewed change.
COPY vendor ./vendor
ARG ERP_DATA_REF=""
RUN GITHUB_REF="$ERP_DATA_REF" GITHUB_SHA="" node vendor/erp-data/build.js sellora public/index.html

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/public /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
