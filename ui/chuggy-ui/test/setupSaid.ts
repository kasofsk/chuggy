import { copyTextEn } from "../app/copy/catalog.ts";
import { copyOrDataText } from "../app/core/copy.ts";
import type { CopyArgument, CopyOrData } from "../app/core/copy.ts";
import type {
  SetupMore,
  SetupOfferCommand,
  SetupNext,
  SetupStepSaid,
  SetupStepState,
  SetupThing,
} from "../app/core/setupReport.ts";
import { setupSiteAt, setupSiteHeld, setupSiteWorkspace } from "./setupSite.ts";
import type {
  SetupSite,
  SetupSiteFate,
  SetupSiteProject,
  SetupSiteRead,
  SetupSiteStage,
  SetupSiteTicket,
} from "./setupSite.ts";

export type Said = readonly [SetupStepState, string];

export function saidDetail(detail: CopyOrData | undefined): string {
  return detail === undefined ? "" : copyOrDataText(copyTextEn, detail);
}

export function saidStep(step: SetupStepSaid): Said {
  return [step.state, saidDetail(step.detail)];
}

export type SaidThing =
  | { readonly thing: "Done"; readonly tell: string }
  | {
      readonly thing: "More";
      readonly more: SetupMore;
      readonly tell: string;
      readonly directory?: string;
      readonly image?: string;
      readonly page?: string;
      readonly workspace: string;
      readonly project: string;
    }
  | { readonly thing: "Hand"; readonly tell: string; readonly when: string }
  | {
      readonly thing: "Offer";
      readonly command: Exclude<SetupOfferCommand, "Plugin">;
      readonly tell: string;
      readonly when: string;
      readonly workspace: string;
      readonly project: string | undefined;
      readonly chatHost?: boolean;
      readonly elsewhere?: string;
      readonly credential?: boolean;
    }
  | {
      readonly thing: "Offer";
      readonly command: "Plugin";
      readonly tell: string;
      readonly when: string;
    }
  | {
      readonly thing: "Run";
      readonly command: "Bind" | "Merge" | "Watch";
      readonly tell: string | undefined;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Ask";
      readonly ask: string;
      readonly flag: "workspace" | "project";
    }
  | {
      readonly thing: "Name";
      readonly ask: string;
      readonly workspace: string;
      readonly project: string | undefined;
    }
  | {
      readonly thing: "Brief";
      readonly ask: string;
      readonly workspace: string;
      readonly project: string;
      readonly choose: boolean;
    }
  | {
      readonly thing: "First";
      readonly named: CopyArgument;
      readonly tell: string;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Configure";
      readonly tell: string;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Usage";
      readonly tell: string;
      readonly over: Extract<SetupThing, { readonly thing: "Usage" }>["over"];
      readonly then: "Status" | "Watch";
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Failed";
      readonly found: string;
      readonly stale: boolean;
    };

export function saidThing(thing: SetupThing): SaidThing {
  switch (thing.thing) {
    case "Done":
    case "More":
    case "Configure":
    case "First":
    case "Usage":
      return { ...thing, tell: copyTextEn(thing.tell) };
    case "Hand":
    case "Offer":
      return {
        ...thing,
        tell: copyTextEn(thing.tell),
        when: copyTextEn(thing.when),
      };
    case "Run":
      return {
        ...thing,
        tell: thing.tell === undefined ? undefined : copyTextEn(thing.tell),
      };
    case "Ask":
    case "Name":
    case "Brief":
      return { ...thing, ask: copyTextEn(thing.ask) };
    case "Failed":
      return { ...thing, found: copyTextEn(thing.found) };
  }
}

export function saidNext(next: SetupNext): {
  readonly carried: SetupNext["carried"];
  readonly thing: SaidThing;
} {
  return { carried: next.carried, thing: saidThing(next.thing) };
}

export const saidTodo: Said = ["todo", ""];
export const saidAcme: Said = ["done", "acme"];
export const saidWidgets: Said = ["done", "acme/widgets"];
export const saidOrg: Said = ["done", "acme-org"];
export const saidServed: Said = [
  "done",
  "Claude Code here runs chuggy's MCP server for acme/widgets",
];
export const saidGranted: Said = [
  "done",
  "acme-org, both apps granted acme-org/widgets",
];
export const saidRepository: Said = ["done", "acme-org/widgets"];
export const saidLive: Said = ["done", "live"];
export const saidReady = [
  saidAcme,
  saidWidgets,
  saidServed,
  saidGranted,
  saidRepository,
  saidLive,
] as const;

export const saidPluginOn: Said = [
  "done",
  "Claude Code here has chuggy's plugin, on",
];

export const saidStages: Readonly<Record<SetupSiteStage, readonly Said[]>> = {
  Nothing: [
    ["todo", "you are in no workspace yet"],
    saidTodo,
    saidTodo,
    saidTodo,
    saidTodo,
    saidTodo,
    saidTodo,
  ],
  Workspace: [
    saidAcme,
    ["todo", "acme has no project yet"],
    saidTodo,
    saidTodo,
    saidTodo,
    saidTodo,
    saidTodo,
  ],
  Project: [
    saidAcme,
    saidWidgets,
    saidServed,
    saidTodo,
    saidTodo,
    saidTodo,
    saidTodo,
  ],
  Portal: [
    saidAcme,
    saidWidgets,
    saidServed,
    ["waiting", "acme-org has the portal app, not the worker app"],
    saidTodo,
    saidTodo,
    saidTodo,
  ],
  Apps: [
    saidAcme,
    saidWidgets,
    saidServed,
    saidOrg,
    saidTodo,
    saidTodo,
    saidTodo,
  ],
  Added: [
    saidAcme,
    saidWidgets,
    saidServed,
    saidGranted,
    ["waiting", "acme-org/widgets is added, its configuration not read yet"],
    saidTodo,
    saidTodo,
  ],
  Configured: [
    saidAcme,
    saidWidgets,
    saidServed,
    saidGranted,
    saidRepository,
    saidTodo,
    saidTodo,
  ],
  Offline: [
    saidAcme,
    saidWidgets,
    saidServed,
    saidGranted,
    saidRepository,
    ["waiting", "registered, not running"],
    saidTodo,
  ],
  Live: [...saidReady, saidTodo],
  Draft: [...saidReady, ["waiting", "ticket 1 is a draft, not released"]],
  Moving: [...saidReady, ["waiting", "ticket 1 is in Work"]],
  Landed: [...saidReady, ["done", "ticket 1 is done"]],
};

export function saidRunnable(): { site: SetupSite; project: SetupSiteProject } {
  const site = setupSiteAt("Live");
  const [project] = site.projects;
  if (project === undefined) throw new Error("the stage has no project");
  return { site, project };
}

export const saidLandingTicket = (ticket: number): SetupSiteTicket => ({
  ticket,
  phase: "Finalization",
});

export function saidLandingSite(): SetupSite {
  const { site, project } = saidRunnable();
  project.tickets.push(saidLandingTicket(1));
  project.landings.set(1, [setupSiteHeld]);
  return site;
}

export const saidLanding: readonly Said[] = [
  ...saidReady,
  ["waiting", "ticket 1 is in Finalization"],
];

export const saidUnread: Readonly<
  Record<
    Exclude<SetupSiteRead, "workspaces" | "personal" | "executions">,
    readonly [number, string]
  >
> = {
  inventory: [1, "your projects were"],
  settings: [1, "acme/widgets: its chat settings were"],
  installations: [3, "its GitHub accounts were"],
  portalGrant: [3, "what the portal app is granted on GitHub was"],
  workerGrant: [3, "what the worker app is granted on GitHub was"],
  repositories: [4, "its repositories were"],
  work: [5, "where its work runs was"],
  placement: [5, "its runners were"],
  landed: [6, "its tickets were"],
  moving: [6, "its tickets were"],
  drafts: [6, "its drafts were"],
  landings: [6, "a ticket's finalizations were"],
};

const saidGithubAt = 3;

const saidMcpAt = 2;

export const saidFates: Readonly<
  Record<Exclude<SetupSiteFate, "Cut">, string>
> = {
  Refused: "not shown to you",
  Failed: "not answered (Fault)",
  Garbled: "not answered (Unreadable)",
  Unauthenticated: "not answered (Unauthenticated)",
};

export const saidFailures = (
  Object.keys(saidUnread) as (keyof typeof saidUnread)[]
).flatMap((read) =>
  (Object.keys(saidFates) as (keyof typeof saidFates)[]).map(
    (fate) => [read, fate] as const,
  ),
);

export function saidFated(
  read: keyof typeof saidUnread,
  fate: keyof typeof saidFates,
): readonly Said[] {
  const [at, subject] = saidUnread[read];
  const said = [...saidLanding];
  said[at] = ["unread", `${subject} ${saidFates[fate]}`];
  if (read === "repositories") said[saidGithubAt] = said[at] ?? saidTodo;
  if (read === "inventory")
    for (const [after, hung] of [
      [saidGithubAt, "its repositories were"],
      [4, "its repositories were"],
      [5, "where its work runs was"],
      [6, "its tickets were"],
    ] as const)
      said[after] = ["unread", `${hung} not read`];
  if (read === "inventory") said[saidMcpAt] = saidTodo;
  return said;
}

export function saidMemberSite(): SetupSite {
  const site = setupSiteAt("Workspace");
  site.tenants = [
    {
      tenant: setupSiteWorkspace,
      displayName: setupSiteWorkspace,
      roles: ["Member"],
      administer: false,
    },
  ];
  return site;
}

export const saidAccountsUnshown: Said = [
  "unread",
  "its GitHub accounts were not shown to you",
];

export const saidMember: readonly Said[] = [
  ["waiting", "acme, where you are a member and not an admin"],
  ["todo", "no project of acme is shown to you"],
  saidTodo,
  saidAccountsUnshown,
  saidTodo,
  saidTodo,
  saidTodo,
];

export function saidViewerSite(): SetupSite {
  const site = setupSiteAt("Landed");
  site.tenants = [];
  for (const project of site.projects) project.settled = false;
  return site;
}

export const saidViewer: readonly Said[] = [
  ["waiting", "acme, where you see a project and are not an admin"],
  ["unread", "acme/widgets: its chat settings were not shown to you"],
  saidServed,
  saidAccountsUnshown,
  saidRepository,
  saidLive,
  ["done", "ticket 1 is done"],
];

export function saidMoreOffered(done: string): string {
  return `${done} A few more things you might want: 1. Add more runners, on another machine. 2. Customize your default ticket configuration, including your own image for your tickets to run in. 3. Review what else you can configure. Want any of these?`;
}

export function saidMoreCommand(script: string, more: string): string {
  return `node ${script} --workspace acme --project widgets --more ${more}`;
}

export function saidMoreRule(script: string): string {
  const command = (more: string) => saidMoreCommand(script, more);
  return `rule: Run ${command("runners")} where the person wants more runners, ${command("configuration")} where they want their configuration different, and ${command("review")} where they want to see what else they can set, one at a time in the order they named them. Run ${command("none")} where they want none of these.`;
}
