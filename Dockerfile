# syntax=docker/dockerfile:1
# the image the homelab runs: the bun build output on oven/bun, as the non-root
# bun user (uid 1000). github builds and publishes it on a v* tag
# (.github/workflows/image.yml). keep the tag in step with .bun-version.
ARG BUN_VERSION=1.4.5

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /src
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
ARG VERSION=dev
RUN SIKE_VERSION=${VERSION} bun run build

FROM oven/bun:${BUN_VERSION} AS runtime
WORKDIR /app
COPY --from=build /src/dist /app/dist
COPY --from=build /src/build /app/build
# `sike` on the path: the entrypoint, /sike for v1 homelab automation, and `docker exec sike sike op ...`
RUN printf '#!/bin/sh\nexec bun /app/build/cli/index.js "$@"\n' > /usr/local/bin/sike \
    && chmod 755 /usr/local/bin/sike \
    && ln -s /usr/local/bin/sike /sike \
    && mkdir /data && chown 1000:1000 /data
ENV PORT=8090 HOST=0.0.0.0 SIKE_DB=/data/sike.db SIKE_STATIC_DIR=/app/dist SIKE_TZ=Europe/Madrid
VOLUME /data
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["bun", "-e", "fetch('http://127.0.0.1:8090/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
USER bun
ENTRYPOINT ["sike"]
CMD ["serve"]
