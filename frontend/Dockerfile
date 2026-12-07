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

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/public /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
