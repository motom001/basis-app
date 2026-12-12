# The showcase as an image (#166): the same static site as on GitHub Pages, served by nginx as a
# non-root user on port 8080. No server behind it: everything runs and stays in the browser.
# Build from the repository root: docker build -f examples/showcase/Dockerfile -t basis-app-showcase .
# Made-up data only. See examples/showcase/README.md.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/ui/package.json packages/ui/
COPY packages/server/package.json packages/server/
COPY packages/packages/package.json packages/packages/
COPY packages/workbench/package.json packages/workbench/
COPY examples/demo/package.json examples/demo/
COPY examples/showcase/package.json examples/showcase/
RUN npm ci --no-audit --no-fund
COPY packages/ui packages/ui
COPY packages/packages packages/packages
COPY packages/workbench packages/workbench
COPY examples/showcase examples/showcase
ARG COMMIT=""
RUN GITHUB_SHA="$COMMIT" npm run build -w examples/showcase

FROM nginxinc/nginx-unprivileged:alpine
LABEL org.opencontainers.image.title="basis-app showcase" \
      org.opencontainers.image.description="An app on basis-app that runs entirely in the browser, made-up data only" \
      org.opencontainers.image.source="https://github.com/motom001/basis-app" \
      org.opencontainers.image.licenses="Apache-2.0"
COPY examples/showcase/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/examples/showcase/dist /usr/share/nginx/html
EXPOSE 8080
