FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS builder
WORKDIR /build
COPY build.js ./
COPY src/ src/
RUN node build.js --live

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /app
RUN mkdir /run/strata && chown node:node /run/strata && chmod 0700 /run/strata
ENV NODE_ENV=production

FROM base AS azure
RUN mkdir /azure-keys /azure-data && chown node:node /azure-keys /azure-data && chmod 0700 /azure-keys /azure-data
COPY --chown=node:node server/azure-*.js ./server/
USER 1000:1000
HEALTHCHECK --interval=20s --start-period=5s --timeout=5s --retries=3 CMD ["node","server/azure-worker.js","--health"]
CMD ["node","server/azure-worker.js"]

FROM base AS web
ENV STRATA_DATA=/data STRATA_BIND=0.0.0.0
RUN mkdir /data && chown node:node /data && chmod 0700 /data
COPY --from=builder --chown=node:node /build/dashboard.html /build/login.html ./
COPY --chown=node:node src/review.js src/controls.js ./src/
COPY --chown=node:node server/ ./server/
USER 1000:1000
EXPOSE 8787
HEALTHCHECK --interval=20s --start-period=5s --timeout=4s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/server.js"]
