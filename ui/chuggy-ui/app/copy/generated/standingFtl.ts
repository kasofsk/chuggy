export const standingFtl = `## Where a ticket stands, in one word: its phase, a pending one as ready or
## blocked, and a draft never released.

standing-pending = Pending
standing-work = Working
standing-evaluation = Evaluating
standing-finalization = { -finalization(case: "upper", form: "ing") }
standing-done = Done
standing-escalated = { -escalation(case: "upper") }
standing-revoked = { -revoke(case: "upper", form: "ed") }
standing-ready = Ready
standing-blocked = Blocked
standing-draft = { -draft(case: "upper") }
`;
