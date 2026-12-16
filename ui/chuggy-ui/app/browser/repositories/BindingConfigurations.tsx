import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { apiConfigureProjectRepository } from "../../core/apiRoutes.ts";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import { copyOrDataText } from "../../core/copy.ts";
import { projectAbilityRefused } from "../../core/projectAbilities.ts";
import { projectRepositoriesInvalidated } from "../../core/projectQueries.ts";
import {
  repositoryConfigureStatus,
  type RepositoryStepStatus,
} from "../../core/projectRepositories.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";
import { useProjectAbilities } from "../projectAbilities.tsx";
import { Button } from "../ui/Button.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";

const bindingConfigurationsDeferred: RepositoryStepStatus = {
  status: { id: "repositories-deferred" },
  retry: true,
};

function bindingConfigurationsRetryWrite(
  partition: PartitionIdentity,
  repository: string,
): ConsoleWrite<undefined, RepositoryStepStatus> {
  return {
    mutationKey: consoleWriteKey(
      "repository-configure",
      partition.tenant,
      partition.project,
      repository,
    ),
    write: async (ports) => {
      const answered = await apiConfigureProjectRepository(ports, partition, {
        repository,
      });
      const retired =
        answered.outcome === "Conflict" &&
        answered.code === "RepositoryRetired";
      if (answered.outcome !== "Ok" && !retired) return answered;
      return { outcome: "Ok", value: repositoryConfigureStatus(answered) };
    },
    refusal: (failure) => repositoryConfigureStatus(failure).status,
    landed: (client) => projectRepositoriesInvalidated(client, partition),
  };
}

function useBindingConfigurationsRetry(
  partition: PartitionIdentity,
  repository: string,
): {
  readonly status: RepositoryStepStatus;
  readonly busy: boolean;
  readonly retry: () => void;
} {
  const retrying = useConsoleWrite(
    bindingConfigurationsRetryWrite(partition, repository),
    { drawn: true },
  );
  const answered: RepositoryStepStatus | undefined = retrying.isPending
    ? undefined
    : retrying.error === null
      ? retrying.data
      : { status: retrying.error.message, retry: true };
  const [last, setLast] = useState(bindingConfigurationsDeferred);
  if (
    answered !== undefined &&
    (answered.status !== last.status || answered.retry !== last.retry)
  )
    setLast(answered);
  return {
    status: answered ?? last,
    busy: retrying.isPending,
    retry: () => {
      retrying.mutate(undefined);
    },
  };
}

export function BindingConfigurations(props: {
  readonly partition: PartitionIdentity;
  readonly repository: string;
}): ReactNode {
  const text = useCopyText();
  const step = useBindingConfigurationsRetry(props.partition, props.repository);
  const abilities = useProjectAbilities(props.partition);
  return (
    <>
      <span role="status">
        <StatusBadge tone="parked" size="small">
          {copyOrDataText(text, step.status.status)}
        </StatusBadge>
      </span>
      {step.status.retry && !projectAbilityRefused(abilities, "administer") ? (
        <Button
          size="sm"
          variant="quiet"
          busy={step.busy}
          disabled={step.busy}
          onClick={step.retry}
        >
          {text({ id: "repositories-retry" })}
        </Button>
      ) : null}
    </>
  );
}
