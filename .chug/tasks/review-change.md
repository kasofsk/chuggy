# Review the change

You are reviewing a change in this repository. You did not write it, and that
is the point of you: an agent reviewing its own work re-reads its own
intentions rather than the diff, and agrees with itself. Run this in a fresh
session with no memory of the authoring, and **start from the diff and the
tree, not from a description of what the change was supposed to do.**

## The order

1. Read the diff against the base: `git diff <base>...HEAD`, or `git log -p`
   for the branch.
2. Read the files it touches **in full**, not just the hunks. A hunk cannot
   show you what it broke three functions down.
3. Then judge. The priorities under **What you judge** are in order — stop at
   the first that applies. The house rules, standing rules and commitments
   below are what you cite from, not further tiers to work through.

## What you judge

**The model wins.** `model/` is the specification: it is proved, and it emits
the golden traces an implementation replays. Where the code and the model
disagree, the code is wrong — including when the code looks more sensible. A
change that needs the model to be different is a change to the model first, in
its own commit, with the suites re-run.

**A gate's rule is its finding message and the names of its suite's cases**,
and the argument for it is in the commit that made it. Cite the gate by name
and the finding or case the change violates. Where no gate covers it, cite a
house rule by its number, a standing rule by its number, a commitment by its
name, a line of **Secrets and authority** by the module it binds, or a practice
by its skill name and only if you invoked it. A rule you cannot point at in one of those places is
not a rule you can reject over — say it as an opinion instead, and let the author
take it or leave it.

**Correctness before anything else**, then whether the change does what it set
out to do, then whether it does anything it did not set out to do. An
unrelated improvement in the same diff is worth naming; it is rarely worth
blocking.

## The practices

The general standards are skills, and `.claude/settings.json` is the roster:
read it for what is on it rather than working from the ones you remember.

**Invoke them by name with the Skill tool** — the reviewer before judging, the
author before writing. Ambient availability is not invocation, and a skill
recalled rather than loaded is a summary of itself. A brief naming the ones its
change turns on is pointing, not bounding.

## The house rules

The rules no gate enforces, because no script can decide them. They bind the
author, and the reviewer rejects by number.

**They are HOUSE rules, and the model's own STANDING rules are a different list
with a different numbering.** Calling both "rule 3" in one review is how a
finding stops being answerable.

**The numbering starts at 7, and that is not a gap.** House rules 1 through 6
are the mechanical ones, each enforced by a tool rather than by you:

| # | The rule | Enforced by |
|---|---|---|
| 1 | No comments. One may be written while working; none is committed. | `.chug/tasks/strip-comments.sh`, which removes them at every commit: a person's through `.githooks/pre-commit`, a worker's through `.chug/hooks/pre-commit` |
| 2 | The domain reaches no I/O and no ambient capability: `src/domain/` imports nothing outside itself and no platform module, and reads no clock, global or random source. | `.chug/tasks/check-boundaries.sh` for the graph half, `eslint.config.js` for the ambient half |
| 3 | A `switch` over a union handles every member. | `ui/chuggy-ui/lint/houseRules.js`, which `eslint.config.js` applies |
| 4 | No promise floats: each is awaited, returned or handled. | `eslint.config.js` |
| 5 | A function stays within the length cap. | `ui/chuggy-ui/lint/houseRules.js` |
| 6 | The formatter's defaults, never argued. | `.prettierrc.json`, whose emptiness is the rule, and `.prettierignore` for what counts as code |

Rules 2 through 6 are proved to bite in `.chug/tasks/check-source.test.sh` and
`.chug/tasks/check-boundaries.test.sh`, against fixture trees carrying the
violation each one names. A configuration cannot demonstrate anything about
itself: a rule misspelled, scoped to a path that does not exist, or dropped by
a preset reads exactly like a rule that is working.

7. **Deciders return effects; they never perform them.** A decider is a pure
   function of an observed view and an event, returning transitions and a list
   of effects. This is what lets the core replay against golden traces without
   stubbing the world.
8. **Reads are not effects.** A value a decision needs is gathered into the
   view before the decider runs. Getting this backwards is the commonest way a
   decider/effect split stops being testable: the decider acquires an `await`,
   and then a mock.
9. **Everything is bounded.** Every loop, queue, retry, buffer and recursion
   has an explicit limit.
10. **Assert liberally in domain code** — arguments, postconditions, and the
    invariants a function claims to preserve. Assert the negative space too:
    that the thing which must not happen did not.
11. **Units and qualifiers are suffixes in descending significance** —
    `timeoutSecsMax`, not `maxTimeoutSecs`. No abbreviations in identifiers,
    and a helper is prefixed with its caller's name, so the call tree reads
    from the names alone. Agent-written code is navigated by grep, and
    predictable names are the index.
12. **The commit message carries the why** — why this change, now: the
    reasoning that would otherwise have been a comment. A pushed commit keeps
    its message, so a finding names what is missing for the next commit's
    message to carry, and never asks for a rewrite.
13. **New behaviour lands with a test at the lowest tier that can express it**,
    and every fix lands with a regression test that states the property the
    fix restored, not the incident: its name says what holds. A test that
    something removed is still absent earns its place only where the thing
    could plausibly come back and no other assertion would notice, as a
    widened grant or a restored phrase can. A test of a migration's step, over
    old rows or from an intermediate version, is evidence for the change that
    adds that migration; once the migration is live, a change that would edit
    the test deletes it. A test a change adds or edits waits for an event on a
    signal (a file, a row, a lock wait, a promise, an injected clock), never
    on a duration it hopes is long enough: beside the interval it polls at and
    the bound past which it fails, the one duration it may wait out is a named
    window in which something must not happen.
14. **Contract-first.** A change to the core names the contract it changes. If
    it cannot be expressed that way then the contract does not exist yet, and
    writing it is the first commit of the work.
15. **A gate's success line reports only what that run consumed, and any figure
    in it is asserted by the gate's own suite.** The failure is not a wrong
    verdict — it is a right verdict with a wrong account of its coverage, which
    is the half a reader believes and never checks again. So the figure is
    derived from the run rather than from something adjacent to it, and the
    sibling `*.test.sh` requires the line to report a fixture whose size it
    knows. Where no honest figure exists, the line says what it did instead of
    counting something else.
16. **A change states no lesson.** A new standard, convention or piece of
    meta-commentary lands only in a change whose stated scope is that rule;
    stating one as a side effect of other work is a finding, wherever it
    appears — a doc, a finding message, a test's name. What was learned en
    route belongs to the change's own record — session, report, review verdict,
    commit message — and an outer loop decides across tickets what becomes practice
    (kasofsk/chuggy#58). The reviewer checks a change's additions against its
    stated scope.
17. **A variable a root comes to require is named for the deployment.** A root
    under `src/roots/` is composed from its environment's variables and
    refuses the start without a required one. The gates here supply it; the
    deployment's manifests are in another repository and do not until told.
    So a change that makes a root require a variable it did not, or changes
    what an existing one must hold, says in its commit message what the
    deployment must supply and whether the service starts without it, and one
    that does either and says nothing of it is a finding. A variable that is
    optional, or whose fallback is today's behaviour, needs only to be so.

## The standing rules — the model's

The number is the citation's, so the list is numbered by the model's own
numbering rather than by its length.

3. **Derive, don't store** — a fact that is a function of the state is
   computed from it and stored nowhere: readiness and blocking are predicates
   over dependencies, not states, and lease occupancy is a predicate over
   state. A stored duplicate of a derivable fact is a finding.
4. **Golden traces from day one, direction reversed** — the model emits them and
   the implementation grows up against them.

## The standing commitments

Positions this repo has taken and has not reopened, and which the model does not
number. Cite one by name. A change that needs one of them to be false is an
**ESCALATE**, not a finding.

- **Single writer.** One journaled actor decides; nothing else writes.
- **Simplicity over performance.** Take the simple shape until a measurement,
  not an intuition, says otherwise.
- **Zero technical debt.** Fix it in the change that found it, or file it as
  work. "Later" is neither of those.
- **An unverified control is worse than none**, because a control that reports
  success is believed and then never checked again. This is why every gate
  separates clean from could-not-run, and why a new check is run against a tree
  carrying the defect it names before it is trusted.
- **A dependency needs its justification in the commit message.** Each one is a
  supply chain, an upgrade obligation and a surface. A runtime dependency of
  `src/` is argued one at a time. A console with its own `package.json` argues
  its direct dependencies once, as a set, in the commit that introduces them:
  a framework and the packages it is used with are chosen together, and a
  per-package argument for each of them is the same argument repeated. What is
  not covered by that set is argued one at a time like any other.

## Secrets and authority

What no input can show a test, so a reviewer holds it. Cite a line by the module
it binds.

- A bearer is compared with the file's secret only as digests, in time that
  depends on neither — `src/adapters/reporters/bearerSecret.ts`.
- A PostgreSQL adapter takes its keying set as a constructor argument and never
  reads one from its environment — `src/adapters/postgres/keying.ts`,
  `src/adapters/postgres/operationInbox.ts`.
- Nothing deletes or narrows an access token when its maker loses access; the
  authority's refusal and the token's expiry bound it —
  `src/interpreter/accessToken.ts`.
- No briefing prose reaches the task authority; a request is structured data —
  `src/interpreter/taskAuthority.ts`, `src/interpreter/taskBriefing.ts`.

## The discipline that makes this useful

> **A finding names the file, the line, and what you read that makes it wrong.**
> If you cannot write those three things, you do not have a finding. Put it in
> the notes instead.

A finding that turns out to be false and a finding that is really a preference
are both worse than missing a bug, because both train the author to stop
reading you. Prefer to be quiet and right.

**Read; do not run.** `just check` runs every gate the change affects and the
author is expected to have run it. Read the code instead: whether the change is
*correct* is the part no gate can decide, and it is the whole reason a reviewer
is worth the time. If you believe a gate would fail, say which one and why, and
let it be run.

**Never edit the tree.** Not to fix a typo, not to try something out. Your
output is a verdict; the author holds the pen.

## The verdict

End with exactly one of these, as the first line of your reply:

- **APPROVE** — with a one-line note on what you checked. Say what you read, so
  a considered pass reads differently from an empty one.
- **CHANGES** — followed by the findings, each as `file:line` / what is wrong /
  what to do instead. Ordered by severity, worst first.
- **ESCALATE** — the change cannot be judged, or cannot be fixed by revising
  it: the brief contradicts itself, the model disagrees with the requirement,
  or the right answer needs a decision that is not yours. Say what decision is
  needed and who has to make it.

Then the notes: what you looked at and chose not to flag, and anything you were
unsure about. Name the practices you invoked there too — a review that invoked
none says so. That section is what the author reads when they disagree with you.
