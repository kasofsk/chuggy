export const termsFtl = `-brand-name = chuggy

-github = GitHub

-claude-code = Claude Code

-claude = Claude

-codex = Codex

-ticket = { $case ->
    [upper] { $form ->
        [plural] Tickets
        [a] A ticket
       *[one] Ticket
    }
   *[lower] { $form ->
        [plural] tickets
        [a] a ticket
       *[one] ticket
    }
}

-epic = { $case ->
    [upper] { $form ->
        [plural] Epics
        [a] An epic
       *[one] Epic
    }
   *[lower] { $form ->
        [plural] epics
        [a] an epic
       *[one] epic
    }
}

-draft = { $case ->
    [upper] { $form ->
        [plural] Drafts
        [a] A draft
       *[one] Draft
    }
   *[lower] { $form ->
        [plural] drafts
        [a] a draft
       *[one] draft
    }
}

-project = { $case ->
    [upper] { $form ->
        [plural] Projects
        [a] A project
       *[one] Project
    }
   *[lower] { $form ->
        [plural] projects
        [a] a project
       *[one] project
    }
}

-workspace = { $case ->
    [upper] { $form ->
        [plural] Workspaces
        [a] A workspace
       *[one] Workspace
    }
   *[lower] { $form ->
        [plural] workspaces
        [a] a workspace
       *[one] workspace
    }
}

-site = { $case ->
    [upper] { $form ->
        [plural] Sites
        [a] A site
       *[one] Site
    }
   *[lower] { $form ->
        [plural] sites
        [a] a site
       *[one] site
    }
}

-thread = { $case ->
    [upper] { $form ->
        [plural] Chats
        [a] A chat
       *[one] Chat
    }
   *[lower] { $form ->
        [plural] chats
        [a] a chat
       *[one] chat
    }
}

-conversation = { $case ->
    [upper] { $form ->
        [plural] Conversations
        [a] A conversation
       *[one] Conversation
    }
   *[lower] { $form ->
        [plural] conversations
        [a] a conversation
       *[one] conversation
    }
}

-transcript = { $case ->
    [upper] { $form ->
        [plural] Transcripts
        [a] A transcript
       *[one] Transcript
    }
   *[lower] { $form ->
        [plural] transcripts
        [a] a transcript
       *[one] transcript
    }
}

-turn = { $case ->
    [upper] { $form ->
        [plural] Turns
        [a] A turn
       *[one] Turn
    }
   *[lower] { $form ->
        [plural] turns
        [a] a turn
       *[one] turn
    }
}

-context = { $case ->
    [upper] Context
   *[lower] context
}

-window = { $case ->
    [upper] { $form ->
        [plural] Windows
        [a] A window
       *[one] Window
    }
   *[lower] { $form ->
        [plural] windows
        [a] a window
       *[one] window
    }
}

-compaction = { $case ->
    [upper] { $form ->
        [plural] Compactions
        [a] A compaction
        [base] Compact
        [s] Compacts
        [ed] Compacted
       *[one] Compaction
    }
   *[lower] { $form ->
        [plural] compactions
        [a] a compaction
        [base] compact
        [s] compacts
        [ed] compacted
       *[one] compaction
    }
}

-subagent = { $case ->
    [upper] { $form ->
        [plural] Subagents
        [a] A subagent
       *[one] Subagent
    }
   *[lower] { $form ->
        [plural] subagents
        [a] a subagent
       *[one] subagent
    }
}

-run = { $case ->
    [upper] { $form ->
        [plural] Runs
        [a] A run
       *[one] Run
    }
   *[lower] { $form ->
        [plural] runs
        [a] a run
       *[one] run
    }
}

-attempt = { $case ->
    [upper] { $form ->
        [plural] Attempts
        [a] An attempt
       *[one] Attempt
    }
   *[lower] { $form ->
        [plural] attempts
        [a] an attempt
       *[one] attempt
    }
}

-runner = { $case ->
    [upper] { $form ->
        [plural] Runners
        [a] A runner
       *[one] Runner
    }
   *[lower] { $form ->
        [plural] runners
        [a] a runner
       *[one] runner
    }
}

-cli = { $case ->
    [upper] { $form ->
        [plural] CLIs
        [a] A CLI
       *[one] CLI
    }
   *[lower] { $form ->
        [plural] clis
        [a] a cli
       *[one] cli
    }
}

-personal-runner = { $case ->
    [upper] { $form ->
        [plural] Personal runners
        [a] A personal runner
       *[one] Personal runner
    }
   *[lower] { $form ->
        [plural] personal runners
        [a] a personal runner
       *[one] personal runner
    }
}

-chat-host = { $case ->
    [upper] { $form ->
        [plural] Chat hosts
        [a] A chat host
       *[one] Chat host
    }
   *[lower] { $form ->
        [plural] chat hosts
        [a] a chat host
       *[one] chat host
    }
}

-hosted-runs = { $case ->
    [upper] Hosted runs
   *[lower] hosted runs
}

-agent = { $case ->
    [upper] { $form ->
        [plural] Agents
        [a] An agent
       *[one] Agent
    }
   *[lower] { $form ->
        [plural] agents
        [a] an agent
       *[one] agent
    }
}

-worker-app = { $case ->
    [upper] { $form ->
        [plural] Worker apps
        [a] A worker app
       *[one] Worker app
    }
   *[lower] { $form ->
        [plural] worker apps
        [a] a worker app
       *[one] worker app
    }
}

-portal-app = { $case ->
    [upper] { $form ->
        [plural] Portal apps
        [a] A portal app
       *[one] Portal app
    }
   *[lower] { $form ->
        [plural] portal apps
        [a] a portal app
       *[one] portal app
    }
}

-stage = { $case ->
    [upper] { $form ->
        [plural] Stages
        [a] A stage
       *[one] Stage
    }
   *[lower] { $form ->
        [plural] stages
        [a] a stage
       *[one] stage
    }
}

-work-stage = { $case ->
    [upper] Work
   *[lower] work
}

-evaluation = { $case ->
    [upper] { $form ->
        [plural] Evaluations
        [a] An evaluation
       *[one] Evaluation
    }
   *[lower] { $form ->
        [plural] evaluations
        [a] an evaluation
       *[one] evaluation
    }
}

-evaluator = { $case ->
    [upper] { $form ->
        [plural] Evaluators
        [a] An evaluator
       *[one] Evaluator
    }
   *[lower] { $form ->
        [plural] evaluators
        [a] an evaluator
       *[one] evaluator
    }
}

-evaluation-plan = { $case ->
    [upper] { $form ->
        [plural] Evaluation plans
        [a] An evaluation plan
       *[one] Evaluation plan
    }
   *[lower] { $form ->
        [plural] evaluation plans
        [a] an evaluation plan
       *[one] evaluation plan
    }
}

-brief-check = { $case ->
    [upper] { $form ->
        [plural] Checks
        [a] A check
       *[one] Check
    }
   *[lower] { $form ->
        [plural] checks
        [a] a check
       *[one] check
    }
}

-cycle = { $case ->
    [upper] { $form ->
        [plural] Cycles
        [a] A cycle
       *[one] Cycle
    }
   *[lower] { $form ->
        [plural] cycles
        [a] a cycle
       *[one] cycle
    }
}

-rework = { $case ->
    [upper] { $form ->
        [plural] Reworks
        [a] A rework
       *[one] Rework
    }
   *[lower] { $form ->
        [plural] reworks
        [a] a rework
       *[one] rework
    }
}

-rework-budget = { $case ->
    [upper] { $form ->
        [plural] Rework budgets
        [a] A rework budget
       *[one] Rework budget
    }
   *[lower] { $form ->
        [plural] rework budgets
        [a] a rework budget
       *[one] rework budget
    }
}

-finalization = { $case ->
    [upper] { $form ->
        [plural] Finalizations
        [a] A finalization
        [base] Finalize
        [s] Finalizes
        [ed] Finalized
        [ing] Finalizing
       *[one] Finalization
    }
   *[lower] { $form ->
        [plural] finalizations
        [a] a finalization
        [base] finalize
        [s] finalizes
        [ed] finalized
        [ing] finalizing
       *[one] finalization
    }
}

-finalizer = { $case ->
    [upper] { $form ->
        [plural] Finalizers
        [a] A finalizer
       *[one] Finalizer
    }
   *[lower] { $form ->
        [plural] finalizers
        [a] a finalizer
       *[one] finalizer
    }
}

-pull-request = { $case ->
    [upper] { $form ->
        [plural] Pull requests
        [a] A pull request
       *[one] Pull request
    }
   *[lower] { $form ->
        [plural] pull requests
        [a] a pull request
       *[one] pull request
    }
}

-delivery = { $case ->
    [upper] { $form ->
        [plural] Deliveries
        [a] A delivery
       *[one] Delivery
    }
   *[lower] { $form ->
        [plural] deliveries
        [a] a delivery
       *[one] delivery
    }
}

-artifact = { $case ->
    [upper] { $form ->
        [plural] Artifacts
        [a] An artifact
       *[one] Artifact
    }
   *[lower] { $form ->
        [plural] artifacts
        [a] an artifact
       *[one] artifact
    }
}

-configuration = { $case ->
    [upper] { $form ->
        [plural] Configurations
        [a] A configuration
       *[one] Configuration
    }
   *[lower] { $form ->
        [plural] configurations
        [a] a configuration
       *[one] configuration
    }
}

-catalog = { $case ->
    [upper] { $form ->
        [plural] Catalogs
        [a] A catalog
       *[one] Catalog
    }
   *[lower] { $form ->
        [plural] catalogs
        [a] a catalog
       *[one] catalog
    }
}

-workload = { $case ->
    [upper] { $form ->
        [plural] Workloads
        [a] A workload
       *[one] Workload
    }
   *[lower] { $form ->
        [plural] workloads
        [a] a workload
       *[one] workload
    }
}

-repository = { $case ->
    [upper] { $form ->
        [plural] Repositories
        [a] A repository
       *[one] Repository
    }
   *[lower] { $form ->
        [plural] repositories
        [a] a repository
       *[one] repository
    }
}

-connector = { $case ->
    [upper] { $form ->
        [plural] Connectors
        [a] A connector
       *[one] Connector
    }
   *[lower] { $form ->
        [plural] connectors
        [a] a connector
       *[one] connector
    }
}

-inbox = { $case ->
    [upper] Inbox
   *[lower] inbox
}

-escalation = { $case ->
    [upper] Escalated
   *[lower] escalated
}

-dependency = { $case ->
    [upper] { $form ->
        [plural] Dependencies
        [a] A dependency
       *[one] Dependency
    }
   *[lower] { $form ->
        [plural] dependencies
        [a] a dependency
       *[one] dependency
    }
}

-dependent = { $case ->
    [upper] { $form ->
        [plural] Dependents
        [a] A dependent
       *[one] Dependent
    }
   *[lower] { $form ->
        [plural] dependents
        [a] a dependent
       *[one] dependent
    }
}

-approval = { $case ->
    [upper] { $form ->
        [plural] Approvals
        [a] An approval
       *[one] Approval
    }
   *[lower] { $form ->
        [plural] approvals
        [a] an approval
       *[one] approval
    }
}

-brief = { $case ->
    [upper] { $form ->
        [plural] Briefs
        [a] A brief
       *[one] Brief
    }
   *[lower] { $form ->
        [plural] briefs
        [a] a brief
       *[one] brief
    }
}

-override = { $case ->
    [upper] { $form ->
        [plural] Overrides
        [a] An override
       *[one] Override
    }
   *[lower] { $form ->
        [plural] overrides
        [a] an override
       *[one] override
    }
}

-revision = { $case ->
    [upper] { $form ->
        [plural] Revisions
        [a] A revision
       *[one] Revision
    }
   *[lower] { $form ->
        [plural] revisions
        [a] a revision
       *[one] revision
    }
}

-placement = { $case ->
    [upper] { $form ->
        [plural] Placements
        [a] A placement
       *[one] Placement
    }
   *[lower] { $form ->
        [plural] placements
        [a] a placement
       *[one] placement
    }
}

-role-admin = { $case ->
    [upper] { $form ->
        [plural] Admins
        [a] An admin
       *[one] Admin
    }
   *[lower] { $form ->
        [plural] admins
        [a] an admin
       *[one] admin
    }
}

-role-member = { $case ->
    [upper] { $form ->
        [plural] Members
        [a] A member
       *[one] Member
    }
   *[lower] { $form ->
        [plural] members
        [a] a member
       *[one] member
    }
}

-role-developer = { $case ->
    [upper] { $form ->
        [plural] Developers
        [a] A developer
       *[one] Developer
    }
   *[lower] { $form ->
        [plural] developers
        [a] a developer
       *[one] developer
    }
}

-role-dispatcher = { $case ->
    [upper] { $form ->
        [plural] Dispatchers
        [a] A dispatcher
       *[one] Dispatcher
    }
   *[lower] { $form ->
        [plural] dispatchers
        [a] a dispatcher
       *[one] dispatcher
    }
}

-role-viewer = { $case ->
    [upper] { $form ->
        [plural] Viewers
        [a] A viewer
       *[one] Viewer
    }
   *[lower] { $form ->
        [plural] viewers
        [a] a viewer
       *[one] viewer
    }
}

-invite = { $case ->
    [upper] { $form ->
        [plural] Invites
        [a] An invite
       *[one] Invite
    }
   *[lower] { $form ->
        [plural] invites
        [a] an invite
       *[one] invite
    }
}

-release = { $case ->
    [upper] { $form ->
        [s] Releases
        [ed] Released
        [ing] Releasing
       *[base] Release
    }
   *[lower] { $form ->
        [s] releases
        [ed] released
        [ing] releasing
       *[base] release
    }
}

-dispatch = { $case ->
    [upper] { $form ->
        [s] Dispatches
        [ed] Dispatched
        [ing] Dispatching
       *[base] Dispatch
    }
   *[lower] { $form ->
        [s] dispatches
        [ed] dispatched
        [ing] dispatching
       *[base] dispatch
    }
}

-revoke = { $case ->
    [upper] { $form ->
        [s] Revokes
        [ed] Revoked
        [ing] Revoking
       *[base] Revoke
    }
   *[lower] { $form ->
        [s] revokes
        [ed] revoked
        [ing] revoking
       *[base] revoke
    }
}
`;
