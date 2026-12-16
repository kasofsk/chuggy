# chuggy — working notes

A job orchestrator: tickets form a DAG, a single journaled actor drives each through authoring → work → evaluation → completion, and the fabric runs the work and decides nothing.

**This repo is unusual in one way that matters before you read anything else: the formal model leads the implementation.** A Quint model of the machine already exists and is proved; it emits golden traces, and this implementation grows up against them. When the model and the code disagree, the code is wrong.

## Where the knowledge is

**`model/` is the specification.** The written standards that used to sit beside it were removed rather than maintained alongside it, and they have not come back. So the tree states what is true of itself in two places, and both are checkable:

- **`model/`** — the machine, its refinement and its suites. What it proves, it proves; nothing restates a proved property in prose.
- **each gate** — a gate's rule is its finding message and the names of its suite's cases. The rule and its enforcement cannot drift apart, because they are the same files, and the argument for either is in the commit that made it. `.chug/tasks/review-change.md` is the same arrangement for the rules no script can decide: a reviewer is what enforces them, so they are written in the reviewer's own brief.

This file is the entry point: it routes to those two and holds the conventions neither can.

**The general standards are skills rather than pages in this tree.** `.claude/settings.json` enables the `blessed-practices` plugins and is the roster. They are invoked through the Skill tool, so a reviewer cites one by name and an author is given the same file. Their content is versioned outside this tree and can move without a commit here, which is why the places above still carry everything that must be true of *this* tree — a skill states what good code looks like anywhere, never what is true here.

## Checks

```sh
just check          # gates affected by the current change
just check-full     # every gate
```

A fresh clone needs three things once, and none of them can set itself:

```sh
npm ci              # the pinned quint, and the TypeScript toolchain the gates run
just hooks          # git config core.hooksPath .githooks
docker              # running, or CHUG_PG_URL naming a PostgreSQL the server gates may use
```

The pre-commit hook runs the fast subset. It needs that `git config` because git config is not tracked and nothing in a checkout can set it for you; `npm ci` is what turns `check-boundaries` and `check-source` from could-not-run into a verdict, and a could-not-run is not a pass. The hook first strips the comments from every staged file, and without the toolchain refuses the commit, because nothing after it removes one. `ci.sh` runs no gate, and exits 2, while the install is not the one `package-lock.json` names, so anything that moves the lock needs `npm ci` again. A server or a binary is the same kind of precondition: `check-postgres` drives the durable authority against a real PostgreSQL, `check-queries` asks the same server whether every tagged query and row type is true, `check-keto` drives project access against a real Ory Keto and a database beside it, and `check-spicedb` holds the SpiceDB schema to its validation file with `zed`, at the version the worker image pins, then runs its suites against the `spicedb` and `keto` it starts. None can reach a verdict without what it needs, so each says so and exits 2. None is in the hook, and each prints its own remedy. On any kernel but Linux, `check-source` needs docker too: it runs a `*.linux.test.ts` suite in the worker image's node.

`.chug/tasks/ci.sh` and `just check` run only the gates affected since the merge base with `origin/main`, falling back to local `main`. Set `CHUG_CI_BASE` to override that base; an absent or unresolvable base falls back to full coverage. `just check-full` forces every gate through `CHUG_CI_FULL=1`. Changed runs print every skipped gate, and shell gate suites run only when their gate, their suite, a shared shell harness, or another file the suite reads changed.

With `track-record` on PATH (`go install github.com/kasofsk/track-record/cmd/track-record@v<version>`, the version `images/worker/Dockerfile` pins as `TRACK_RECORD_VERSION`) and `TRACK_RECORD_TOKEN_FILE` naming a token, `ci.sh` reuses a pass already on record for the same tree instead of running the gate again, and `just check-full` runs every gate fresh while still recording.

| Variable | What it does | Default |
|---|---|---|
| `CHUG_CI_ALLOW_UNTRACKED` | `1` lets a `ci.sh` run with untracked files end clean | unset |
| `CHUG_CI_BASE` | the ref `ci.sh` selects changed files against | `origin/main`, else `main` |
| `CHUG_CI_FULL` | `1` runs every gate and shell suite, each fresh, as `TRACK_RECORD_FRESH=1` does | unset |
| `CHUG_CI_QUIET` | `1` logs each gate's output instead of streaming it | unset |
| `CHUG_CI_TAIL_LINES` | how much of a red gate's log a quiet run prints, in lines | `40` |
| `CHUG_CI_SHELL_SUITES` | `0` skips the shell-suite stage; the suites set it, so `ci.test.sh` cannot recurse into a real run | `1` |
| `CHUG_CI_SUITE_TIMEOUT_SECS` | the cap on one shell suite, in seconds | `900` |
| `TRACK_RECORD_TOKEN` | a Track Record token, which turns reuse on | unset |
| `TRACK_RECORD_TOKEN_FILE` | a file holding the token; one missing or holding none turns nothing on | unset |
| `TRACK_RECORD_URL` | the store | `https://track-record.chug.gy` |
| `TRACK_RECORD_NAMESPACE` | the store's namespace | `chuggy` |
| `TRACK_RECORD_FRESH` | `1` looks nothing up, and still records each pass | unset |
| `TRACK_RECORD_OFF` | `1` wraps nothing, though a token is set | unset |
| `TRACK_RECORD_KEY` | set by `track-record run`: its leading hex digits seed `check-model`'s randomized runs | unset, and every sweep is afresh |
| `QUINT_HOME` | where quint keeps its evaluator; a `.tar.gz` a killed fetch left there must be deleted by hand | `~/.quint` |
| `NO_COLOR` | exported by `check-conformance`, `check-model` and `check-random`, whose verdicts read their runner's output | always `1` |
| `FORCE_COLOR` | unset by the same gates, so a caller's cannot beat `NO_COLOR` | always unset |
| `NODE_OPTIONS` | `check-source` appends its heap bound, so a caller's flags stay | unset |
| `CHUG_GOLDEN_DIR` | the corpus `check-conformance` replays, exported to its suites | `test/golden` |
| `CHUG_PG_URL` | a PostgreSQL to run against instead of a container; its role must be able to create and drop sibling databases | unset |
| `CHUG_PG_IMAGE` | the image the container starts from | `postgres:18-alpine` |
| `CHUG_PG_PORT` | the host port the container is published on | `55432` |
| `CHUG_PG_READY_SECS` | how long to wait for the server to answer, in seconds | `30` |
| `CHUG_PG_RUN_PID` | the suites' seam: the pid a run's database names carry | the run's own pid |
| `CHUG_PG_WORKERS` | `check-postgres`'s worker count, from 1 through 16 | `4` |
| `CHUG_PG_HELPER_LOG` | set by `.chug/tasks/_gate-fixture.sh`: where the suites' stand-in database helper logs each call | set by the harness |
| `CHUG_KETO_READ_URL` | a Keto read API to run against, starting nothing; requires `CHUG_KETO_WRITE_URL` | unset |
| `CHUG_KETO_WRITE_URL` | the write API beside it | unset |
| `CHUG_KETO_IMAGE` | the image a container is started from | `oryd/keto:v26.2.0` |
| `CHUG_KETO_READ_PORT` | the host port of the read API | `54466` in a container, `24466` for a `keto` on PATH |
| `CHUG_KETO_WRITE_PORT` | the host port of the write API | `54467` in a container, `24467` for a `keto` on PATH |
| `CHUG_KETO_READY_SECS` | how long to wait for the server to answer, in seconds | `30` |
| `CHUG_SPICEDB_PORT` | the loopback port of the SpiceDB `check-spicedb` starts, its writing endpoint | `25051` |
| `CHUG_SPICEDB_READONLY_PORT` | the loopback port of its read-only endpoint | `25052` |
| `CHUG_SPICEDB_READY_SECS` | how long to wait for both to answer, in seconds | `30` |
| `CHUG_TEST_TIMEOUT_MS` | the cap on one test in `check-source`, `check-postgres`, `check-keto` and `check-spicedb`, a whole number of milliseconds above zero | `60000` |
| `CHUG_UNIT_RESULTS` | where `check-source` keeps each unit suite's outcome and log, which `--unit-outcome` replays | unset |
| `CHUG_SAFEQL_DATABASE_URL` | a migrated database `eslint.config.js` checks the adapter's queries against; `check-queries` sets it and `check-source` clears it | unset |
| `CHUG_AGENT_LAG_RELEASES_MAX` | how many releases `check-agent-lag` lets a pin fall behind | `5` |
| `CHUG_AGENT_LAG_REGISTRY` | the registry `check-agent-lag` reads | `https://registry.npmjs.org` |
| `CHUG_AGENT_LAG_TIMEOUT_SECONDS` | the bound on each registry read, in seconds | `60` |
| `CHUG_WALK_SAMPLES` | `check-random`'s runs per instance | `2000` |
| `CHUG_WALK_SEED_BASE` | the sweep's first seed; run seeds count up from it | `1` |
| `CHUG_WALK_SEED` | with `CHUG_WALK_INSTANCE`, reproduces one named run | unset |
| `CHUG_WALK_INSTANCE` | with `CHUG_WALK_SEED`, reproduces one named run | unset |
| `CHUG_WALK_DIR` | where a counterexample is written | a fresh temporary directory |
| `CHUG_RANDOM_TIMEOUT_SECS` | the cap on the walk, a whole number of seconds; an overrun exits 2 | `300` |

Gate scripts live in `.chug/tasks/`, each with a sibling `*.test.sh`. The
slowest by far is `check-model.sh`, which is why it runs last and never in the
hook. A gate exits 0 clean, 1 on a finding, **2 when it could not run** — and 2 is not a pass. Not every gate uses all three: `check-roster` has no finding state, because everything it can detect is the environment. The sequencing lives in `.chug/tasks/ci.sh`; the justfile is a thin wrapper, and the hook calls the scripts directly because `just` may not be installed.

The source tree is layered, with the boundary between layers enforced rather than described: `src/domain/` is pure and reaches nothing outside itself, and each further layer arrives with the slice that fills it and with its own rule in `.dependency-cruiser.cjs`. Those rules are the whole boundary, and `check-boundaries.sh` is what holds the tree to them, over the module graph rather than per file, because the shape that breaks the rule is a helper nobody would call a decider sitting between a decider and the filesystem.

That path is not a placeholder. Chuggy orchestrates this repo, and `.chug/tasks/ci.sh` is, unchanged, the command evaluator of the `checks` stage the `chuggy-development` configuration runs on every ticket, through `.chug/workloads/ci.json`.

## Conventions that bite if you miss them

- **There is no CI but the local gates.** No Actions, no PR checks, no server. `just check` and the hook are the whole of it, which means a gate that is slow or noisy is a gate that gets bypassed — and then it enforces nothing.
- **`--no-verify` bypasses every gate at once, and the strip**, including the ones you were not trying to skip. Legitimate when the alternative is leaving work uncommitted; run `just check` before you push either way.
- **Docs are concise, correct, consistent and extremely minimal.**
- **Comments may be written while working, and none is committed.** `.chug/tasks/strip-comments.sh` removes them at every commit: a person's through the hook, a worker's through its workload's setup.
- **A doc that says a path, gate, command or constant exists is making a factual claim about the tree, and that claim has to be true.** `.chug/tasks/check-paths.sh` resolves the claims it can see, and its suite's cases carry the scope; the rest are the reviewer's.
- **No doc states a quantity a reader has to trust.** `.chug/tasks/check-figures.sh` enforces the ban over Markdown, and its findings and its suite's cases carry the rule — what makes a figure legitimate and what the gate cannot see. Read it there rather than here; a rule with two homes has two versions of itself inside a year.
- **A rule needs a failure it can prevent here.** Before adding one, name the thing that goes wrong in *this* tree if it is absent. A rule adopted because it sounds right is a rule nobody can apply a refutation trigger to.
- **Nothing reviews its own work.** `.chug/tasks/review-change.md` is the reviewer's brief, and it is written to be run in a **fresh session** that did not author the change — an agent handed its own diff re-reads its intentions instead of the code, and agrees with itself. Chuggy runs it as the `review` stage of every ticket, through `.chug/workloads/review.json`; a change landing outside a chuggy ticket has it run by hand, in a fresh session, before it lands. It is also where the standing rules and commitments are written, so **an author is bound by it too** — read it before writing, not only before reviewing.
- **Don't run destructive commands** — deploys, restarts, data resets — without asking first.
