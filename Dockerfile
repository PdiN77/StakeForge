FROM node:22-bookworm-slim AS build
WORKDIR /app
# better-sqlite3 compila do fonte quando não há binário pronto para a plataforma.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
RUN npm ci --ignore-scripts=false && npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4317 DB_PATH=data/stakeforge.db TRUST_NETWORK=true
COPY --from=build /app ./
VOLUME /app/data
EXPOSE 4317
CMD ["node", "apps/api/dist/server.js"]
