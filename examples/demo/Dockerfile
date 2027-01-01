# The demo pantry as an image (#164): try the claude.ai flow without Node or npm on your computer.
# Build from the repository root: docker build -f examples/demo/Dockerfile -t basis-app-demo .
# Made-up data only. See examples/demo/README.md and docker-compose.yml.

FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/tooling packages/tooling
COPY packages/ui/package.json packages/ui/
COPY packages/rules/package.json packages/rules/
COPY packages/server/package.json packages/server/
COPY packages/create/package.json packages/create/
COPY packages/packages/package.json packages/packages/
COPY packages/workbench/package.json packages/workbench/
COPY examples/demo/package.json examples/demo/
RUN npm ci --no-audit --no-fund
COPY packages/ui packages/ui
COPY packages/rules packages/rules
COPY packages/server packages/server
COPY examples/demo examples/demo
RUN npm run build -w packages/ui -w packages/rules -w packages/server \
  && npm prune --omit=dev --no-audit --no-fund \
  && rm -rf node_modules/@basis-app/create node_modules/@basis-app/packages node_modules/@basis-app/workbench

# Node.js on Alpine, upgraded and checked for the whole family: docs/guides/licenses.md, "The released image".
FROM ghcr.io/motom001/basis-app-node:26@sha256:9b8a04870c8fdbbd76c45570794ddfd139f1a2104a514aa77ab04663c84e5d77
LABEL org.opencontainers.image.title="basis-app demo pantry" \
      org.opencontainers.image.description="Demo pantry with an MCP endpoint for claude.ai, made-up data only" \
      org.opencontainers.image.source="https://github.com/motom001/basis-app" \
      org.opencontainers.image.licenses="Apache-2.0"
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data NODE_NO_WARNINGS=1
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages/ui/package.json packages/ui/
COPY --from=build /app/packages/ui/dist packages/ui/dist
COPY --from=build /app/packages/ui/src packages/ui/src
COPY --from=build /app/packages/rules/package.json packages/rules/
COPY --from=build /app/packages/rules/dist packages/rules/dist
COPY --from=build /app/packages/server/package.json packages/server/
COPY --from=build /app/packages/server/dist packages/server/dist
COPY --from=build /app/examples/demo/package.json examples/demo/
COPY --from=build /app/examples/demo/src examples/demo/src
RUN mkdir -p /data && chown node:node /data
# The user "node" of the base image, by its id, so the host and Kubernetes (runAsNonRoot) can resolve it.
USER 1000:1000
VOLUME /data
EXPOSE 3000
WORKDIR /app/examples/demo
CMD ["node", "src/main.ts"]
