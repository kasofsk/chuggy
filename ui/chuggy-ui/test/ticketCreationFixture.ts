import { repositoryFinalizationOfLanding } from "../../../src/contract/requests.ts";
import { bootstrapConfigurationRevisionPrefix } from "../../../src/contract/responses.ts";
import type {
  ConfigurationSummary,
  DraftInitializationResponse,
  DraftResponse,
  ProjectRepositoryListedResponse,
  ProjectRepositoryResponse,
} from "../../../src/contract/responses.ts";
import type { BriefFinalizationMode } from "../../../src/contract/rosters.ts";
import type { FinalizationChoice } from "../app/core/finalizationChoice.ts";
import { configurationCatalogInitialization } from "../app/core/configurationCatalog.ts";
import {
  creationConfigurationName,
  creationFormFrom,
} from "../app/core/ticketCreation.ts";
import type {
  CreationOffer,
  TicketCreationForm,
} from "../app/core/ticketCreation.ts";
import type { TicketCreationRequest } from "../app/core/ticketCreationRun.ts";
import { answer } from "./screenHarness.tsx";

export const creationDigest = "a".repeat(64);

export const creationPartition = { tenant: "acme-co", project: "atlas-web" };

export function creationSummary(
  revision: string,
  readiness: "Ready" | "Incomplete",
): ConfigurationSummary {
  const base = {
    revision,
    digest: creationDigest,
    createdAt: "2026-08-26T00:00:00Z",
    provenance: { source: "Authored" as const },
  };
  return readiness === "Incomplete"
    ? { ...base, readiness }
    : {
        ...base,
        readiness,
        image: "an-image",
        practices: [],
        workInstructionsCount: 1,
        reviewInstructionsCount: 1,
        evaluationStagesCount: 1,
      };
}

export const creationCommit = "cfaca0a0f14ec03845a4e01458ac6c3a56d52a23";

export function creationDeclared(
  revision: string,
  repository: string,
  name: string,
  readiness: "Ready" | "Incomplete" = "Ready",
  commit = creationCommit,
): ConfigurationSummary {
  const provenance: ConfigurationSummary["provenance"] = {
    source: "Repository",
    repository,
    commit,
    path: `configurations/${name}.json`,
    name,
  };
  return { ...creationSummary(revision, readiness), provenance };
}

export function creationHistoryDeep(
  repository: string,
  other: string,
): (path: string) => unknown {
  let pages = 0;
  return (path) => {
    if (path.includes("latest=true"))
      return {
        configurations: [
          creationDeclared("d-sonnet", repository, "development-sonnet"),
          creationDeclared("d-development", repository, "development"),
          creationDeclared("x-other", other, "other"),
          creationDeclared(
            "d-dropped",
            repository,
            "dropped",
            "Ready",
            "0b5c1d0",
          ),
        ],
      };
    pages += 1;
    return {
      configurations: Array.from({ length: 50 }, (_, row) =>
        creationDeclared(`x-${String(pages)}-${String(row)}`, other, "other"),
      ),
      nextCursor: "more",
    };
  };
}

export const creationInitialization: DraftInitializationResponse = {
  configuration: {
    partition: creationPartition,
    revision: "r3",
    canonical: "{}",
    digest: creationDigest,
  },
  fence: { projectSequence: 41, configurationDigest: creationDigest },
  defaults: {
    dependencies: [],
    program: [{ key: 1, evaluators: [{ key: 1 }] }],
  },
  choices: {
    programStagesMax: 2,
    evaluatorsMax: 3,
  },
  dependencyCandidates: [7, 8],
  dependencyCandidatesTruncated: false,
};

export const creationDraft: DraftResponse = {
  partition: creationPartition,
  ticket: 12,
  authoringVersion: 3,
  state: "Draft",
  configurationRevision: "r3",
  authoring: creationInitialization.defaults,
};

export const creationBody: TicketCreationRequest["body"] = {
  configurationRevision: creationInitialization.configuration.revision,
  configurationDigest: creationInitialization.fence.configurationDigest,
  expectedProjectSequence: creationInitialization.fence.projectSequence,
  authoring: creationInitialization.defaults,
  brief: { intent: "ship it", links: [] },
};

export const creationPush = {
  kind: "GitMerge",
  mode: "Push",
  policy: "Direct",
} as const satisfies FinalizationChoice;
export const creationPullRequestMerge = {
  kind: "GitMerge",
  mode: "PullRequestMerge",
  policy: "Direct",
} as const satisfies FinalizationChoice;
export const creationPullRequest = {
  kind: "PullRequest",
} as const satisfies FinalizationChoice;
export const creationNone = {
  kind: "None",
} as const satisfies FinalizationChoice;

export function creationBinding(
  repository: string,
  mode: BriefFinalizationMode = "Push",
  retiredAt?: string,
): ProjectRepositoryResponse {
  return {
    repository,
    boundAt: "2026-08-26T00:00:00Z",
    landing: { mode },
    finalization: repositoryFinalizationOfLanding({ mode }),
    pipelinesWritable: false,
    pipelinesRunnable: false,
    ...(retiredAt === undefined ? {} : { retiredAt }),
  };
}

export function creationBootstrapRevision(repository: string): string {
  return `${bootstrapConfigurationRevisionPrefix}${repository}`;
}

export function creationListed(
  binding: ProjectRepositoryResponse,
  held?: "Imported" | "Bootstrapped",
): ProjectRepositoryListedResponse {
  if (held === undefined) return { ...binding, configured: false };
  return {
    ...binding,
    configured: true,
    configurationsHeld:
      held === "Imported"
        ? { result: "Imported", count: 2 }
        : {
            result: "Bootstrapped",
            revision: creationBootstrapRevision(binding.repository),
          },
  };
}

export function creationOffer(
  listed: ConfigurationSummary = creationSummary("r3", "Ready"),
  over: Partial<DraftInitializationResponse> = {},
): CreationOffer {
  return {
    name: creationConfigurationName(listed),
    listed,
    initialization: {
      ...creationInitialization,
      ...over,
      configuration: {
        ...creationInitialization.configuration,
        revision: listed.revision,
        ...(listed.version === undefined ? {} : { version: listed.version }),
      },
    },
  };
}

export const creationOffers: readonly CreationOffer[] = [creationOffer()];

export function creationForm(
  over: Partial<TicketCreationForm> = {},
  repositories: readonly ProjectRepositoryResponse[] = [],
): TicketCreationForm {
  return {
    ...creationFormFrom(creationOffers, repositories),
    intent: "ship it",
    ...over,
  };
}

export const creationYamlKeptUnasked =
  "title: Ship it\nintent: |-\n  do it\nbranch:\nfinalization:\n  kind: GitMerge\n  mode: Push\n  target:\n  policy: Direct\ndependencies:\n  - 7\nprogram:\n  - evaluators: 2\n  - evaluators: 1\n";

export const creationCatalogCanonical = JSON.stringify({
  version: 2,
  image: "an-image",
  workloads: {
    build: {
      runner: "Agent",
      prompt: { path: "prompts/build.md", text: "Build it.\nTest it." },
      worker: { mode: { type: "SingleAgent", agent: "Claude", arguments: [] } },
    },
    quick: {
      runner: "Agent",
      prompt: { text: "Do it fast." },
      worker: {
        mode: {
          type: "SingleAgent",
          agent: "Codex",
          arguments: [],
          model: "gpt-5-codex",
        },
      },
    },
    gates: { runner: "Commands", commands: ["npm test"] },
    review: {
      runner: "Agent",
      purpose: "Review",
      prompt: { text: "Review it." },
      worker: { mode: { type: "SingleAgent", agent: "Claude", arguments: [] } },
    },
  },
  plans: {
    review: [{ name: "review", evaluators: ["review"] }],
    gated: [
      { name: "review", evaluators: ["review", "review"] },
      { name: "gates", evaluators: ["gates"] },
    ],
  },
  finalizers: {
    land: {},
    proposed: { landing: { mode: "PullRequest" } },
  },
  defaults: { work: "build", evaluation: "review", finalization: "land" },
});

export const creationCatalogStagesNamedCanonical = JSON.stringify({
  ...(JSON.parse(creationCatalogCanonical) as object),
  plans: {
    review: [{ name: "review", evaluators: ["review"] }],
    gated: [
      { name: "Code Review", evaluators: ["review", "review"] },
      { name: "Checks · étape 2", evaluators: ["gates"] },
    ],
  },
});

export function creationCatalogOffer(
  listed: ConfigurationSummary = creationSummary("c1", "Ready"),
): CreationOffer {
  const offer = creationOffer(listed, {
    choices: { programStagesMax: 1, evaluatorsMax: 3 },
  });
  return {
    ...offer,
    initialization: {
      ...offer.initialization,
      configuration: {
        ...offer.initialization.configuration,
        canonical: creationCatalogCanonical,
      },
    },
  };
}

export function creationGatedOffer(
  listed: ConfigurationSummary = creationSummary("c1", "Ready"),
  canonical: string = creationCatalogCanonical,
): CreationOffer {
  const offer = creationCatalogOffer(listed);
  const catalog = JSON.parse(canonical) as {
    defaults: Record<string, string>;
  };
  catalog.defaults["evaluation"] = "gated";
  return {
    ...offer,
    initialization: configurationCatalogInitialization(
      {
        ...offer.initialization,
        configuration: {
          ...offer.initialization.configuration,
          canonical: JSON.stringify(catalog),
        },
      },
      undefined,
    ),
  };
}

export function editReadAnswered(
  url: string,
  held: {
    readonly repository: string;
    readonly draft: unknown;
    readonly ticket: { readonly sequence: number };
  },
): Response {
  const { draft, ticket } = held;
  if (url.endsWith("/repositories?reach=false"))
    return answer({
      repositories: [
        creationListed(creationBinding(held.repository), "Imported"),
      ],
    });
  if (url.includes("/drafts/")) return answer(draft);
  if (url.includes("/tickets/")) return answer(ticket);
  return answer({
    partition: creationPartition,
    sequence: 43,
    tickets: [{ ...ticket, sequence: 43, revision: 3 }],
  });
}
