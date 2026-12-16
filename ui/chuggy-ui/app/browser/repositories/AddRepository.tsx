import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  ForgeInstallationResponse,
  ForgeRepositoryResponse,
  ProjectRepositoryResponse,
} from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { ApiPorts, ApiResult } from "../../core/apiRequest.ts";
import { apiForgeInstallationRepositories } from "../../core/apiRoutes.ts";
import type { ForgeReturnWord } from "../../core/forgeReturn.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  repositoriesTruncated,
  repositoriesWorkerless,
  repositoryChoices,
  repositoriesDrawn,
  repositoryListingsRead,
  repositoryRosterRereadMs,
  repositoryUnlisted,
  repositoryWorkerMissing,
} from "../../core/projectRepositories.ts";
import type {
  ForgeReachable,
  InstallationGrant,
  RepositoryChoice,
  RepositoryDrawn,
} from "../../core/projectRepositories.ts";
import {
  repositoryConnectNamed,
  repositoryNamedLabel,
  repositoryNamedSame,
} from "../../core/repositoryConnect.ts";
import type {
  RepositoryConnectAsked,
  RepositoryNamed,
} from "../../core/repositoryConnect.ts";
import type { WorkRunner } from "../../core/workRunner.ts";
import { forgeReachableQuery } from "../../core/tenantQueries.ts";
import { usePanelState } from "../api.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Input } from "../ui/Input.tsx";
import { Notice } from "../ui/Notice.tsx";
import { SearchableRoster } from "../ui/SearchableRoster.tsx";
import { ConnectRepository } from "./ConnectRepository.tsx";

function reachableOf(
  portal: readonly InstallationGrant[],
  worker: readonly InstallationGrant[] | undefined,
): ForgeReachable {
  return {
    repositories: portal.flatMap((grant) => grant.repositories),
    truncated: portal.some((grant) => grant.truncated),
    workerless:
      worker === undefined ? undefined : repositoriesWorkerless(portal, worker),
  };
}

async function readGrant(
  ports: ApiPorts,
  tenant: string,
  installation: ForgeInstallationResponse,
): Promise<ApiResult<InstallationGrant>> {
  const answered = await apiForgeInstallationRepositories(
    ports,
    tenant,
    installation.installationId,
  );
  if (answered.outcome !== "Ok") return answered;
  return {
    outcome: "Ok",
    value: { account: installation.account, ...answered.value },
  };
}

async function readWorkerGrants(
  ports: ApiPorts,
  tenant: string,
  workers: readonly ForgeInstallationResponse[],
): Promise<readonly InstallationGrant[]> {
  const answered = await repositoryListingsRead(workers, (installation) =>
    readGrant(ports, tenant, installation),
  );
  return answered.flatMap((one) => (one.outcome === "Ok" ? [one.value] : []));
}

async function readPortalGrants(
  ports: ApiPorts,
  tenant: string,
  installations: readonly ForgeInstallationResponse[],
): Promise<ApiResult<readonly InstallationGrant[]>> {
  const answered = await repositoryListingsRead(installations, (installation) =>
    readGrant(ports, tenant, installation),
  );
  const portal: InstallationGrant[] = [];
  for (const one of answered) {
    if (one.outcome !== "Ok") return one;
    portal.push(one.value);
  }
  return { outcome: "Ok", value: portal };
}

async function readReachable(
  ports: ApiPorts,
  tenant: string,
  installations: readonly ForgeInstallationResponse[],
  workers: readonly ForgeInstallationResponse[],
  drawn: (roster: ForgeReachable) => void,
): Promise<ApiResult<ForgeReachable>> {
  const portal = await readPortalGrants(ports, tenant, installations);
  if (portal.outcome !== "Ok") return portal;
  drawn(reachableOf(portal.value, undefined));
  const worker = await readWorkerGrants(ports, tenant, workers);
  return { outcome: "Ok", value: reachableOf(portal.value, worker) };
}

async function rereadReachable(
  ports: ApiPorts,
  tenant: string,
  installations: readonly ForgeInstallationResponse[],
  workers: readonly ForgeInstallationResponse[],
): Promise<ForgeReachable | undefined> {
  const portal = await readPortalGrants(ports, tenant, installations);
  if (portal.outcome !== "Ok") return undefined;
  const worker = await readWorkerGrants(ports, tenant, workers);
  return worker.length === workers.length
    ? reachableOf(portal.value, worker)
    : undefined;
}

function RepositoryChoiceRow(props: {
  readonly choice: RepositoryChoice;
  readonly onChoose: (choice: RepositoryChoice) => void;
}): ReactNode {
  const text = useCopyText();
  const choice = props.choice;
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <Button
        size="sm"
        variant="quiet"
        disabled={!choice.listed}
        onClick={() => {
          props.onChoose(choice);
        }}
      >
        {choice.repository.fullName}
      </Button>
      {choice.listed ? null : (
        <span className="text-sm text-ink-3">{text(repositoryUnlisted)}</span>
      )}
      {choice.bound ? (
        <span className="text-sm text-ink-3">
          {text({ id: "repositories-bound" })}
        </span>
      ) : null}
      {choice.workerless ? (
        <span className="text-sm text-tone-parked">
          {text(repositoryWorkerMissing)}
        </span>
      ) : null}
    </span>
  );
}

function useReachable(
  tenant: string,
  installations: readonly ForgeInstallationResponse[],
  workers: readonly ForgeInstallationResponse[],
): PanelState<ForgeReachable> {
  const client = useQueryClient();
  const [firstDrawn, setFirstDrawn] = useState(false);
  const [rereads, setRereads] = useState(0);
  const query = forgeReachableQuery(
    tenant,
    async (ports, signal, stood) => {
      if (firstDrawn && stood !== undefined) {
        setRereads((made) => made + 1);
        const whole = await rereadReachable(
          ports,
          tenant,
          installations,
          workers,
        );
        return { outcome: "Ok", value: whole ?? stood };
      }
      return readReachable(ports, tenant, installations, workers, (roster) => {
        if (signal.aborted) return;
        client.setQueryData(query.queryKey, roster);
        setFirstDrawn(true);
      });
    },
    firstDrawn ? repositoryRosterRereadMs(rereads) : undefined,
  );
  return usePanelState(query);
}

function useRowsDrawn(
  read: readonly ForgeRepositoryResponse[] | undefined,
): readonly RepositoryDrawn[] {
  const [drawn, setDrawn] = useState<{
    readonly from: readonly ForgeRepositoryResponse[];
    readonly rows: readonly RepositoryDrawn[];
  }>();
  if (read === undefined || read === drawn?.from) return drawn?.rows ?? [];
  const rows = repositoriesDrawn(drawn?.rows ?? [], read);
  setDrawn({ from: read, rows });
  return rows;
}

function ConnectNamed(props: {
  readonly onChoose: (named: RepositoryNamed) => void;
}): ReactNode {
  const text = useCopyText();
  const [typed, setTyped] = useState("");
  const [refused, setRefused] = useState(false);
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const named = repositoryConnectNamed(typed);
        setRefused(named === undefined);
        if (named !== undefined) props.onChoose(named);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          label={text({ id: "repositories-connect-name" })}
          placeholder={text({ id: "repositories-connect-name-hint" })}
          value={typed}
          invalid={refused}
          onChange={(value) => {
            setTyped(value);
            setRefused(false);
          }}
        />
        <Button size="sm" variant="primary" type="submit">
          {text({ id: "repositories-connect-next" })}
        </Button>
      </div>
      {refused ? (
        <Notice
          tone="danger"
          inline
          role="status"
          detail={text({ id: "repositories-connect-name-invalid" })}
        />
      ) : null}
    </form>
  );
}

function ConnectListed(props: {
  readonly partition: PartitionIdentity;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly workers: readonly ForgeInstallationResponse[];
  readonly bound: readonly ProjectRepositoryResponse[];
  readonly onChoose: (named: RepositoryNamed) => void;
}): ReactNode {
  const text = useCopyText();
  const state = useReachable(
    props.partition.tenant,
    props.installations,
    props.workers,
  );
  const drawn = useRowsDrawn(
    state.state === "Ready" ? state.value.repositories : undefined,
  );
  return (
    <>
      <p className="text-sm text-ink-3">
        {text({ id: "repositories-connect-listed" })}
      </p>
      <PanelUnready state={state} />
      {state.state === "Ready" ? (
        <SearchableRoster
          label={text({ id: "repositories-filter" })}
          rows={repositoryChoices(
            drawn,
            props.bound,
            state.value.workerless ?? [],
          )}
          textOf={(choice) => choice.repository.fullName}
          keyOf={(choice) => choice.repository.url}
          renderRow={(choice) => (
            <RepositoryChoiceRow
              choice={choice}
              onChoose={(chosen) => {
                const named = repositoryConnectNamed(
                  chosen.repository.fullName,
                );
                if (named !== undefined) props.onChoose(named);
              }}
            />
          )}
        />
      ) : null}
      {state.state === "Ready" && state.value.truncated ? (
        <Notice tone="parked" inline detail={text(repositoriesTruncated)} />
      ) : null}
    </>
  );
}

function ConnectChoose(props: {
  readonly partition: PartitionIdentity;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly workers: readonly ForgeInstallationResponse[];
  readonly bound: readonly ProjectRepositoryResponse[];
  readonly onChoose: (named: RepositoryNamed) => void;
}): ReactNode {
  const text = useCopyText();
  return (
    <>
      <h3 className="text-md font-strong text-ink-1">
        {text({ id: "repositories-connect-which" })}
      </h3>
      <ConnectNamed onChoose={props.onChoose} />
      {props.installations.length === 0 ? null : <ConnectListed {...props} />}
    </>
  );
}

function AddRepositoryBody(props: {
  readonly partition: PartitionIdentity;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly workers: readonly ForgeInstallationResponse[];
  readonly bound: readonly ProjectRepositoryResponse[];
  readonly runner: WorkRunner;
  readonly asked: RepositoryConnectAsked;
  readonly returned: ForgeReturnWord | undefined;
  readonly onClose: () => void;
  readonly onBound: () => void;
}): ReactNode {
  const [chosen, setChosen] = useState(props.asked.repository);
  if (chosen === undefined)
    return (
      <ConnectChoose
        partition={props.partition}
        installations={props.installations}
        workers={props.workers}
        bound={props.bound}
        onChoose={setChosen}
      />
    );
  return (
    <ConnectRepository
      key={repositoryNamedLabel(chosen)}
      partition={props.partition}
      named={chosen}
      arrival={props.asked.arrival}
      returned={
        props.asked.repository !== undefined &&
        repositoryNamedSame(props.asked.repository, chosen)
          ? props.returned
          : undefined
      }
      runner={props.runner}
      onAnother={() => {
        setChosen(undefined);
      }}
      onDone={props.onClose}
      onBound={props.onBound}
    />
  );
}

export function AddRepository(props: {
  readonly partition: PartitionIdentity;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly workers: readonly ForgeInstallationResponse[];
  readonly bound: readonly ProjectRepositoryResponse[];
  readonly runner: WorkRunner;
  readonly addable: boolean;
  readonly asked: RepositoryConnectAsked;
  readonly returned: ForgeReturnWord | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onBound: () => void;
}): ReactNode {
  const text = useCopyText();
  return (
    <Dialog
      title={text({ id: "repositories-add" })}
      open={props.open && props.addable}
      onOpenChange={props.onOpenChange}
    >
      <AddRepositoryBody
        partition={props.partition}
        installations={props.installations}
        workers={props.workers}
        bound={props.bound}
        runner={props.runner}
        asked={props.asked}
        returned={props.returned}
        onClose={() => {
          props.onOpenChange(false);
        }}
        onBound={props.onBound}
      />
    </Dialog>
  );
}
