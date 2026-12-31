# The showcase as an image (#166, #174): the same page as on GitHub Pages, served by a small
# Node.js server with real sign-in, users and system accounts (@basis-app/server, one SQLite file
# in /data). Everything else runs in the browser with made-up data.
# Build from the repository root: docker build -f examples/showcase/Dockerfile -t basis-app-showcase .
# Made-up data only. See examples/showcase/README.md.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/tooling packages/tooling
COPY packages/ui/package.json packages/ui/
COPY packages/rules/package.json packages/rules/
COPY packages/server/package.json packages/server/
COPY packages/create/package.json packages/create/
COPY packages/licenses/package.json packages/licenses/
COPY packages/packages/package.json packages/packages/
COPY packages/workbench/package.json packages/workbench/
COPY examples/demo/package.json examples/demo/
COPY examples/showcase/package.json examples/showcase/
RUN npm ci --no-audit --no-fund
COPY packages/ui packages/ui
COPY packages/rules packages/rules
COPY packages/server packages/server
COPY packages/licenses packages/licenses
COPY packages/packages packages/packages
COPY packages/workbench packages/workbench
COPY examples/showcase examples/showcase
ARG APP_COMMIT=""
RUN GITHUB_SHA="$APP_COMMIT" npm run build -w examples/showcase \
  && npm run build -w packages/ui -w packages/rules -w packages/server \
  && npm prune --omit=dev --no-audit --no-fund \
  && rm -rf node_modules/@basis-app/create node_modules/@basis-app/licenses node_modules/@basis-app/packages node_modules/@basis-app/workbench

FROM node:24-alpine
LABEL org.opencontainers.image.title="basis-app showcase" \
      org.opencontainers.image.description="An app on basis-app with real sign-in and users, made-up data only" \
      org.opencontainers.image.source="https://github.com/motom001/basis-app" \
      org.opencontainers.image.licenses="Apache-2.0"
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data NODE_NO_WARNINGS=1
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
COPY --from=build /app/examples/showcase/package.json examples/showcase/
COPY --from=build /app/examples/showcase/server examples/showcase/server
COPY --from=build /app/examples/showcase/dist examples/showcase/dist
# Alpine packages fresh at every build, and no npm, Yarn or Corepack: the image runs only node, and the package
# managers of the base image bring their own dependencies (tar, glob, minimatch) with known holes into the scan.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && mkdir -p /data && chown node:node /data
# The user "node" of the base image, by its id, so the host and Kubernetes (runAsNonRoot) can resolve it.
USER 1000:1000
VOLUME /data
EXPOSE 8080
WORKDIR /app/examples/showcase
CMD ["node", "--experimental-strip-types", "server/main.ts"]
