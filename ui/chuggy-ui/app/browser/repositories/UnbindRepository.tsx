import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ProjectRepositoryResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { apiRetireProjectRepository } from "../../core/apiRoutes.ts";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import { projectRepositoriesInvalidated } from "../../core/projectQueries.ts";
import {
  repositoryUnbindNote,
  repositoryUnbindQuestion,
} from "../../core/projectRepositories.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Notice } from "../ui/Notice.tsx";

export interface RepositoryUnbinding {
  readonly asking: string | undefined;
  readonly busy: boolean;
  readonly note: string | undefined;
  readonly press: (repository: string) => void;
  readonly cancel: () => void;
  readonly send: (repository: string) => void;
}

function repositoryUnbindWrite(
  partition: PartitionIdentity,
): ConsoleWrite<string, ProjectRepositoryResponse> {
  return {
    mutationKey: consoleWriteKey(
      "repository-unbind",
      partition.tenant,
      partition.project,
    ),
    write: (ports, repository) =>
      apiRetireProjectRepository(ports, partition, { repository }),
    refusal: repositoryUnbindNote,
    landed: (client) => projectRepositoriesInvalidated(client, partition),
  };
}

export function useRepositoryUnbinding(
  partition: PartitionIdentity,
  drawn: boolean,
): RepositoryUnbinding {
  const unbinding = useConsoleWrite(repositoryUnbindWrite(partition), {
    drawn,
  });
  const [asking, setAsking] = useState<string | undefined>(undefined);
  const asked = (repository: string | undefined): void => {
    unbinding.reset();
    setAsking(repository);
  };
  const standing =
    unbinding.isPending || unbinding.error !== null
      ? unbinding.variables
      : undefined;
  return {
    asking: asking ?? standing,
    busy: unbinding.isPending,
    note: unbinding.error?.message,
    press: asked,
    cancel: () => {
      asked(undefined);
    },
    send: (repository) => {
      unbinding.mutate(repository, {
        onSuccess: () => {
          setAsking(undefined);
        },
      });
    },
  };
}

export function UnbindPress(props: {
  readonly repository: string;
  readonly unbinding: RepositoryUnbinding;
}): ReactNode {
  const text = useCopyText();
  const unbinding = props.unbinding;
  return (
    <Button
      variant="quiet"
      size="sm"
      disabled={unbinding.busy || unbinding.asking !== undefined}
      onClick={() => {
        unbinding.press(props.repository);
      }}
    >
      {text({ id: "repositories-unbind" })}
    </Button>
  );
}

export function UnbindAsked(props: {
  readonly unbinding: RepositoryUnbinding;
}): ReactNode {
  const text = useCopyText();
  const unbinding = props.unbinding;
  const repository = unbinding.asking;
  if (repository === undefined) return null;
  const asked = repositoryUnbindQuestion(repository);
  return (
    <div className="ms-auto grid w-full max-w-aside gap-2">
      <Confirm
        question={text(asked.question)}
        confirm={text({ id: "repositories-unbind" })}
        busy={unbinding.busy}
        onConfirm={() => {
          unbinding.send(repository);
        }}
        onCancel={unbinding.cancel}
      >
        {text(asked.line)}
      </Confirm>
      {unbinding.note === undefined ? null : (
        <Notice tone="danger" inline role="status" detail={unbinding.note} />
      )}
    </div>
  );
}
