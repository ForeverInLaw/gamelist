# syntax=docker/dockerfile:1

# The pinned Blood compiler. scripts/blood.sh runs this stage on its own.
FROM debian:trixie-slim AS toolchain
ARG BLOOD_VERSION=0.0.26
ARG BLOOD_SHA256=48d8559540831112ae35d5699db990eec5176566eee8e3ac29505fd34e62c1e6
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl clang lld llvm libc6-dev binaryen git \
 && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL -o /tmp/blood.tar.gz "https://github.com/anomalyco/blood/releases/download/v${BLOOD_VERSION}/blood-${BLOOD_VERSION}-linux-x86_64.tar.gz" \
 && echo "${BLOOD_SHA256}  /tmp/blood.tar.gz" | sha256sum -c - \
 && mkdir -p /opt/blood && tar -xzf /tmp/blood.tar.gz -C /opt/blood && rm /tmp/blood.tar.gz
ENV PATH=/opt/blood:$PATH
WORKDIR /work

FROM toolchain AS build
COPY . .
# taskset keeps the compiler off most of a shared host: docker build has no CPU limit of its own.
RUN --mount=type=cache,target=/root/.cache <<'SH'
set -eu
mkdir -p out
blood pkg fetch
taskset -c 0-2 blood build client.wasm --emit cdylib --target wasm32-unknown-unknown --opt z -o out/client.wasm &
taskset -c 0-2 blood build server.main --opt 2 -o out/server
wait $!
SH

FROM debian:trixie-slim
# The certificates are for the requests to IGDB and Twitch.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /work/out/server /usr/local/bin/server
COPY web /srv/web
COPY --from=build /work/out/client.wasm /srv/web/client.wasm
USER nobody
EXPOSE 8080
CMD ["server"]
