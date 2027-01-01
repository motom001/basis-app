# {{name}} as an image. Build it yourself: docker build -t {{image}} . ; run it with docker-compose.yml.

FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY public public
COPY shared shared
COPY server server
COPY src src
# The manual, for the search of the Workbench.
COPY docs docs
# From the image workflow. It changes with every build, so it stands after the packages: they stay in the cache.
ARG APP_VERSION=""
RUN APP_VERSION="$APP_VERSION" npm run build \
  && npm prune --omit=dev --no-audit --no-fund \
  && find server shared -name '*.test.ts' -delete

# Node.js on Alpine, upgraded and checked by basis-app for the whole family. Dependabot brings each new one:
# https://github.com/motom001/basis-app/blob/main/docs/guides/licenses.md
FROM ghcr.io/motom001/basis-app-node:26@sha256:9b8a04870c8fdbbd76c45570794ddfd139f1a2104a514aa77ab04663c84e5d77
# Who this app is, for apps such as DomusVigil that show containers:
# https://github.com/motom001/basis-app/blob/main/docs/guides/container-labels.md
# The id never changes once the app is released; with a package in CustosHome, both have the same id.
LABEL de.basis-app.schema="1" \
      de.basis-app.id="{{id}}" \
      org.opencontainers.image.title="{{name}}" \
      org.opencontainers.image.source="https://github.com/{{repository}}" \
      org.opencontainers.image.licenses="Apache-2.0"
ENV NODE_ENV=production {{prefix}}_PORT=3000 {{prefix}}_DATA_DIR=/data
WORKDIR /app
RUN mkdir -p /data && chown node:node /data
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/public public
COPY --from=build /app/shared shared
COPY --from=build /app/server server
COPY --from=build /app/docs docs
COPY --from=build /app/dist dist
EXPOSE 3000
# Answers with an error until the app itself runs, also while the start page is shown.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD ["sh", "-c", "wget -q -O /dev/null \"http://127.0.0.1:${{{prefix}}_PORT}/api/status\" || exit 1"]
# Starts as root only to hand over the data folder; launch.ts drops root before the app is loaded.
CMD ["node", "server/launch.ts"]
