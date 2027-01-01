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

FROM node:26-alpine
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
# Alpine packages fresh at every build. The app runs only node; the package managers of the base image would bring
# their own dependencies with known holes.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && mkdir -p /data && chown node:node /data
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
