ARG ZOD_VERSION=4.6.7

ARG TRACK_RECORD_VERSION=0.2.1

FROM node:26.7.0-trixie@sha256:40fd8249a701dab7431d15074ac4cf4f1c18eecd713807599cd76a7a6caad48b AS base

FROM node:24.22.0-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS runtime-node

FROM golang:1.27.2-trixie@sha256:47667934874913a449b96faa7ef4777fa285d9ec29126ee80ed61c45b7cccf0e AS track-record
ARG TRACK_RECORD_VERSION
RUN CGO_ENABLED=0 go install -trimpath \
    "github.com/kasofsk/track-record/cmd/track-record@v${TRACK_RECORD_VERSION}"

FROM base AS playwright-version
RUN --mount=type=bind,source=package-lock.json,target=/tmp/package-lock.json \
  node -e ' \
    const lock = require("/tmp/package-lock.json"); \
    const version = lock.packages?.["node_modules/playwright-core"]?.version; \
    if (typeof version !== "string") throw new Error("the lock names no playwright-core"); \
    console.log(version); \
  ' > /playwright-version

FROM base AS agent-lag
ADD https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk/latest /tmp/agent-lag/claude-agent-sdk.json
ADD https://registry.npmjs.org/@openai/codex/latest /tmp/agent-lag/codex.json
COPY images/worker/Dockerfile /tree/images/worker/Dockerfile
COPY .chug/tasks/check-agent-lag.sh /tree/.chug/tasks/check-agent-lag.sh
RUN cd /tree \
  && git init --quiet \
  && ./.chug/tasks/check-agent-lag.sh \
  && touch /agent-lag-clean

FROM base AS core
ARG ZOD_VERSION
RUN --mount=type=bind,source=images/worker/core.sh,target=/tmp/worker/core.sh \
    --mount=type=bind,source=images/worker/core.json,target=/tmp/worker/core.json \
  sh /tmp/worker/core.sh fetch /core \
  && rm -rf /core/.git
RUN node -e ' \
    const lock = require("/core/package-lock.json").packages; \
    const contract = lock["node_modules/@chuggy/worker-contract"] ?? {}; \
    const zod = lock["node_modules/zod"]?.version; \
    if (zod !== process.env.ZOD_VERSION) { \
      console.error(`the core locks zod ${zod} and the image installs ${process.env.ZOD_VERSION}`); \
      process.exit(1); \
    } \
    if (!contract.resolved || !contract.integrity) { \
      console.error("the core locks no contract release"); \
      process.exit(1); \
    } \
    console.log(`${contract.resolved} ${contract.integrity}`); \
  ' > /tmp/contract.txt \
  && read -r resolved integrity < /tmp/contract.txt \
  && curl --proto '=https' --tlsv1.2 --fail --silent --show-error \
    --location "$resolved" --output /contract.tgz \
  && node -e ' \
    const bytes = require("node:fs").readFileSync("/contract.tgz"); \
    const hash = require("node:crypto").createHash("sha512").update(bytes); \
    const digest = `sha512-${hash.digest("base64")}`; \
    if (digest !== process.argv[1]) { \
      console.error(`the contract asset is ${digest} and the core locks ${process.argv[1]}`); \
      process.exit(1); \
    } \
  ' "$integrity"
RUN node -e 'for (const name of require("/core/package.json").files) console.log(name)' \
    > /tmp/files.txt \
  && mkdir /shipped \
  && while read -r name; do cp "/core/$name" "/shipped/$name" || exit 1; done < /tmp/files.txt \
  && cp /shipped/entrypoint.mjs /shipped/worker.mjs \
  && mv /shipped/check.sh /check.sh \
  && chmod 0555 /shipped/git-askpass.sh

FROM base AS runtime
ARG TARGETARCH
ARG CLAUDE_CODE_VERSION=2.1.354
ARG CODEX_VERSION=0.179.0
ARG AGENT_SDK_VERSION=0.3.354
ARG TINI_VERSION=0.19.0
ARG TINI_SHA256_AMD64=c5b0666b4cb676901f90dfcb37106783c5fe2077b04590973b885950611b30ee
ARG TINI_SHA256_ARM64=eae1d3aa50c48fb23b8cbdf4e369d0910dfc538566bfd09df89a774aa84a48b9
ARG ZOD_VERSION

RUN --mount=type=bind,from=core,source=/contract.tgz,target=/tmp/contract.tgz \
    --mount=type=cache,target=/root/.npm \
  mkdir -p /tmp/runtime /opt/chuggy/bin /opt/chuggy/lib/chuggy \
  && cd /tmp/runtime \
  && npm install --no-save --no-package-lock --no-audit --no-fund \
    "@anthropic-ai/claude-agent-sdk@${AGENT_SDK_VERSION}" \
    "zod@${ZOD_VERSION}" \
    /tmp/contract.tgz \
  && mv node_modules /opt/chuggy/lib/chuggy/node_modules \
  && cd / \
  && rm -rf /tmp/runtime

RUN --mount=type=cache,target=/root/.npm \
  case "$TARGETARCH" in \
       amd64) platform=linux-x64 triple=x86_64-unknown-linux-musl ;; \
       arm64) platform=linux-arm64 triple=aarch64-unknown-linux-musl ;; \
       *) echo "Codex has no build here for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && cd /tmp \
  && npm pack --silent "@openai/codex@${CODEX_VERSION}-${platform}" > /tmp/codex.txt \
  && read -r packed < /tmp/codex.txt \
  && tar --extract --gzip --file "/tmp/$packed" --directory /tmp \
    --exclude "package/vendor/${triple}/codex-resources/voice" \
    "package/vendor/${triple}" \
  && mv "/tmp/package/vendor/${triple}" /opt/chuggy/lib/codex \
  && ln -s ../lib/codex/bin/codex /opt/chuggy/bin/codex \
  && rm -rf /tmp/package "/tmp/$packed" /tmp/codex.txt

RUN case "$TARGETARCH" in \
       amd64) sha256="$TINI_SHA256_AMD64" ;; \
       arm64) sha256="$TINI_SHA256_ARM64" ;; \
       *) echo "tini has no build here for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
    "https://github.com/krallin/tini/releases/download/v${TINI_VERSION}/tini-static-${TARGETARCH}" \
    --output /tmp/tini \
  && echo "${sha256}  /tmp/tini" | sha256sum --check --quiet - \
  && install -m 0755 /tmp/tini /opt/chuggy/bin/tini \
  && rm /tmp/tini \
  && /opt/chuggy/bin/tini --version

COPY --from=core /shipped/ /opt/chuggy/lib/chuggy/
COPY --from=core /check.sh /opt/chuggy/check.sh
COPY --from=runtime-node /usr/local/bin/node /opt/chuggy/bin/node
RUN --mount=type=bind,from=core,source=/core/package.json,target=/tmp/core-package.json \
  mkdir /opt/chuggy/path \
  && /opt/chuggy/bin/node -e ' \
    const { bin } = require("/tmp/core-package.json"); \
    if (typeof bin?.chuggy !== "string") throw new Error("the core names no chuggy bin"); \
    console.log(bin.chuggy); \
  ' > /tmp/chuggy-bin.txt \
  && read -r bin < /tmp/chuggy-bin.txt \
  && rm /tmp/chuggy-bin.txt \
  && if [ ! -x "/opt/chuggy/lib/chuggy/$bin" ]; then \
       echo "the core's chuggy bin, $bin, is not an executable it ships"; \
       exit 1; \
     fi \
  && ln -s "../lib/chuggy/$bin" /opt/chuggy/path/chuggy
RUN case "$TARGETARCH" in \
       amd64) platform=linux-x64 ;; \
       arm64) platform=linux-arm64 ;; \
       *) echo "the Agent SDK has no build here for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && ln -s "../lib/chuggy/node_modules/@anthropic-ai/claude-agent-sdk-${platform}/claude" \
    /opt/chuggy/bin/claude \
  && install -D -m 0644 /etc/ssl/certs/ca-certificates.crt \
    /opt/chuggy/share/ca-certificates.crt

RUN --mount=type=bind,source=images/worker/core.json,target=/tmp/core.json \
  cd /opt/chuggy/lib/chuggy \
  && /opt/chuggy/bin/node --input-type=module --eval ' \
    import { accessSync, constants, readFileSync } from "node:fs"; \
    import { workerJobCommand, workerRuntimeDirectory } from "@chuggy/worker-contract/workerEnvironment"; \
    const { contractRelease } = JSON.parse(readFileSync("/tmp/core.json", "utf8")); \
    const { version } = JSON.parse(readFileSync(new URL("package.json", import.meta.resolve("@chuggy/worker-contract/workerContract")), "utf8")); \
    if (version !== contractRelease) { \
      console.error(`core.json names contract ${contractRelease} and the core installs ${version}`); \
      process.exit(1); \
    } \
    if (workerRuntimeDirectory !== "/opt/chuggy") { \
      console.error(`the contract starts a job from ${workerRuntimeDirectory} and the runtime is at /opt/chuggy`); \
      process.exit(1); \
    } \
    accessSync(workerJobCommand.at(-1), constants.R_OK); \
  ' \
  && /opt/chuggy/bin/node sdkProbe.mjs \
  && /opt/chuggy/bin/node toolProbe.mjs \
  && /opt/chuggy/bin/node contractProbe.mjs \
  && rm sdkProbe.mjs toolProbe.mjs toolListing.mjs contractProbe.mjs \
  && /opt/chuggy/bin/node --input-type=module --eval 'import "/opt/chuggy/lib/chuggy/worker.mjs";' \
  && /opt/chuggy/bin/node --input-type=module --eval 'import "/opt/chuggy/lib/chuggy/chatSupervisor.mjs";' \
  && /opt/chuggy/bin/node --input-type=module --eval ' \
    import { accessSync, constants } from "node:fs"; \
    import { coreRuntime } from "/opt/chuggy/lib/chuggy/coreRuntime.mjs"; \
    for (const [name, path] of Object.entries(coreRuntime)) { \
      if (!path.startsWith("/opt/chuggy/")) { \
        console.error(`the core finds its ${name} at ${path}, outside the runtime`); \
        process.exit(1); \
      } \
      accessSync(path, constants.R_OK); \
    } \
    for (const path of [coreRuntime.askpass, coreRuntime.claude, coreRuntime.codex]) \
      accessSync(path, constants.X_OK); \
    console.log(`the core finds ${Object.values(coreRuntime).join(", ")}`); \
  ' \
  && claude="$(/opt/chuggy/bin/claude --version)" \
  && codex="$(/opt/chuggy/bin/codex --version)" \
  && if [ "$claude" != "${CLAUDE_CODE_VERSION} (Claude Code)" ] || \
       [ "$codex" != "codex-cli ${CODEX_VERSION}" ]; then \
       echo "the runtime ships $claude and $codex, and this file names Claude Code ${CLAUDE_CODE_VERSION} and Codex ${CODEX_VERSION}"; \
       exit 1; \
     fi \
  && host="$(dirname "$(readlink -f /opt/chuggy/bin/codex)")/codex-code-mode-host" \
  && "$host" --help > /dev/null

ARG RUNTIME_LIBRARIES_AMD64="ld-linux-x86-64.so.2 libc.so.6 libdl.so.2 libgcc_s.so.1 libm.so.6 libpthread.so.0 librt.so.1 libstdc++.so.6"
ARG RUNTIME_LIBRARIES_ARM64="ld-linux-aarch64.so.1 libc.so.6 libdl.so.2 libgcc_s.so.1 libm.so.6 libpthread.so.0 librt.so.1 libstdc++.so.6"
ARG RUNTIME_VERSION_FLOOR_AMD64="CXXABI_1.3.11 GCC_3.4 GLIBCXX_3.4.21 GLIBC_2.28"
ARG RUNTIME_VERSION_FLOOR_ARM64="CXXABI_1.3.11 GCC_4.2.0 GLIBCXX_3.4.21 GLIBC_2.28"
RUN case "$TARGETARCH" in \
       amd64) stated_libraries="$RUNTIME_LIBRARIES_AMD64" stated_floor="$RUNTIME_VERSION_FLOOR_AMD64" elf_format=elf64-x86-64 ;; \
       arm64) stated_libraries="$RUNTIME_LIBRARIES_ARM64" stated_floor="$RUNTIME_VERSION_FLOOR_ARM64" elf_format=elf64-littleaarch64 ;; \
       *) echo "this file states no libraries for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && find /opt/chuggy -type f > /tmp/files.txt \
  && : > /tmp/needed.txt \
  && while read -r file; do \
       [ "$(od -An -tx1 -N4 "$file" | tr -d ' \n')" = 7f454c46 ] || continue; \
       objdump -p "$file" > /tmp/elf.txt || exit 1; \
       format="$(sed -n 's/^.*file format //p' /tmp/elf.txt)"; \
       if [ "$format" != "$elf_format" ]; then \
         echo "runtime: $file is $format, and $TARGETARCH is $elf_format"; \
         exit 1; \
       fi; \
       echo "runtime: $file is an ELF"; \
       awk '$1 == "NEEDED" { print "library", $2 } \
         /^Version References:/ { references = 1; next } \
         !/^[ \t]/ { references = 0 } \
         references && $1 ~ /^0x/ && $4 ~ /^[A-Z]+_[0-9][0-9.]*$/ { print "version", $4 }' \
         /tmp/elf.txt >> /tmp/needed.txt || exit 1; \
     done < /tmp/files.txt \
  && libraries="$(sed -n 's/^library //p' /tmp/needed.txt | sort -u | tr '\n' ' ')" \
  && floor="$(sed -n 's/^version //p' /tmp/needed.txt | sort -u -V \
    | awk -F_ '{ highest[$1] = $0 } END { for (family in highest) print highest[family] }' \
    | sort | tr '\n' ' ')" \
  && stated_libraries="$(printf '%s\n' $stated_libraries | sort -u | tr '\n' ' ')" \
  && stated_floor="$(printf '%s\n' $stated_floor | sort | tr '\n' ' ')" \
  && rm -f /tmp/files.txt /tmp/needed.txt /tmp/elf.txt \
  && echo "runtime: needs ${libraries}at ${floor}on ${TARGETARCH}" \
  && if [ "$libraries" != "$stated_libraries" ] || [ "$floor" != "$stated_floor" ]; then \
       echo "the runtime needs ${libraries}at ${floor}and this file states ${stated_libraries}at ${stated_floor}for ${TARGETARCH}"; \
       exit 1; \
     fi \
  && if [ "$(od -An -tx1 -N4 /opt/chuggy/bin/claude | tr -d ' \n')" != 7f454c46 ]; then \
       echo "bin/claude is not a native binary"; \
       exit 1; \
     fi

USER 1000:1000
RUN copy="$(mktemp -d)" \
  && workspace="$(mktemp -d)" \
  && cp -a /opt/chuggy "$copy/" \
  && if [ ! -d "$copy/chuggy" ] || [ -L "$copy/chuggy" ]; then \
       echo "the runtime copies as something other than a directory"; \
       exit 1; \
     fi \
  && CHUG_WORKER_WORKSPACE="$workspace" /bin/sh /opt/chuggy/check.sh check \
  && CHUG_WORKER_WORKSPACE="$workspace" /bin/sh "$copy/chuggy/check.sh" check \
  && rm -rf "$copy" "$workspace"

RUN --mount=type=bind,from=agent-lag,source=/agent-lag-clean,target=/tmp/agent-lag-clean \
  true

FROM runtime AS worker-base
USER 0:0
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' \
    /etc/apt/sources.list.d/debian.sources \
  && apt-get update \
  && apt-get install --yes --no-install-recommends \
    build-essential ca-certificates curl fd-find git jq postgresql-client python3 ripgrep \
  && curl --proto '=https' --tlsv1.2 --fail --silent --show-error \
    --location https://just.systems/install.sh \
    | bash -s -- --to /usr/local/bin \
  && ln -s /opt/chuggy/bin/claude /usr/local/bin/claude \
  && claude --version \
  && psql --version \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*

ENV DISABLE_AUTOUPDATER=1 \
    CHUG_WORKER_WORKSPACE=/workspace \
    PATH=${PATH}:/opt/chuggy/path \
    TMPDIR=/tmp

RUN --mount=type=bind,source=images/worker/chat-sessions.sh,target=/tmp/worker/chat-sessions.sh \
  sh /tmp/worker/chat-sessions.sh

USER 1000:1000
WORKDIR /workspace
ENTRYPOINT ["/opt/chuggy/bin/node", "/opt/chuggy/lib/chuggy/worker.mjs"]

FROM runtime AS chat-runtime
USER 0:0
RUN rm -r /opt/chuggy/lib/codex /opt/chuggy/bin/codex

FROM debian:trixie-slim@sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2 AS chat
RUN --mount=type=bind,from=base,source=/etc/ssl/certs/ca-certificates.crt,target=/tmp/ca-certificates.crt \
  sed -i 's|http://deb.debian.org|https://deb.debian.org|g' \
    /etc/apt/sources.list.d/debian.sources \
  && apt-get --option Acquire::https::CAInfo=/tmp/ca-certificates.crt update \
  && apt-get --option Acquire::https::CAInfo=/tmp/ca-certificates.crt \
    install --yes --no-install-recommends \
    ca-certificates curl git jq openssh-client ripgrep \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*
COPY --from=chat-runtime /opt/chuggy /opt/chuggy
RUN ln -s /opt/chuggy/bin/node /usr/local/bin/node \
  && node --version

ENV DISABLE_AUTOUPDATER=1 \
    PATH=${PATH}:/opt/chuggy/path \
    TMPDIR=/tmp

USER 1000:1000
RUN home="$(mktemp -d)" \
  && workspace="$(mktemp -d)" \
  && HOME="$home" CHUG_WORKER_WORKSPACE="$workspace" /bin/sh /opt/chuggy/check.sh check \
  && rm -rf "$home" "$workspace"
USER 0:0
RUN --mount=type=bind,source=images/worker/chat-sessions.sh,target=/tmp/worker/chat-sessions.sh \
  sh /tmp/worker/chat-sessions.sh

FROM worker-base AS worker

USER 0:0
ARG TARGETARCH
ARG KETO_VERSION=26.2.0
ARG KETO_SHA256_AMD64=37aaa6248eccb337503d618978520b18df4cad979e175134a1b017c291457ad0
ARG KETO_SHA256_ARM64=407b5397838f0e5321015d34befdd554d3f32a98c1376afa8a0d76e615be8bfb
RUN case "$TARGETARCH" in \
       amd64) build=64bit sha256="$KETO_SHA256_AMD64" ;; \
       arm64) build=arm64 sha256="$KETO_SHA256_ARM64" ;; \
       *) echo "Keto has no build here for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
    "https://github.com/ory/keto/releases/download/v${KETO_VERSION}/keto_${KETO_VERSION}-linux_sqlite_${build}.tar.gz" \
    --output /tmp/keto.tgz \
  && echo "${sha256}  /tmp/keto.tgz" | sha256sum --check --quiet - \
  && tar --extract --gzip --file /tmp/keto.tgz --directory /usr/local/bin keto \
  && rm /tmp/keto.tgz \
  && keto version

ARG SPICEDB_VERSION=1.57.2
ARG SPICEDB_SHA256_AMD64=d35c25523ba724dc0bf5ba3e7a091210e59327f603446d54364d60f9787ae29d
ARG SPICEDB_SHA256_ARM64=ed0cc58e06446803d47d252eaa4547eb92f6999ea318343a4b8a7049dab65d6a
RUN case "$TARGETARCH" in \
       amd64) sha256="$SPICEDB_SHA256_AMD64" ;; \
       arm64) sha256="$SPICEDB_SHA256_ARM64" ;; \
       *) echo "SpiceDB has no build here for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
    "https://github.com/authzed/spicedb/releases/download/v${SPICEDB_VERSION}/spicedb_${SPICEDB_VERSION}_linux_${TARGETARCH}.tar.gz" \
    --output /tmp/spicedb.tgz \
  && echo "${sha256}  /tmp/spicedb.tgz" | sha256sum --check --quiet - \
  && tar --extract --gzip --file /tmp/spicedb.tgz --directory /usr/local/bin spicedb \
  && rm /tmp/spicedb.tgz \
  && spicedb version
ARG ZED_VERSION=1.2.1
ARG ZED_SHA256_AMD64=600dbe497ddabb26372aeb69b7a15ff8624a41925f1e47146177132635f4b752
ARG ZED_SHA256_ARM64=01a592fa465149a7c55e63bb8d456dfe072d124f12e9b34cdf76a931dda4ceb6
RUN case "$TARGETARCH" in \
       amd64) sha256="$ZED_SHA256_AMD64" ;; \
       arm64) sha256="$ZED_SHA256_ARM64" ;; \
       *) echo "zed has no build here for '$TARGETARCH'"; exit 1 ;; \
     esac \
  && curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location \
    "https://github.com/authzed/zed/releases/download/v${ZED_VERSION}/zed_${ZED_VERSION}_linux_${TARGETARCH}_gnu.tar.gz" \
    --output /tmp/zed.tgz \
  && echo "${sha256}  /tmp/zed.tgz" | sha256sum --check --quiet - \
  && tar --extract --gzip --file /tmp/zed.tgz --directory /usr/local/bin zed \
  && rm /tmp/zed.tgz \
  && zed version

ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
COPY --from=playwright-version /playwright-version /tmp/playwright-version
RUN --mount=type=cache,target=/root/.npm \
  version="$(cat /tmp/playwright-version)" \
  && rm /tmp/playwright-version \
  && probe="$(mktemp -d)" \
  && chmod 0755 "$probe" \
  && npm install --prefix "$probe" --no-save --no-audit --no-fund \
    "playwright-core@${version}" \
  && "$probe/node_modules/.bin/playwright-core" install --with-deps --only-shell chromium \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/* \
  && chown -R 1000:1000 "$PLAYWRIGHT_BROWSERS_PATH" \
  && chmod -R go-w "$PLAYWRIGHT_BROWSERS_PATH" \
  && home="$(mktemp -d)" \
  && chown 1000:1000 "$home" \
  && setpriv --reuid 1000 --regid 1000 --clear-groups env HOME="$home" \
    node --input-type=module --eval ' \
      const { chromium } = await import(process.argv[1]); \
      const browser = await chromium.launch(); \
      const page = await browser.newPage(); \
      await page.setContent("<p>rendered</p>"); \
      await page.screenshot(); \
      const text = await page.textContent("p"); \
      await browser.close(); \
      if (text !== "rendered") throw new Error(`the page read back ${text}`); \
    ' "$probe/node_modules/playwright-core/index.mjs" \
  && rm -rf "$home" "$probe"
USER 1000:1000

ARG TRACK_RECORD_VERSION
COPY --from=track-record /go/bin/track-record /usr/local/bin/track-record
RUN version="$(track-record --version)" \
  && if [ "$version" != "track-record v${TRACK_RECORD_VERSION}" ]; then \
       echo "the image ships $version, and this file names Track Record ${TRACK_RECORD_VERSION}"; \
       exit 1; \
     fi

RUN --mount=type=bind,source=.claude/settings.json,target=/tmp/practices.json \
  node -e ' \
    const settings = require("/tmp/practices.json"); \
    for (const market of Object.values(settings.extraKnownMarketplaces ?? {})) \
      console.log(`marketplace ${market.source.repo}`); \
    for (const [id, enabled] of Object.entries(settings.enabledPlugins ?? {})) \
      if (enabled === true) console.log(`plugin ${id}`); \
  ' > /tmp/practices.txt \
  && while read -r kind name; do \
       case "$kind" in \
       marketplace) claude plugin marketplace add "$name" || exit 1 ;; \
       plugin) claude plugin install "$name" || exit 1 ;; \
       esac; \
     done < /tmp/practices.txt \
  && rm /tmp/practices.txt

FROM worker-base AS core-suites
COPY --from=core --chown=1000:1000 /core /opt/chuggy/lib/chuggy/core-suites
RUN cd /opt/chuggy/lib/chuggy/core-suites \
  && /opt/chuggy/bin/node --test --test-reporter=dot ./*.test.mjs \
  && touch /workspace/core-suites-clean

FROM worker AS roster
USER 0:0
RUN apt-get update \
  && apt-get install --yes --no-install-recommends postgresql-17 \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*
COPY --chown=1000:1000 . /workspace/tree
RUN --mount=type=tmpfs,target=/tmp/postgres-memory \
  install --directory --owner 1000 --group 1000 --mode 0700 /tmp/postgres-memory/data \
  && HOME="$(getent passwd 1000 | cut -d: -f6)" \
    exec setpriv --reuid 1000 --regid 1000 --clear-groups /bin/sh -c ' \
  cd /workspace/tree \
  && export PATH="/usr/lib/postgresql/17/bin:$PATH" \
  && initdb --pgdata /tmp/postgres-memory/data --auth trust --username postgres \
    --encoding UTF8 --locale C >/dev/null \
  && pg_ctl --pgdata /tmp/postgres-memory/data --log /tmp/postgres.log \
    --options "-k /tmp -c fsync=off -c synchronous_commit=off -c full_page_writes=off" \
    --wait start \
  && git init --quiet --initial-branch main \
  && git -c user.name=roster -c user.email=roster@chuggy.invalid add --all \
  && git -c user.name=roster -c user.email=roster@chuggy.invalid commit --quiet \
    --message "the tree this image is held to" \
  && npm ci \
  && CHUG_CI_FULL=1 \
    VITEST_MAX_WORKERS=4 \
    CHUG_PG_URL=postgres://postgres@127.0.0.1:5432/postgres \
    ./.chug/tasks/ci.sh \
  && touch /workspace/roster-clean \
  || { tail -n 50 /tmp/postgres.log; exit 1; }'

FROM worker
RUN --mount=type=bind,from=core-suites,source=/workspace/core-suites-clean,target=/tmp/core-suites-clean \
    --mount=type=bind,from=roster,source=/workspace/roster-clean,target=/tmp/roster-clean \
  true
