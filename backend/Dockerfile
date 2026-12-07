# The new Sellora backend. Build context: backend.
#   docker build -t sellora-backend backend
# Stage 1 installs everything and compiles TypeScript (strict) to dist/; stage 2 keeps only the runtime packages and runs
# as the non-root "node" user. Settings come from the environment (never baked into the image).
# The deploy workflow passes --build-arg SELLORA_COMMIT=<sha> --build-arg SELLORA_BUILT_AT=<time>: GET /version answers them.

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
ARG SELLORA_COMMIT=
ARG SELLORA_BUILT_AT=
ENV SELLORA_COMMIT=$SELLORA_COMMIT SELLORA_BUILT_AT=$SELLORA_BUILT_AT
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
