import { assertNever } from "../domain/assertNever.ts";
import type {
  CredentialIssued,
  CredentialIssuer,
} from "./credentialIssuers.ts";
import type { RepositoryId } from "./finalizer.ts";
import type { ForgeRepositoryTokens } from "./forgeInstallation.ts";
import type { Partition } from "./projectStore.ts";
import type { ProjectRepositoryLandingStore } from "./repositoryBinding.ts";

export const workflowRunsCredential = "chuggy.github-workflow-runs";

export const workflowRunsCredentialVariable = "GH_TOKEN_FILE";

export const workflowRunsCredentialFile = "token";

export interface WorkflowRunsCredentialOptions {
  readonly tokens: ForgeRepositoryTokens;
  readonly bindings: Pick<ProjectRepositoryLandingStore, "landing">;
}

async function workflowRunsCredentialEnabled(
  bindings: Pick<ProjectRepositoryLandingStore, "landing">,
  partition: Partition,
  repository: RepositoryId,
): Promise<"Enabled" | "NotEnabled" | "Unavailable"> {
  return bindings.landing(partition, repository).then(
    (bound) =>
      bound !== undefined &&
      bound.retiredAt === undefined &&
      bound.pipelinesRunnable
        ? "Enabled"
        : "NotEnabled",
    () => "Unavailable" as const,
  );
}

async function workflowRunsCredentialMinted(
  tokens: ForgeRepositoryTokens,
  partition: Partition,
  repository: RepositoryId,
): Promise<CredentialIssued> {
  const minted = await tokens
    .token(repository, partition, "runPipelines", { unheld: true })
    .catch(() => ({ minted: "Unavailable" }) as const);
  switch (minted.minted) {
    case "Token":
      return {
        issued: "Bundle",
        bundle: {
          credential: workflowRunsCredential,
          files: [
            {
              file: workflowRunsCredentialFile,
              content: { kind: "Secret", secret: minted.token },
            },
          ],
          variables: [
            {
              kind: "Path",
              variable: workflowRunsCredentialVariable,
              file: workflowRunsCredentialFile,
            },
          ],
          expiresAtMs: minted.expiresAtMs,
        },
      };
    case "Denied":
      return { issued: "Absent", reason: "IssuerRefused" };
    case "Unavailable":
      return { issued: "Unavailable" };
    default:
      return assertNever(minted);
  }
}

export function workflowRunsCredentialIssuer(
  options: WorkflowRunsCredentialOptions,
): CredentialIssuer {
  return {
    issue: async (requester, credential) => {
      if (credential !== workflowRunsCredential) return { issued: "NotServed" };
      const repository = requester.repository;
      if (repository === undefined)
        return { issued: "Absent", reason: "IssuerRefused" };
      const enabled = await workflowRunsCredentialEnabled(
        options.bindings,
        requester.partition,
        repository,
      );
      if (enabled === "Unavailable") return { issued: "Unavailable" };
      if (enabled === "NotEnabled")
        return { issued: "Absent", reason: "NotEnabled" };
      return workflowRunsCredentialMinted(
        options.tokens,
        requester.partition,
        repository,
      );
    },
  };
}
