FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS builder
WORKDIR /build
COPY build.js ./
COPY src/ src/
RUN node build.js --live

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
ENV STRATA_DATA=/data STRATA_BIND=0.0.0.0 NODE_ENV=production
RUN mkdir /data && chown node:node /data && chmod 0700 /data
COPY --from=builder --chown=node:node /build/dashboard.html ./
COPY --chown=node:node src/review.js src/controls.js ./src/
COPY --chown=node:node server/ ./server/
USER 1000:1000
EXPOSE 8787
HEALTHCHECK --interval=20s --start-period=5s --timeout=4s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/server.js"]
