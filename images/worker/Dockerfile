# The zod the image installs as the agent SDK's peer. It is declared before any
# stage because two of them read it: the `core` stage holds it to the core's
# lock and the `runtime` stage installs it.
ARG ZOD_VERSION=4.6.7

# The Track Record the image ships, declared here for the same reason: the
# `track-record` stage builds it and the `worker` stage holds the binary to it.
ARG TRACK_RECORD_VERSION=0.2.1

# EVERY TARGET BUILDS FOR linux/amd64 AND linux/arm64, so that a runner on an
# arm64 host runs the image natively, and the runtime a pool mounts beside a
# job's image can be the image's own architecture. Each `FROM` names a
# multi-architecture index, so a stage takes the variant of the platform it is
# built for. What this file names for one architecture is selected by
# BuildKit's `TARGETARCH` and pinned for each, and a stage refuses an
# architecture it has no build of.

# The base every stage builds from. The image one attempt runs in is built by
# the fabric, in a pod whose only way out of the cluster is public HTTPS on
# 443.
#
# THAT IS WHY THE BASE IS NOT THE SLIM ONE, AND WHY THE SOURCES ARE REWRITTEN.
# Debian's apt fetches over port 80, which that pod cannot reach — the packages
# below resolve and then fail to connect. Fetching them over 443 instead needs a
# CA store to verify the server with, and the slim base has none at all: no
# ca-certificates package, no /etc/ssl/certs. So the base is the one that ships
# it, and the sources are moved to HTTPS before anything is fetched. Disabling
# apt's peer verification would have kept the slim base and traded the transport
# away for it, which is a weakening nothing here needs.
#
# THE BASE IS TRIXIE BECAUSE THE MODEL GATE NEEDS ITS LIBC. `quint test` and
# `quint run` execute through the Rust evaluator quint fetches on first use, a
# binary linked against a glibc newer than bookworm's: on bookworm every model
# suite ends in QNT516 and `check-model` cannot run, which is not a pass, so no
# ticket touching the model could ever pass evaluation here.
#
# The digest is the multi-architecture index's, read on 2026-09-17 with
#   docker buildx imagetools inspect node:26.7.0-trixie
FROM node:26.7.0-trixie@sha256:40fd8249a701dab7431d15074ac4cf4f1c18eecd713807599cd76a7a6caad48b AS base

# The node chuggy's runtime runs the core on: Node 24, an LTS release, and not
# the base's. Node 26 also needs libatomic.so.1, which debian:trixie-slim,
# ubuntu:24.04 and even buildpack-deps:trixie-scm do not ship, so chuggy's node
# would not load in any of them.
# The official image's node is nodejs.org's own build, which that image's
# build verifies against the release's signed checksums, so it is taken from
# the image by digest rather than fetched and verified a second time here.
#
# The digest is the multi-architecture index's, read on 2026-10-15 with
#   docker buildx imagetools inspect node:24.22.0-trixie-slim
FROM node:24.22.0-trixie-slim@sha256:7f486cabe892bff8fef04c0f7da8dba84a560be3e4e2740b7a86afc57ebec315 AS runtime-node

# Track Record's client, installed by `go install` at its module's tag, whose
# content the Go checksum database holds to what every install of that tag
# gets. It is built without cgo, so the binary links against no library; it
# runs the `git` and `sh` it finds on PATH, and trusts the image's CA store.
#
# The digest is the multi-architecture index's, read on 2026-10-15 with
#   docker buildx imagetools inspect golang:1.27.2-trixie
FROM golang:1.27.2-trixie@sha256:47667934874913a449b96faa7ef4777fa285d9ec29126ee80ed61c45b7cccf0e AS track-record
ARG TRACK_RECORD_VERSION
RUN CGO_ENABLED=0 go install -trimpath \
    "github.com/kasofsk/track-record/cmd/track-record@v${TRACK_RECORD_VERSION}"

# The Playwright the tree's lock names, read in a stage of its own so that the
# browser the `worker` stage installs for it is fetched again only when that
# version moves, rather than whenever the lock does.
FROM base AS playwright-version
RUN --mount=type=bind,source=package-lock.json,target=/tmp/package-lock.json \
  node -e ' \
    const lock = require("/tmp/package-lock.json"); \
    const version = lock.packages?.["node_modules/playwright-core"]?.version; \
    if (typeof version !== "string") throw new Error("the lock names no playwright-core"); \
    console.log(version); \
  ' > /playwright-version

# The pins' lag behind npm, read by `.chug/tasks/check-agent-lag.sh` from this
# file. The runtime stage binds this stage's verdict, so a build of the
# runtime, or of an image built on it, refuses the Claude Code or Codex this
# file pins past that gate's cap; a pin a build overrides with `--build-arg` is
# not read. The stage is keyed on this file, the gate and the newest versions
# npm names a bump reaching: it copies the two files, and adds the documents
# naming those versions, which nothing reads, so that it runs again when any of
# them moves. The count also reads each package's releases, so a cached verdict
# holds only while neither publishes a release older than its newest. The gate
# finds the root through git, so the copy is made a repository.
FROM base AS agent-lag
ADD https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk/latest /tmp/agent-lag/claude-agent-sdk.json
ADD https://registry.npmjs.org/@openai/codex/latest /tmp/agent-lag/codex.json
COPY images/worker/Dockerfile /tree/images/worker/Dockerfile
COPY .chug/tasks/check-agent-lag.sh /tree/.chug/tasks/check-agent-lag.sh
RUN cd /tree \
  && git init --quiet \
  && ./.chug/tasks/check-agent-lag.sh \
  && touch /agent-lag-clean

# The worker core: kasofsk/chuggy-common at the commit `core.json` pins, which
# `core.sh` fetches and refuses unless that commit is on the core's main. Only
# what the later stages copy leaves this one: the core's tree, for its suites;
# its shipped set, which is `package.json`'s `files` read off that tree rather
# than listed here, less the `check.sh` a job starts the core through, which is
# kept apart to sit at the runtime's root; and the contract release its lock
# names.
#
# THE CONTRACT IS THE ONE THE CORE WAS TESTED WITH. The lock names a release by
# the URL of its asset and the digest of its bytes, and the asset is refused
# unless its bytes are those. `ZOD_VERSION` is held to the lock for the same
# reason: it is the zod the contract's schemas and the tool shapes run under in
# a pod, and the lock's is the one they ran under in every suite of the core.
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

# CHUGGY'S RUNTIME: the tree a job's container mounts read-only at `/opt/chuggy`
# whatever image the job names, and the image every stage below is built on
# but `chat`, which copies the tree.
#
#   bin/node      the `runtime-node` stage's node, which runs the core
#   bin/claude    the Claude Code the core and a session's SDK both run
#   bin/codex     a link to the Codex the core runs, in `lib/codex/`
#   bin/tini      the init `check.sh` starts the core under, which reaps what
#                 a job orphans, and the one a chat container starts the
#                 supervisor under, as root:
#                 `bin/tini -s -- bin/node lib/chuggy/chatSupervisor.mjs`,
#                 holding CHOWN, DAC_OVERRIDE, FOWNER, FSETID, SETUID, SETGID
#                 and SETPCAP and no other capability, with no new privileges
#   lib/chuggy/   the shipped core, its entry both as `worker.mjs`, the name a
#                 job starts it by, and as `entrypoint.mjs`, the name its own
#                 modules start a chat session by and import it by, and the
#                 packages it imports in a `node_modules` of its own
#   lib/codex/    Codex's platform package, as below
#   path/chuggy   a link to the core's `chuggy` command, its package's `bin`,
#                 and nothing else in `path/`
#   share/        the base's CA bundle, `ca-certificates.crt`, for Codex
#   check.sh      what a job's container runs first, in the job's own image
#
# The core finds `bin/` from where it sits, and nothing puts it on PATH. The
# `worker-base` and `chat` stages put `path/` there instead, last, so a chat
# session's shell, which is handed the supervisor's PATH, finds `chuggy` and
# runs it on the image's own node.
#
# A SITE COPIES THE TREE OUT OF THIS IMAGE with this image's `cp`, as the user a
# job runs as. So `/opt/chuggy` is a directory and not a link, and every file in
# it is one that user can read; the last probe below makes that copy and runs
# the check from it.
#
# CLAUDE CODE IS THE SDK'S OWN. The Agent SDK spawns the binary shipped inside
# it as its platform package, `@anthropic-ai/claude-agent-sdk-linux-x64` or
# `-linux-arm64`, and `bin/claude` is a link to that file, so a job and a
# session run one Claude Code. `CLAUDE_CODE_VERSION` names it, and the build
# fails unless that binary reports it; `just bump-claude-code` moves it with
# `AGENT_SDK_VERSION`. The SDK's `zod` peer is pinned beside it: `sdkProbe.mjs`
# reads the SDK's own declared range and fails the build where the pin no
# longer satisfies it. The pin is declared at the top of this file, where the
# `core` stage holds it to the core's lock.
#
# CODEX IS ITS PLATFORM PACKAGE, LESS ITS VOICE. npm's `codex` is a node script
# that finds its platform package and spawns the binary in it, and that binary
# finds the rest of the package from where it really sits, through the
# package's own `codex-package.json`: the host it runs commands through,
# `bin/codex-code-mode-host`, beside it, and its bubblewrap and ripgrep in the
# directories that file names. So `lib/codex/` is the package's directory for
# this architecture as the package lays it out, and `bin/codex` is a link into
# it. Left out is the voice host and the GStreamer beside it, which Codex runs
# only for a realtime voice conversation, which `exec` never holds, and which
# alone in the package need `libresolv.so.2`, a library nothing else in the
# tree does. Tini is its release's static build.
#
# NO LIBRARY IS SHIPPED; THE JOB'S IMAGE PROVIDES THEM. Chuggy's node names no
# directory of its own to find a library in, so one shipped here would be found
# only through a variable every process it starts inherits; and the base's
# libstdc++ asks for a newer glibc than node does, which would raise the floor
# stated below.
FROM base AS runtime
ARG TARGETARCH
ARG CLAUDE_CODE_VERSION=2.1.346
ARG CODEX_VERSION=0.177.4
ARG AGENT_SDK_VERSION=0.3.346
ARG TINI_VERSION=0.19.0
ARG TINI_SHA256_AMD64=c5b0666b4cb676901f90dfcb37106783c5fe2077b04590973b885950611b30ee
ARG TINI_SHA256_ARM64=eae1d3aa50c48fb23b8cbdf4e369d0910dfc538566bfd09df89a774aa84a48b9
ARG ZOD_VERSION

# The packages the core imports, installed as one tree, so that npm keeps a
# single `zod` for the SDK, the contract and the core alike. The contract is the
# release the core's lock names. Here and below, npm's cache is a cache mount,
# so the tarballs it fetches stay out of the image.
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

# The platform package npm's `codex` names as its optional dependency, of which
# this architecture's directory is kept whole but for its voice.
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

# What the core needs, read off the tree rather than off this file. Each import
# runs from the directory the core's modules live in, because what finds a
# package is the `node_modules` walk up from there. The contract installed is the
# package the core was tested with, so its version is held to the one
# `core.json` names, and the tree to sitting where that contract starts a job
# from.
#
# Both probes resolve the runtime through `session.mjs`'s own `sessionSdk`, so
# what they prove is the resolution a turn will make. `sdkProbe.mjs` holds the
# installed `zod` to the range the SDK declares for its peer; `toolProbe.mjs`
# then lists the whole chuggy server over the runtime's own transport, because a
# shape the runtime cannot render to JSON schema makes the entire listing throw
# while the server still reports itself connected — every tool silently absent,
# and the session told they do not exist. What that probe asks is
# `toolListing.mjs`, which a suite drives against a stub server, so the gate
# itself is tested. `contractProbe.mjs` imports every entry of the installed
# contract and holds it to the scripts' own `zod`. Each argues itself in its own
# header, and every probe's files are removed once the probes have run, because
# a build's verdict is not something a pod needs.
#
# THEN EACH ENTRY IS IMPORTED, AS A POD OR A CHAT CONTAINER IMPORTS IT, from
# what is left: the worker's and the chat supervisor's. Loading one starts
# nothing, so a module it reaches that `files` did not ship, or by a name this
# tree does not ship it under, fails the build here rather than the first pod.
# Last, what `coreRuntime.mjs` derives from where the core sits is held to be
# in this tree and readable, what the core runs of it to be executable, each
# agent to report the version this file names, and the host Codex runs commands
# through to run from beside the binary `bin/codex` resolves to.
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

# WHAT A JOB'S IMAGE MUST PROVIDE IS READ OFF THE TREE, AND STATED HERE ONCE
# FOR EACH ARCHITECTURE: every library an ELF the tree ships needs, and for
# each family of symbol versions those ELFs reference the highest one, which is
# the oldest that family's library in the image may be. Only an ELF's version
# references are read, since its version definitions are what it provides
# rather than what it needs. The build fails unless the two are exactly these,
# so a bump that changes either changes this file. Each architecture has its
# own, because its loader and its libraries' symbol versions are its own. An
# image that lacks one of the libraries, or holds one older than its floor, is
# one where chuggy's node or claude cannot load, which `check.sh` reports with
# the status of `ImageLibcUnsupported`. `bin/claude` is held to be a native
# binary, which a link to anything else would not be, and every ELF to be of
# the architecture being built: on a host that runs another architecture
# through binfmt, such as a Mac with Rosetta, a binary of the wrong one would
# pass every probe that runs it.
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

# THE TREE IS COPIED AS A SITE COPIES IT, and the check passes both in place and
# in the copy. A site hands the check a workspace, which here is a temporary
# directory.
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

# The bind is what makes the runtime refuse to finish without the `agent-lag`
# stage's verdict, and it leaves nothing behind.
RUN --mount=type=bind,from=agent-lag,source=/agent-lag-clean,target=/tmp/agent-lag-clean \
  true

# What the `worker` stage and the core suites build on: chuggy's runtime, and
# the tools a tree is worked on with.
#
# THE IMAGE'S `claude` IS THE RUNTIME'S, linked onto PATH by name rather than by
# putting the runtime's `bin/` there, which would shadow the image's own node.
# The practices the `worker` stage installs through it, and `check-roster` lists
# through it, are then installed and listed by the Claude Code that loads them.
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

# The users a chat session runs as, and the `chuggy` its shell finds on PATH,
# which `chat-sessions.sh` makes and proves, and whose header says why.
RUN --mount=type=bind,source=images/worker/chat-sessions.sh,target=/tmp/worker/chat-sessions.sh \
  sh /tmp/worker/chat-sessions.sh

USER 1000:1000
WORKDIR /workspace
ENTRYPOINT ["/opt/chuggy/bin/node", "/opt/chuggy/lib/chuggy/worker.mjs"]

# The runtime a chat image ships: the `runtime` stage's less its Codex, which
# only a job runs and no session does.
FROM runtime AS chat-runtime
USER 0:0
RUN rm -r /opt/chuggy/lib/codex /opt/chuggy/bin/codex

# THE IMAGE A CHAT HOST STARTS ITS SESSIONS' CONTAINER FROM, where a site names
# it one: the `chat-runtime` stage's tree, the session users, and git and a
# shell's few tools, on the slim base, with none of what a tree of chuggy's own
# is worked on with.
# The host names the command and the user it runs, so the image names neither.
#
# THE RUNTIME'S LIBRARIES ARE THE BASE'S OWN, which the check holds as it does
# in the `runtime` stage: the slim base ships the libstdc++ apt itself needs.
# The check is handed a home, since the base names none for the user it runs
# as, and a session is handed its own.
#
# THE IMAGE'S `node` IS THE RUNTIME'S, linked onto PATH by name as the
# `worker-base` stage links `claude`, since the base ships none and the
# `chuggy` a session's shell runs starts under the `node` it finds there.
#
# THE PACKAGES ARE FETCHED OVER HTTPS AGAINST THE `base` STAGE'S CA STORE. The
# slim base has none and the build's pod reaches nothing on port 80, as the
# `base` stage's comment says, so apt is handed the other stage's bundle until
# the image's own `ca-certificates` is installed.
#
# The digest is the multi-architecture index's, read on 2026-11-16 with
#   docker buildx imagetools inspect debian:trixie-slim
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

# The image this tree's own tickets run on.
FROM worker-base AS worker

# THE IMAGE SHIPS THE KETO `check-keto` STARTS. A pod has no docker and nothing
# hands its gates an authority, so `.chug/tasks/_keto.sh` starts the `keto` on
# PATH from the checkout's own model. The sqlite build of the release is the one
# that runs, because `dsn: memory` in `.chug/tasks/keto/keto.yml` is an
# in-memory sqlite, and the release's own container image carries a binary
# linked against musl. The release names its amd64 build `64bit`.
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

# THE IMAGE SHIPS SPICEDB AND ZED, for a gate to validate the checkout's own
# schema with `zed` and a suite to start its authority with `spicedb`. A pod
# has no docker and nothing hands its gates a server, so both come from PATH.
# Nothing in the tree calls either yet: a ticket runs in the image pinned when
# it was released, so the image ships them before anything calls them. Each
# binary sits at its archive's root. The `spicedb` builds are static; the
# `zed` ones are the `_gnu` builds, because its `_musl` binaries are linked
# against musl's loader, which this base lacks.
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

# THE IMAGE SHIPS THE BROWSER THE TREE'S PLAYWRIGHT LAUNCHES, so that a
# ticket's agent looks at a console change rendered without installing one:
# the headless shell of the Chromium the lock's `playwright-core` names, and
# the libraries it loads. The directory is the image's user's, so a ticket that
# moves Playwright can install the build its lock then names in its place, and
# no other user can write it. The build fails unless the image's user renders a
# page with it.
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

# THE IMAGE SHIPS TRACK RECORD'S CLIENT, which reuses a pass on record rather
# than running a command again. The build fails unless the image's user runs it
# and it reports the version this file names.
ARG TRACK_RECORD_VERSION
COPY --from=track-record /go/bin/track-record /usr/local/bin/track-record
RUN version="$(track-record --version)" \
  && if [ "$version" != "track-record v${TRACK_RECORD_VERSION}" ]; then \
       echo "the image ships $version, and this file names Track Record ${TRACK_RECORD_VERSION}"; \
       exit 1; \
     fi

# THE PRACTICES THE TREE DECLARES ARE INSTALLED FOR THE IMAGE'S USER. An agent
# here is told to invoke them by name, and `check-roster` refuses a tree whose
# roster does not resolve, so the roster is read off the tree's own
# `.claude/settings.json` rather than listed a second time here. What is
# pinned is the roster, not its content: CLAUDE.md states that a practice's
# content is versioned outside this tree and moves without a commit here, and
# the marketplace is fetched as a developer's machine fetches it. The listing
# goes through a file so that a listing which fails is its own failure, rather
# than a loop that read nothing and installed nothing.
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

# THE CORE'S SUITES RUN ON THE RUNTIME'S NODE, against the contract and the zod
# the runtime installed. The core's own gates run them on whatever Node its
# developers have, and nothing else would run them on the one a pod has. They
# sit inside the runtime's `lib/chuggy/` so that they resolve their packages by
# the walk the pod's modules resolve theirs by. Like the roster stage below,
# this is a stage and not an image, and the image binds its verdict.
FROM worker-base AS core-suites
COPY --from=core --chown=1000:1000 /core /opt/chuggy/lib/chuggy/core-suites
RUN cd /opt/chuggy/lib/chuggy/core-suites \
  && /opt/chuggy/bin/node --test --test-reporter=dot ./*.test.mjs \
  && touch /workspace/core-suites-clean

# THE BUILD REFUSES AN IMAGE THAT CANNOT RUN THE GATES. Every attempt's Check
# evaluation runs `.chug/tasks/ci.sh` inside this image, and the image a ticket
# runs on is pinned at its release: a gate that cannot run here exits 2 on
# every cycle of every ticket its cone touches, and nothing the ticket does can
# move it. So this stage stages the tree the image was built from, installs it
# and runs the whole roster, and the final stage binds this stage's verdict,
# which is what makes the build depend on it. Nothing installed here ships: it
# is a stage FROM the image, not the image.
#
# WHAT THIS PROVES IS THE IMAGE, NOT THE POD. A build has no sidecars, so the
# PostgreSQL the server gates are given is the stage's own: Debian's, started
# as the image's own user and named by the URL `_postgres.sh` accepts in place
# of a container. Its data directory is a tmpfs and it neither syncs nor writes
# full pages, since a run's scratch is all a crash would lose. In a pod it is
# the site's, which names it to the gates as `CHUG_PG_URL` in its own
# environment. Keto is handed to the gates in neither place: `_keto.sh` finds
# no docker and starts the `keto` the image ships, here as it does in a pod.
#
# THE STEP STARTS AS ROOT AND RUNS AS THE IMAGE'S USER. Some builders mount the
# tmpfs as root's at 0755, the rig's among them, where docker's is open to all,
# so the data directory is made in it as root and handed to the user, which
# runs the rest with its own home.
#
# THE POSTGRESQL LOG IS PRINTED ON THE WAY OUT. A server that does not come up
# ends the stage with only the gate's could-not-run line.
#
# THE SERVER IS INITIALISED IN UTF-8 BY NAME. A build has no locale in its
# environment, so `initdb` left to itself makes an SQL_ASCII cluster, under
# which a character pattern such as `[[:cntrl:]]` reads the bytes of a
# multibyte character one at a time, and a constraint the schema states goes
# red on text the sidecar's server accepts.
#
# THE TREE IS COMMITTED BEFORE THE ROSTER RUNS. `.dockerignore` keeps `.git`
# out of the context and every gate reads git, so the stage makes a repository
# of what it was handed; a full run needs no base.
#
# THE CONSOLE SUITE IS TOLD HOW MANY WORKERS TO START. A build step sees every
# core of the node it runs on and nothing of the allowance the builder meters
# it by, so the suite's runner starts a worker a core and they share a
# fraction of that. A test that watches text arrive at a pace then gets too
# few turns to see it paced, and fails on a tree that passes anywhere else.
# Nothing in the step can read the allowance, so the count is stated.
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

# The default image is the worker stage and nothing the stages FROM it added.
# The binds are what make the build refuse to finish without the core suites'
# verdict and the roster's, and they leave nothing behind, because a build's
# verdict is not something a pod needs.
FROM worker
RUN --mount=type=bind,from=core-suites,source=/workspace/core-suites-clean,target=/tmp/core-suites-clean \
    --mount=type=bind,from=roster,source=/workspace/roster-clean,target=/tmp/roster-clean \
  true
