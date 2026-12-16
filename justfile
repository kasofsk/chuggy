# Thin wrappers. `.chug/tasks/ci.sh` is the real logic — the sequencing has one
# definition, and it is the one the platform runs as a job evaluator (the `ci` workload).

[doc("Gates whose dependency cone intersects the current change.")]
check:
    ./.chug/tasks/ci.sh

[doc("Every gate, for periodic coverage.")]
check-full:
    CHUG_CI_FULL=1 ./.chug/tasks/ci.sh

[doc("The worker image's Claude Code and Agent SDK, moved to npm's latest pair.")]
bump-claude-code:
    node --experimental-strip-types scripts/bump-claude-code.ts

# `images/worker/core.sh` names what it refuses.
[doc("The worker image moved to a commit on chuggy-common's main, with the contract release that commit's lock installs.")]
bump-worker-core commit:
    images/worker/core.sh bump {{ quote(commit) }}

# The script's header names what it refuses; `just publish-worker-contract
# --dry-run` packs, and neither releases nor tags. The build system runs it for
# every `main` commit whose `src/contract` differs from the newest release's,
# labelled the minor after the newest `worker-contract-v*` tag; a ticket's job
# never runs it, and a person runs it by hand only where that release did not
# happen.
[doc("The worker contract released on GitHub and its commit tagged.")]
publish-worker-contract *ARGS:
    node --experimental-strip-types scripts/publish-worker-contract.ts {{ ARGS }}

# The script's header names what it refuses.
[doc("The release a runner package's polls are answered with, pinned from its own repository's release downloads.")]
pin-runner-release package version:
    node --experimental-strip-types scripts/pin-runner-release.ts {{ quote(package) }} {{ quote(version) }}

[doc("The gates' own tests, without the sequencer.")]
suites:
    #!/bin/sh
    set -eu
    for s in $(git ls-files '*.test.sh'); do
        echo "--- $s"
        CHUG_CI_SHELL_SUITES=0 sh "$s"
    done

# Not in `ci.sh` and not in the hook: it needs a running rig, an identity that
# may read and mutate one of its projects, and a browser download, none of
# which a gate may assume. It breaks what it drives, too — it terminates the
# API's listener and restarts the API — so it is asked for by name or not at
# all.
#
# THE RUNNER'S EXIT IS NOT THE VERDICT. Playwright exits zero on a run whose
# drills all skipped, so the report it wrote is read back afterwards and a drill
# that did not run is a could-not-run like any other gate's.
[doc("The rig acceptance drills, against a live installation.")]
acceptance *ARGS:
    #!/bin/sh
    set -eu
    missing=""
    for name in CHUG_RIG_CONSOLE_URL CHUG_RIG_API_URL CHUG_RIG_USER \
        CHUG_RIG_PASSWORD CHUG_RIG_TENANT CHUG_RIG_PROJECT CHUG_RIG_SSH; do
        eval "value=\${$name:-}"
        [ -n "$value" ] || missing="$missing $name"
    done
    if [ -n "$missing" ]; then
        echo "acceptance: LINTER ERROR — unset:$missing" >&2
        echo "  Point them at the rig: the console's origin, the API root under" >&2
        echo "  it, an identity holding Read and Mutate on the project, the" >&2
        echo "  tenant and project, and the ssh destination of the cluster." >&2
        echo "  Set CHUG_RIG_EVIDENCE_DIR to collect the screenshots somewhere." >&2
        echo "  Browsers install once: npx playwright install chromium" >&2
        exit 2
    fi
    evidence="${CHUG_RIG_EVIDENCE_DIR:-${TMPDIR:-/tmp}/chuggy-rig-acceptance}"
    CHUG_RIG_EVIDENCE_DIR="$evidence"
    export CHUG_RIG_EVIDENCE_DIR
    rm -f "$evidence/report.json"
    ran=0
    npm run acceptance --workspace test/rig -- {{ ARGS }} || ran=$?
    unreached=0
    node --experimental-strip-types test/rig/verdict.ts \
        "$evidence/report.json" || unreached=$?
    [ "$unreached" -eq 0 ] || exit "$unreached"
    exit "$ran"

# `ui/chuggy-ui/dev/README.md` is the procedure and says which installation it
# reaches and what that installation had to register for it. `just ui-local -d`
# leaves it running.
[doc("The console of a running installation, served from this machine, so a change to it is a reload rather than a release.")]
ui-local *ARGS:
    CHUG_UI_UID="$(id -u)" CHUG_UI_GID="$(id -g)" \
        docker compose -f ui/chuggy-ui/dev/compose.yaml up {{ ARGS }}

[doc("Install the pre-commit hook. A fresh clone needs this once.")]
hooks:
    git config core.hooksPath .githooks
    @echo "hooks installed: core.hooksPath = .githooks"
