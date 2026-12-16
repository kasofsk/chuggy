export const runnersFtl = `runners-title = { -runner(case: "upper", form: "plural") }
runners-col-runner = { -runner(case: "upper") }
runners-col-version = Version
runners-col-registered = Registered
runners-col-last-polled = Last polled
runners-col-status = Status
runners-col-remove = Remove
runners-more = More not shown
runners-add = Add { -runner }
runners-register = Register { -runner }
runners-done = Done
runners-remove = Remove
runners-never = Never

runners-standing-none = None
runners-standing-offline = Offline
runners-standing-live = Live
runners-route-hosted = { -hosted-runs(case: "upper") }
runners-route-pool = { -runner(case: "upper", form: "plural") }
runners-source-override = { -site(case: "upper") }
runners-source-project = { -project(case: "upper") }
runners-source-default = Default
runners-short-none = No { -runner }
runners-short-offline = { -runner(case: "upper") } offline
runners-chat-host-none = No { -chat-host }
runners-chat-host-offline = { -chat-host(case: "upper") } offline
runners-personal-link = { -personal-runner(case: "upper", form: "plural") }

runners-version-named = { $package } { $version }
runners-version-outdated = Outdated
runners-version-available = { $version } available

runners-ask-aria = { -runner(case: "upper") }
runners-ask-machine = Machine
runners-ask-host = { -run(case: "upper", form: "plural") } without a container
runners-ask-host-about = { -run(case: "upper", form: "plural") } with no image go straight onto this machine, as you.
runners-ask-capabilities = Capabilities
runners-ask-capabilities-about = Optional · what { -run(form: "a") } may require, like { $example }
runners-ask-advanced = Advanced
runners-ask-create = Create token
runners-package-linux = Linux
runners-package-darwin = Mac
runners-package-needs-linux = Linux · Node 24 · Docker or Podman
runners-package-needs-darwin = macOS · Node 24 · Colima

runners-capability-refused = { $capability } · { $fault }
runners-capability-too-long = at most { $chars } characters
runners-capability-start = start with a letter or digit
runners-capability-characters = use letters, digits, _, : and -
runners-capability-detected = { $capability } is detected, not typed
runners-capability-twice = A capability is listed twice

runners-steps-install = Install
runners-steps-register = Register
runners-steps-copy-install = Copy install command
runners-steps-copy-register = Copy register command
runners-steps-expires = Expires

runners-register-line-about = Paste this into your coding agent on the machine you want to use.
runners-register-by-hand = Register by hand
runners-register-project = { -project(case: "upper") }

runners-personal-title = { -personal-runner(case: "upper", form: "plural") }
runners-personal-withheld = A { -workspace } { -role-admin } lets { -role-member(form: "plural") } register { -personal-runner(form: "plural") }
runners-personal-count = { $count ->
    [one] { $count } { -personal-runner }
   *[other] { $count } { -personal-runner(form: "plural") }
}
runners-personal-about = Machines of yours that run the work you start here.
runners-personal-limit = Limit reached
runners-personal-remove-named = Remove { -runner } { $short }
runners-personal-remove-question = Remove { -runner } { $short }?
runners-personal-removal-last = { -runner(case: "upper") } { $short } is your last; your { -project } list goes too.
runners-personal-removal = { -runner(case: "upper") } { $short } stops taking your work in this { -workspace }.
runners-personal-projects = { -project(case: "upper", form: "plural") }
runners-personal-projects-about = { -personal-runner(case: "upper", form: "plural") } take work in these, higher priority first.
runners-personal-projects-none = No { -project } yet
runners-personal-project-col = { -project(case: "upper") }
runners-personal-project-add = Add { -project(form: "a") }
runners-personal-project-remove = Remove { $project }
runners-personal-project-priority-col = Priority
runners-personal-project-priority = Priority of { $project }
runners-personal-project-priority-high = High
runners-personal-project-priority-normal = Normal
runners-personal-project-priority-low = Low
runners-personal-project-waiting-col = Waiting
runners-personal-project-waiting-more = { $count }+
runners-personal-running-col = Running
runners-personal-running-idle = Idle
runners-personal-running-ticket = { $project } #{ $ticket }
runners-personal-running-work = { -work-stage(case: "upper") } · { -cycle } { $cycle }
runners-personal-running-evaluation = { -stage(case: "upper") } { $stage } · { -cycle } { $cycle }
runners-personal-paused = Paused { -agent(form: "plural") }
runners-personal-usage = Usage

runners-chat-host-title = { -chat-host(case: "upper") }
runners-chat-host-about = The machine of yours your { -thread(form: "plural") } run on.
runners-chat-host-register = Register { -chat-host }
runners-chat-host-empty = No { -chat-host } yet
runners-chat-host-remove-named = Remove { -chat-host } { $short }
runners-chat-host-remove-question = Remove { -chat-host } { $short }?
runners-chat-host-removal = { -chat-host(case: "upper") } { $short } stops taking your { -thread(form: "plural") } in this { -workspace }, and the sessions it is running now end.
runners-chat-host-replaces = Replaces { -chat-host } { $short } · Ends its sessions
runners-chat-host-threads = { -thread(case: "upper", form: "plural") } here may: { $capabilities }
runners-chat-host-threads-whole = { -thread(case: "upper", form: "plural") } here may do everything their own roster allows

runners-member-label = { -personal-runner(case: "upper", form: "plural") }
runners-member-question = Remove { $name }'s { -personal-runner(form: "plural") }?
runners-member-confirm = Remove all
runners-member-line = Their { -personal-runner(form: "plural") } stop taking their work here.
runners-member-remove = Remove { -personal-runner(form: "plural") }
runners-member-removed = { -personal-runner(case: "upper", form: "plural") } removed
runners-member-none = No { -personal-runner } you may remove

runners-wait-waiting = Waiting on your { -personal-runner(form: "plural") }
runners-wait-offline = offline
runners-wait-unable = none can run it
runners-wait-room = { $free } free, needs { $needed }

runners-placement-title = { -placement(case: "upper") }
runners-placement-about = Where this { -project }'s { -agent(form: "plural") } run.
runners-placement-col-kind = Kind
runners-placement-col-runs-on = Runs on
runners-placement-col-set-by = Set by
runners-placement-col-runner = { -runner(case: "upper") }
runners-placement-work = { -work-stage(case: "upper") }
runners-placement-evaluation = { -evaluation(case: "upper") }
runners-placement-chat = { -thread(case: "upper") }
runners-placement-saved = { -placement(case: "upper") } saved
runners-placement-landed = { -work-stage(case: "upper") } and { -evaluation } saved
runners-placement-unhosted = Needs { -hosted-runs }
`;
