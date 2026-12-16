export const inboxFtl = `## The inbox.

inbox-title = { -inbox(case: "upper") }
inbox-clear = { -inbox(case: "upper") } is clear
inbox-no-action = no action can be sent from here yet
inbox-more = more
inbox-loading = Loading…
inbox-more-failed = More
inbox-answer-unsaid = the answer failed
inbox-last-run = last { -run }

inbox-group-approvals = { -approval(case: "upper", form: "plural") }
inbox-group-questions = Questions
inbox-group-count = { $count } waiting

inbox-ask-approval = Approve this { -evaluation }?
inbox-ask-escalation = Resume this { -ticket }, or { -revoke } it?

inbox-asker-evaluation = { -evaluation(case: "upper") }
inbox-asker-escalation = { -brand-name }

inbox-kind-approval = { -approval(case: "upper") }

inbox-action-dispatch = { -dispatch }
inbox-action-resume = resume
inbox-action-revoke = { -revoke }
inbox-action-approve = approve
inbox-action-reject = reject
inbox-action-release = { -release }

inbox-step-submitting = Submitting
inbox-step-busy = Busy
inbox-step-waiting = Waiting
inbox-step-updating = Updating
`;
