export const ticketFtl = `ticket-verdict-passed = Passed
ticket-verdict-failed = Failed
ticket-verdict-starting = Starting
ticket-verdict-running = Running
ticket-verdict-cancelled = Cancelled
ticket-verdict-blocked = Blocked
ticket-verdict-awaiting = Awaiting { -approval }
ticket-verdict-approved = Approved
ticket-verdict-rejected = Rejected
ticket-verdict-killed = Killed
ticket-cycle-current = Current
ticket-value-none = None
ticket-value-unknown = Unknown
ticket-value-default = Default
ticket-cancel = Cancel
ticket-edit = Edit
ticket-duplicate = Duplicate
ticket-take = Take
ticket-return = Return
ticket-copy-link = Copy link
ticket-copy-link-copied = Copied
ticket-cant-be-undone = Can't be undone.
ticket-all-runs = All { -run(form: "plural") }
ticket-waiting = Waiting
ticket-ran-lower = ran
ticket-waited-lower = waited

ticket-field-cost = Cost
ticket-field-run-time = { -run(case: "upper") } time
ticket-field-waited = Waited
ticket-field-tokens = Tokens
ticket-field-model = Model
ticket-field-turns = { -turn(case: "upper", form: "plural") }
ticket-field-api-time = API time
ticket-field-attempts = { -attempt(case: "upper", form: "plural") }

ticket-run-count = { $count ->
    [one] { $count } { -run }
   *[other] { $count } { -run(form: "plural") }
}
ticket-turn-count = { $count ->
    [one] { $count } { -turn }
   *[other] { $count } { -turn(form: "plural") }
}
ticket-file-count = { $count ->
    [one] { $count } file
   *[other] { $count } files
}

ticket-tab-overview = Overview
ticket-tab-runs = { -run(case: "upper", form: "plural") }
ticket-tab-configuration = { -configuration(case: "upper") }
ticket-tab-usage = Usage
ticket-tabs-nav-label = { -ticket(case: "upper") }
ticket-state-announced = { -ticket(case: "upper") } is now { $state }
ticket-header-merged-into = Merged into { $base }
ticket-header-waiting-dispatch = Waiting for { -dispatch }
ticket-header-unfinished = { $count ->
    [one] { $count } unfinished { -dependency }
   *[other] { $count } unfinished { -dependency(form: "plural") }
}
ticket-header-revoked = { $count ->
    [one] { $count } { -revoke(form: "ed") } { -dependency }
   *[other] { $count } { -revoke(form: "ed") } { -dependency(form: "plural") }
}

ticket-cycle-number = { -cycle(case: "upper") } { $cycle }
ticket-stage-number = { -stage(case: "upper") } { $stage }

ticket-page-untitled = { -ticket(case: "upper") }
ticket-page-not-found = No such { -ticket }
ticket-page-no-configuration = No { -configuration }

ticket-dispatch-confirm-title = { -dispatch(case: "upper") } { -ticket } #{ $number }?
ticket-cancel-refused = Cancel refused · { $reason }
ticket-header-menu-label = More actions
ticket-revoke-menu-item = { -revoke(case: "upper") }…
ticket-draft-delete = Delete { -draft }
ticket-draft-delete-menu-item = { ticket-draft-delete }…
ticket-revoke-confirm-title = { -revoke(case: "upper") } this { -ticket }?
ticket-revoke-confirm = { -revoke(case: "upper") } { -ticket }
ticket-draft-delete-confirm-title = Delete this { -draft }?
ticket-revoke-warning = Ends this { -ticket } and blocks its { -dependent(form: "plural") }. { ticket-cant-be-undone }
ticket-actions-request-failed = the request failed
ticket-actions-attempt-cancelled = this attempt was cancelled

ticket-actions-sentence-dispatch = { -dispatch } this { -ticket } from the version the console observed
ticket-actions-sentence-resume-default = continue this { -ticket } from where it was { -escalation }
ticket-actions-sentence-resume-rework = { -rework } this { -ticket } with a fresh { -cycle }
ticket-actions-sentence-revoke = { -revoke } this { -ticket }
ticket-actions-sentence-approve-evaluation = pass this { -evaluator } of this { -ticket }'s { -work-stage }
ticket-actions-sentence-reject = send this { -ticket }'s { -work-stage } back with your note
ticket-actions-sentence-release = { -release } this { -draft } as a { -ticket }

ticket-draft-not-released = Not { -release(form: "ed") }
ticket-draft-untitled = { -draft(case: "upper") }

ticket-overrides-not-saved = Not saved
ticket-overrides-not-saved-because = Not saved · { $reason }
ticket-overrides-save-failed = the save failed
ticket-overrides-invalid = Not saved · these are not { -override(form: "plural") } a { -ticket } may hold
ticket-overrides-saving = Saving…
ticket-overrides-saved = { -override(case: "upper", form: "plural") } saved
ticket-overrides-save = Save { -override(form: "plural") }
ticket-overrides-discard = Discard
ticket-overrides-title = { -override(case: "upper", form: "plural") }

ticket-instructions-show-less = Show less
ticket-instructions-show-all = Show all
ticket-instructions-title = Instructions

ticket-provenance-brief-image-alt = { -brief(case: "upper") } image { $number }
ticket-provenance-overridden = Overridden
ticket-provenance-method = Method
ticket-provenance-policy = Policy
ticket-provenance-digest = Digest
ticket-provenance-canonical-json = Canonical JSON
ticket-provenance-catalog-link = { -catalog(case: "upper") }

ticket-overview-so-far = so far
ticket-overview-properties = Properties
ticket-overview-repository = { -repository(case: "upper") }
ticket-overview-branch = Branch
ticket-overview-branch-target = → { $target }
ticket-overview-filed-by = Filed by
ticket-overview-owner = Owner
ticket-overview-depends-on = Depends on
ticket-overview-configuration = { -configuration(case: "upper") }
ticket-overview-revision = { -revision(case: "upper") } { $revision }
ticket-overview-unreleased-changes = Unreleased changes
ticket-overview-unreleased-count = { $count ->
    [one] { $count } unreleased change
   *[other] { $count } unreleased changes
}
ticket-overview-open-draft = Open { -draft }
ticket-overview-draft-badge = { -draft(case: "upper") }

ticket-steps-in-order = in order
ticket-steps-none-run-yet = None run yet
ticket-steps-heading = Steps
ticket-steps-phase-work = { -work-stage(case: "upper") }
ticket-steps-phase-evaluation = { -evaluation(case: "upper") }
ticket-steps-phase-finalization = { -finalization(case: "upper") }
ticket-steps-not-started = Not started
ticket-steps-not-on-page = Not on this page
ticket-plan-commands = commands
ticket-plan-approval = a person's { -approval }
ticket-plan-evaluator = { -evaluator(case: "upper") } { $key }
ticket-now-watch = Watch
ticket-now-title = { $status } { $step }
ticket-now-prefix = Now: { $doing }
ticket-now-aria-label = Now
ticket-run-time-running = running
ticket-needs-you-aria-label = Needs you
ticket-situation-read-the = Read the { $step }
ticket-term-run = { -run }
ticket-situation-step-work = { -work-stage }
ticket-situation-running-work = { -work-stage(case: "upper") }
ticket-situation-where = { $outcome } in { -cycle } { $cycle }
ticket-situation-step-runners = { -runner(case: "upper", form: "plural") }
ticket-situation-step-repositories = { -repository(case: "upper", form: "plural") }

ticket-awaiting-aria-label = Awaiting { -approval }
ticket-approval-question = { $step } · { -cycle(case: "upper") } { $cycle }
ticket-approval-approvers-developer = Any { -role-developer } of this { -project }
ticket-approval-approvers-admin = Any { -role-admin } of this { -project }
ticket-approval-who = Who answers
ticket-approval-instructions = What to look at
ticket-approval-no-instructions = No instructions given
ticket-approval-work-result = The { -work-stage }'s result
ticket-approval-work-artifacts = Its { -artifact(form: "plural") }
ticket-approval-work-runs = { -cycle(case: "upper") } { $cycle } in its { -run(form: "plural") }
ticket-approval-note-label = Note
ticket-approval-note-placeholder = Optional with an approve
ticket-approval-note-unsendable = A note with a control character cannot be sent
ticket-approval-reject-question = Send this { -work-stage } back?
ticket-approval-feedback-label = Feedback
ticket-approval-feedback-placeholder = What has to change
ticket-approval-approved-by = Approved by
ticket-approval-rejected-by = Rejected by
ticket-approval-waiting = Waiting on a person
ticket-approval-withdrawn = Withdrawn without an answer
ticket-approval-because-destructive = · the plan deletes or replaces
ticket-approval-because-unread = · the changes are unread
ticket-approval-changes = Changes
ticket-approval-changes-none = None
ticket-approval-changes-unread = Unread
ticket-approval-changes-unavailable = Unavailable
ticket-approval-changes-more = { $count } more
ticket-approval-effect-replace = Replace
ticket-approval-effect-delete = Delete
ticket-approval-effect-update = Update
ticket-approval-effect-create = Create
ticket-approval-plan = Plan
ticket-approval-document = Document
ticket-approval-shown-open = Open
ticket-approval-shown-absent = Absent
ticket-approval-withheld-plan = No plan, so no Approve.
ticket-approval-withheld-document = No document, so no Approve.
ticket-approval-withheld-changes = The changes are unread, so no Approve.
ticket-approval-answers-waiting = Waiting

ticket-dispatch-aria-label = { -dispatch(case: "upper") } { -ticket } #{ $number }
ticket-dispatch-offline = Offline: { -dispatch } waits until this tab reconnects

ticket-queue-place = { $position }/{ $total }
ticket-queue-holding = { -finalization(case: "upper", form: "s") } next: #{ $holder } holds { $reference }, { $position } of { $total } in its queue
ticket-queue-waiting = Waiting { $position } of { $total } to { -finalization(form: "base") }: #{ $holder } holds { $reference }
ticket-queue-place-cut = { $position }/{ $total }+
ticket-queue-holding-cut = { -finalization(case: "upper", form: "s") } next: #{ $holder } holds { $reference }, { $position } of at least { $total } in its queue
ticket-queue-waiting-cut = Waiting { $position } of at least { $total } to { -finalization(form: "base") }: #{ $holder } holds { $reference }
ticket-queue-reference-target = { $target } in { $repository }
ticket-queue-reference-default = { $repository }'s default branch

ticket-nothing-has-run = Nothing has run
ticket-run-nav-label = { -run(case: "upper") }
ticket-run-view-summary = Summary
ticket-run-view-transcript = { -transcript(case: "upper") }
ticket-run-view-details = Details
ticket-run-view-output = Output
ticket-run-view-context = { -context(case: "upper") }
ticket-run-no-summary = No summary
ticket-run-no-transcript = No { -transcript }
ticket-run-reused = Reused
ticket-run-reused-from = Reused from { -cycle } { $cycle }
ticket-run-runner = { -runner(case: "upper") }
ticket-run-image = Image
ticket-run-worker = Worker
ticket-run-cpus = CPUs
ticket-run-credential = Credential
ticket-run-id-field = { -run(case: "upper") } ID
ticket-run-not-found = No such { -run }
ticket-run-showing-first = Showing first { $run }
ticket-run-tokens = { $input } in · { $output } out · { $write } cache write · { $read } cache read
ticket-run-mode-container = container
ticket-run-mode-capability = capability
ticket-runs-work-not-on-page = { -work-stage(case: "upper") } not on this page
ticket-runs-starting = Starting { $step }
ticket-runs-running = Running { $step }
ticket-runs-awaiting = Awaiting { -approval } at { $step }
ticket-runs-sent-back = Sent back by { $step }
ticket-runs-failed-at = Failed at { $step }
ticket-runs-blocked-at = Blocked at { $step }
ticket-runs-stacked-over = Stacked over
ticket-runs-stack-built-on = Built on
ticket-runs-unstacked = None · { $reason }

ticket-finalization-heading = { -finalization(case: "upper") }
ticket-finalization-none = No { -finalization }
ticket-finalization-not-reached = Not reached
ticket-finalization-pull-request-field = { -pull-request(case: "upper") }
ticket-finalization-from = From
ticket-finalization-into = Into
ticket-finalization-head = Head
ticket-finalization-base = Base
ticket-finalization-creation = Creation
ticket-finalization-status = Status
ticket-finalization-merge = Merge
ticket-finalization-reason = Reason
ticket-finalization-mergeability = Mergeability
ticket-finalization-merge-state = Merge state
ticket-finalization-merge-commit = Merge commit
ticket-finalization-merged-head = Merged head
ticket-finalization-evaluated-head = Evaluated head
ticket-finalization-conflicts = Conflicts
ticket-finalization-more-not-shown = More not shown
ticket-finalization-target = Target
ticket-finalization-candidate = Candidate
ticket-finalization-prepared = Prepared
ticket-finalization-checked = Checked
ticket-finalization-details-label = Details
ticket-finalization-details-hide = Hide
ticket-finalization-queue-removal = Queue removal: { $removal }
ticket-finalization-queue-removal-checks = Queue removal: { $removal } · { $checks }
ticket-finalization-failed-checks = Failed: { $checks }
ticket-finalization-target-paths-refused = The target changed { $paths }, which no { -run } may push: merge its branch into the target yourself, then Resume
ticket-finalization-attempts = Attempts
ticket-finalization-rechecked = Re-checked
ticket-finalization-recheck-against = { $reason } · against { $base }
ticket-finalization-recheck-required = Re-check required · { $reason }
ticket-finalization-removal-by = { $reason } by { $actor }
ticket-finalization-hold-removal = { $hold }: { $removal }
ticket-finalization-held-for = Held { $age } · { $hold }
ticket-finalization-held = Held · { $hold }
ticket-finalization-wait-state = { $wait } · { $state }
ticket-finalization-wait-checked = { $wait } · checked { $checked }
ticket-finalization-failure-files = { $failure } · { $files }
ticket-finalization-failure-checks = { $failure } · { $checks }
ticket-finalization-merged = Merged
ticket-finalization-unevaluated-head = Unevaluated head
ticket-finalization-pull-number = PR #{ $number }
ticket-finalization-summary-running = { -finalization(case: "upper") } running
ticket-finalization-summary-held = { -finalization(case: "upper") } held
ticket-finalization-summary-waiting = { -finalization(case: "upper") } waiting
ticket-finalization-summary-failed = { -finalization(case: "upper") } failed
ticket-finalization-summary-escalated = { -finalization(case: "upper") } { -escalation }
ticket-finalization-summary-proposed = { -finalization(case: "upper") } proposed
ticket-finalization-summary-invalidated = { -finalization(case: "upper") } invalidated

ticket-usage-basis-list = list price
ticket-usage-models-note = { $count ->
    [one] one model
   *[other] { $count } models
}
ticket-usage-agent-runs = { -agent } { -run(form: "plural") }
ticket-usage-by-step-caption = Usage by step
ticket-usage-by-model-caption = Usage by model
ticket-usage-col-step = Step
ticket-usage-total = Total
ticket-usage-col-runs = { -run(case: "upper", form: "plural") }
ticket-usage-col-input = Input
ticket-usage-col-output = Output
ticket-usage-col-cache-write = Cache write
ticket-usage-col-cache-read = Cache read
ticket-usage-by-step-title = By step
ticket-usage-by-model-title = By model
ticket-usage-permission-denials = Permission denials
ticket-usage-steps-over = Steps over the first { $run }
ticket-usage-delivery-title = { -delivery(case: "upper") }
ticket-usage-no-figures = No { -run } figures yet

ticket-transcript-show-every-turn = Show every { -turn }
ticket-transcript-empty = no { -transcript } has been recorded yet
ticket-transcript-subject = { -transcript(case: "upper") }
ticket-transcript-raw-json = Raw JSON
ticket-transcript-capped-batches = the { -run } reached its { -transcript } cap and stopped recording after { $batches } batches
ticket-transcript-capped-turns = the series kept for each { -turn } reached its cap and stopped after { $turns } { -turn(form: "plural") }
ticket-transcript-gap-content = batch { $batch }: no lines recorded
ticket-transcript-gap-missing = batch { $batch }: bytes unavailable
ticket-transcript-gap-corrupt = batch { $batch }: bytes corrupt
ticket-transcript-earlier-not-held = Earlier { -conversation } not held

ticket-result-end-cut = End cut
ticket-artifact-no-preview = No preview
ticket-artifact-preview = Preview
ticket-artifact-hide = Hide
ticket-artifact-bytes = { $bytes } bytes

ticket-sections-needs-you = Needs you
ticket-sections-in-progress = In progress
ticket-sections-up-next = Up next
ticket-sections-done = Done
ticket-sections-stopped = Failed or { -revoke(form: "ed") }
`;
