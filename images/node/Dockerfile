# The base of every app of the family: Node.js on Alpine, upgraded and checked once for all of them.
# What is in it, why and under which licence: docs/guides/licenses.md, "The released image".
# Build from the repository root: docker build -f images/node/Dockerfile -t basis-app-node .

FROM node:26-alpine AS upgraded
# An app runs only node; the package managers would bring their own dependencies with known holes.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY images/node/licenses /usr/share/licenses
COPY images/node/notices.mjs /tmp/notices.mjs
RUN node /tmp/notices.mjs /usr/share/licenses && rm /tmp/notices.mjs

# One layer: the versions the upgrade replaced would otherwise be passed on in the layer below, source included.
FROM scratch
LABEL org.opencontainers.image.title="basis-app Node.js" \
      org.opencontainers.image.description="Node.js on Alpine, the checked base for the apps of the basis-app family" \
      org.opencontainers.image.source="https://github.com/motom001/basis-app"
# The whole file system is meant here: this stage is the upgraded one in a single layer.
# hadolint ignore=DL3067
COPY --from=upgraded / /
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node"]
