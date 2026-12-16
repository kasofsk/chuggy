export const epicsFtl = `## A project's epics, one epic's page, its graph and its form:
## \`app/core/epics.ts\`, \`EpicsPage.tsx\`, \`EpicPage.tsx\`, \`epic/\`,
## \`EpicForm.tsx\`, \`EpicChips.tsx\`.

epics-title = { -epic(case: "upper", form: "plural") }
epics-page-title = { -epic(case: "upper") }
epics-none = No { -epic(form: "plural") } yet. Ask in a { -thread } to make one.
epics-none-matching = No { -epic } matches this search or filter.
epics-not-found = No such { -epic }
epics-search = Search { -epic(form: "plural") }
epics-search-placeholder = Search titles and summaries…
epics-show-more = Show more
epics-reload = Reload the { -epic }
epics-chip-number = #{ $epic }
epics-chip-archived = (archived)
epics-chip-name = #{ $epic } { $title }
epics-chip-name-archived = #{ $epic } { $title } (archived)

## A status, and how far an epic's tickets have come.

epics-status-empty = Empty
epics-status-not-started = Not started
epics-status-in-progress = In progress
epics-status-attention = Needs attention
epics-status-done = Done
epics-progress-none = no { -ticket(form: "plural") }
epics-progress = { $done } of { $total } done
epics-progress-said-running = { $count } running
epics-progress-said-escalated = { $count } { -escalation }
epics-progress-done = Done
epics-progress-running = Running
epics-progress-escalated = { -escalation(case: "upper") }
epics-progress-pending = Pending
epics-progress-key = { -ticket(case: "upper", form: "plural") } by state

## The list's filters, and the form's fields.

epics-visibility = Visibility
epics-visibility-active = Active
epics-visibility-archived = Archived
epics-visibility-all = All
epics-sort = Sort
epics-sort-newest = Newest
epics-sort-oldest = Oldest
epics-sort-title = Title
epics-field-title = Title
epics-field-summary = Summary
epics-field-summary-count = { $count } / { $most }
epics-field-description = Description
epics-field-description-format = Markdown
epics-faults-label = Faults

## The page's header and its tabs.

epics-tabs-label = { -epic(case: "upper") }
epics-tab-overview = Overview
epics-tab-tickets = { -ticket(case: "upper", form: "plural") }
epics-tab-graph = Graph
epics-tab-history = History
epics-new-ticket = New { -ticket }
epics-menu-label = More actions
epics-copy-link = Copy link
epics-copy-link-copied = Copied
epics-archive = Archive
epics-archive-title = Archive this { -epic }?
epics-archive-body = An archived { -epic } takes no new { -ticket(form: "plural") } and keeps the ones it holds.
epics-reactivate = Reactivate
epics-reactivate-title = Reactivate this { -epic }?
epics-reactivate-body = The { -epic } is active again and takes new { -ticket(form: "plural") }.
# The toast once an archive or a reactivation has landed.
epics-archived-toast = { -epic(case: "upper") } { $epic } archived
epics-reactivated-toast = { -epic(case: "upper") } { $epic } reactivated
epics-note-attention = Needs attention:
epics-note-attention-escalated = is { -escalation }

## The Overview tab.

epics-overview-description = Description
epics-overview-no-description = No description
epics-overview-running = Running
epics-overview-next = Next
epics-overview-none = None
epics-overview-after = after { $tickets }
epics-overview-graph = Graph
epics-overview-graph-open = Graph of the { -epic }
epics-overview-details = Details
epics-overview-outside = Waiting on outside
epics-overview-revision = { -revision(case: "upper") }
epics-overview-updated = Updated

## The Tickets tab.

epics-tickets-none = This { -epic } holds no { -ticket(form: "plural") }
epics-tickets-filter = Filter { -ticket(form: "plural") }
epics-tickets-no-match = No { -ticket(form: "plural") } match
epics-tickets-running = Running
epics-tickets-group = { $word }, { $count }
epics-tickets-group-count = { $count ->
    [one] { $count } { -ticket }
   *[other] { $count } { -ticket(form: "plural") }
}
epics-tickets-after = after
epics-tickets-blocks = blocks { $count }
epics-tickets-menu = More actions for #{ $ticket }
epics-tickets-remove = Remove from { -epic }
epics-tickets-add = Add { -ticket(form: "plural") }
epics-tickets-add-search = Number or title
epics-tickets-add-none = No { -ticket(form: "plural") } found
epics-tickets-add-member = In this { -epic }
epics-tickets-add-chosen = Add { $count ->
    [0] { -ticket(form: "plural") }
    [one] { $count } { -ticket }
   *[other] { $count } { -ticket(form: "plural") }
}

## The Graph tab.

epics-graph-empty = This { -epic } has no { -ticket(form: "plural") } to draw
epics-graph-loading = Drawing the graph…
epics-graph-failed = The graph could not be read.
epics-graph-as-list = Read these { -ticket(form: "plural") } as a list
epics-graph-outside-shown = Show { -ticket(form: "plural") } outside the { -epic } ({ $count })
epics-graph-label = { -ticket(case: "upper", form: "plural") } of the { -epic } and what they wait on
epics-graph-key = Key
epics-graph-key-done = Done
epics-graph-key-running = Running
epics-graph-key-ready = Ready
epics-graph-key-blocked = Blocked
epics-graph-key-escalated = { -escalation(case: "upper") }
epics-graph-chain = Longest chain
epics-graph-layer = Layer { $layer }: { $done } of { $count } done
epics-graph-done = { $done } of { $count } done
epics-card-untitled = Untitled
epics-card-outside-tag = outside
epics-card = #{ $ticket } { $title }: { $state }{ $count ->
    [0] {""}
    [one] , { $done } of 1 { -dependency } done
   *[other] , { $done } of { $count } { -dependency(form: "plural") } done
}
epics-card-outside = #{ $ticket } { $title }: { $state }, outside the { -epic }{ $count ->
    [0] {""}
    [one] , { $done } of 1 { -dependency } done
   *[other] , { $done } of { $count } { -dependency(form: "plural") } done
}
epics-side-label = Selected { -ticket }
epics-side-summary = { -epic(case: "upper") } at a glance
epics-side-layer = Layer { $layer } of { $layers }
epics-side-step = Step { $step } of { $steps }
epics-side-depends-on = Depends on
epics-side-blocks = Blocks
epics-side-none = None
epics-side-open = Open { -ticket }
epics-side-dispatch = { -dispatch(case: "upper") }
epics-sheet-ticket = #{ $ticket } { $title }: { $state }

## The History tab.

epics-show-older = Show older
epics-revisions-label = { -revision(case: "upper", form: "plural") }
epics-revision = { -revision(case: "upper") } { $revision }
epics-history-revisions = { -revision(case: "upper", form: "plural") } { $from }–{ $to }
epics-history-count = { $count ->
    [one] { $count } { -revision }
   *[other] { $count } { -revision(form: "plural") }
}
epics-history-each = { -revision(case: "upper") } { $revision } · { $change }
epics-history-show-each = Show each
epics-history-created = Created
epics-history-saved = Saved
epics-history-added = Added { $tickets }
epics-history-removed = Removed { $tickets }
epics-history-edited = Edited { $fields }
epics-history-field-title = title
epics-history-field-summary = summary
epics-history-field-description = description
epics-history-archived = Archived
epics-history-reactivated = Reactivated
epics-history-list = { $first }, { $rest }
epics-history-also = { $first } · { $rest }

## The edit page.

epics-edit = Edit the { -epic }
epics-edit-save = Save
# The toast once a revision has landed and the edit page has been left.
epics-saved-toast = { -epic(case: "upper") } { $epic } saved
epics-leave-question = Discard the unsaved changes to the { -epic } and leave?

## What a form has wrong before it is sent, and what a refused write says.

epics-fault-title-empty = The title is empty.
epics-fault-title-long = The title is too long.
epics-fault-summary-long = The summary is too long.
epics-fault-not-tickets = Not { -ticket } numbers: { $words }.
epics-refusal-stale = The { -epic } was changed since you opened it. Reload it and make the change again.
epics-refusal-archived = { -epic(case: "upper", form: "a") } kept archived keeps its { -ticket(form: "plural") }; unarchive it to change them.
epics-refusal-many-tickets = The { -epic } holds too many { -ticket(form: "plural") }.
epics-refusal-large = The { -epic } is too large.
epics-refusal-absent = The { -epic } no longer exists.
epics-refusal-unknown-tickets = The { -epic } names { -ticket(form: "plural") } the { -project } does not have.
epics-refusal-unknown-tickets-named = The { -project } has no { -ticket } { $tickets }.
epics-refusal-refused = The { -epic } was refused.
epics-refusal-unsaved = The { -epic } could not be saved.
epics-draft-missing = The { -epic } no longer exists, so the { -ticket } was not made.
epics-draft-archived = The { -epic } is archived, so it takes no new { -ticket }.
epics-draft-full = The { -epic } is full, so it takes no new { -ticket }.
`;
