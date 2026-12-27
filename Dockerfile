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
# Compile from a read-only BuildKit mount. Ship only the monitoring console and runtime code.
RUN --mount=type=bind,target=/source \
    node /source/build.js --live && mkdir src server && \
    cp /source/src/review.js /source/src/controls.js src/ && cp /source/server/*.js server/ && \
    chmod 755 src server && chmod 644 dashboard.html login.html src/*.js server/*.js
USER 1000:1000
EXPOSE 8787
HEALTHCHECK --interval=20s --start-period=5s --timeout=4s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/server.js"]
