import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  ForgeInstallationResponse,
  ProjectRepositoryListedResponse,
  ProjectRepositoryWorkerReachResponse,
} from "../../../../src/contract/responses.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import { instantFigure } from "../core/figures.ts";
import {
  forgePortalInstallations,
  forgeWorkerInstallations,
} from "../core/forgeInstallation.ts";
import type { ForgeReturnWord } from "../core/forgeReturn.ts";
import { projectAbilityRefused } from "../core/projectAbilities.ts";
import {
  repositoryAddable,
  repositoryAddClosedPath,
  repositoryAddHow,
  repositoryAddLeads,
  repositoryAddOpened,
  repositoryHost,
  repositoryLabel,
  repositoryOffersLine,
  repositoryStepCurrent,
  repositoryStepLabels,
  repositorySteps,
} from "../core/projectRepositories.ts";
import type {
  RepositoryOffersLine,
  RepositoryStep,
} from "../core/projectRepositories.ts";
import {
  projectForgeAppsQuery,
  projectRepositoriesQuery,
  projectRepositoriesReachUnaskedQuery,
} from "../core/projectQueries.ts";
import {
  repositoryConnectAskedOf,
  repositoryConnectPath,
  repositoryConnectUnasked,
} from "../core/repositoryConnect.ts";
import type { RepositoryConnectAsked } from "../core/repositoryConnect.ts";
import { forgeInstallationsQuery } from "../core/tenantQueries.ts";
import type { WorkRunner } from "../core/workRunner.ts";
import { settingsRoutes } from "../core/settingsNav.ts";
import { usePanelState } from "./api.ts";
import { PanelUnready } from "./DataPanel.tsx";
import { useNowMs } from "./Freshness.tsx";
import { currentAnchor, currentPath } from "./ports.ts";
import { useProjectAbilities } from "./projectAbilities.tsx";
import { AddRepository } from "./repositories/AddRepository.tsx";
import { BindingConfigurations } from "./repositories/BindingConfigurations.tsx";
import { BindingWorkerReach } from "./repositories/BindingWorkerReach.tsx";
import { ConnectGithub } from "./repositories/ConnectGithub.tsx";
import {
  ForgeReturned,
  useForgeReturned,
} from "./repositories/ForgeReturned.tsx";
import { InstallLink } from "./repositories/InstallLink.tsx";
import { repositoryRoutePath } from "./repositories/RepositoryPage.tsx";
import {
  UnbindAsked,
  UnbindPress,
  useRepositoryUnbinding,
} from "./repositories/UnbindRepository.tsx";
import type { RepositoryUnbinding } from "./repositories/UnbindRepository.tsx";
import { Button } from "./ui/Button.tsx";
import { EmptyState } from "./ui/EmptyState.tsx";
import { Figure } from "./ui/Figure.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PageHeader } from "./ui/PageHeader.tsx";
import { RecordList, RecordRow } from "./ui/RecordList.tsx";
import { Tooltip } from "./ui/Tooltip.tsx";
import { useWorkRunner } from "./workRunner.tsx";

import "./repositories/Repositories.css";

const repositoriesRoutePath = settingsRoutes.project.repositories;

type BindingReaches = ReadonlyMap<
  string,
  ProjectRepositoryWorkerReachResponse | undefined
>;

function BindingRow(props: {
  readonly partition: PartitionIdentity;
  readonly binding: ProjectRepositoryListedResponse;
  readonly workerReach: ProjectRepositoryWorkerReachResponse | undefined;
  readonly nowMs: number;
  readonly unbinding: RepositoryUnbinding | undefined;
}): ReactNode {
  const text = useCopyText();
  const binding = props.binding;
  return (
    <RecordRow
      title={repositoryLabel(binding.repository)}
      link={{
        to: repositoryRoutePath,
        params: { ...props.partition, repository: binding.repository },
      }}
      level={2}
      meta={
        <>
          <Tooltip trigger="abbreviation" text={binding.repository}>
            <span>
              {repositoryHost(binding.repository) ?? binding.repository}
            </span>
          </Tooltip>
          <span className="flex items-center gap-1">
            {text({ id: "repositories-bound" })}
            <Figure figure={instantFigure(binding.boundAt, props.nowMs)} />
          </span>
        </>
      }
      foot={
        <>
          <span className="repositories-attention">
            {binding.configured ? null : (
              <BindingConfigurations
                partition={props.partition}
                repository={binding.repository}
              />
            )}
            {props.workerReach === undefined ? null : (
              <BindingWorkerReach reach={props.workerReach} />
            )}
          </span>
          {props.unbinding === undefined ? null : (
            <span className="ms-auto">
              <UnbindPress
                repository={binding.repository}
                unbinding={props.unbinding}
              />
            </span>
          )}
        </>
      }
    />
  );
}

function useBindingUnbinding(
  partition: PartitionIdentity,
  listed: boolean,
): RepositoryUnbinding | undefined {
  const refused = projectAbilityRefused(
    useProjectAbilities(partition),
    "administer",
  );
  const unbinding = useRepositoryUnbinding(partition, listed && !refused);
  return refused ? undefined : unbinding;
}

function BindingList(props: {
  readonly partition: PartitionIdentity;
  readonly bindings: readonly ProjectRepositoryListedResponse[];
  readonly reaches: BindingReaches | undefined;
}): ReactNode {
  const text = useCopyText();
  const nowMs = useNowMs();
  const unbinding = useBindingUnbinding(
    props.partition,
    props.bindings.length > 0,
  );
  if (props.bindings.length === 0)
    return <EmptyState label={text({ id: "repositories-none" })} />;
  return (
    <>
      <RecordList label={text({ id: "repositories-bound-caption" })}>
        {props.bindings.map((binding) => (
          <BindingRow
            key={binding.repository}
            partition={props.partition}
            binding={binding}
            workerReach={props.reaches?.get(binding.repository)}
            nowMs={nowMs}
            unbinding={unbinding}
          />
        ))}
      </RecordList>
      {unbinding === undefined ? null : <UnbindAsked unbinding={unbinding} />}
    </>
  );
}

function RepositoryStepAction(props: {
  readonly tenant: string;
  readonly step: RepositoryStep;
  readonly onAdd: () => void;
}): ReactNode {
  const text = useCopyText();
  switch (props.step) {
    case "Connect":
      return (
        <ConnectGithub
          tenant={props.tenant}
          returnPath={currentPath()}
          variant="primary"
        />
      );
    case "InstallWorker":
      return (
        <InstallLink
          tenant={props.tenant}
          returnPath={currentPath()}
          app="worker"
          variant="primary"
        />
      );
    case "Add":
      return (
        <Button size="sm" variant="primary" onClick={props.onAdd}>
          {text({ id: "repositories-add" })}
        </Button>
      );
  }
}

function RepositoryStepsDrawn(props: {
  readonly tenant: string;
  readonly current: RepositoryStep;
  readonly line: RepositoryOffersLine | undefined;
  readonly onAdd: () => void;
}): ReactNode {
  const text = useCopyText();
  const at = repositorySteps.indexOf(props.current);
  return (
    <ol
      className="repository-steps"
      aria-label={text({ id: "repositories-steps" })}
    >
      {repositorySteps.map((step, index) => (
        <li
          key={step}
          className="repository-step"
          aria-current={index === at ? "step" : undefined}
        >
          <span className="repository-step-body">
            <span className="repository-step-said">
              {index === at
                ? text(props.line?.status ?? repositoryAddHow)
                : text(repositoryStepLabels[step])}
            </span>
            {index < at ? (
              <span className="repository-step-done">
                {text({ id: "repositories-step-done" })}
              </span>
            ) : null}
            {index === at ? (
              <RepositoryStepAction
                tenant={props.tenant}
                step={step}
                onAdd={props.onAdd}
              />
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

function RepositoryOffers(props: {
  readonly tenant: string;
  readonly line: RepositoryOffersLine | undefined;
  readonly current: RepositoryStep | undefined;
  readonly onAdd: () => void;
}): ReactNode {
  const text = useCopyText();
  if (props.current !== undefined)
    return (
      <RepositoryStepsDrawn
        tenant={props.tenant}
        current={props.current}
        line={props.line}
        onAdd={props.onAdd}
      />
    );
  if (props.line === undefined) return null;
  return <Notice tone="parked" inline detail={text(props.line.status)} />;
}

function usePicker(returned: ForgeReturnWord | undefined): {
  readonly open: boolean;
  readonly asked: RepositoryConnectAsked;
  readonly opened: (open: boolean) => void;
  readonly bound: () => void;
} {
  const navigate = useNavigate();
  const [asked, setAsked] = useState(() =>
    repositoryConnectAskedOf(currentPath()),
  );
  const [open, setOpen] = useState(() =>
    repositoryAddOpened(
      currentAnchor(),
      returned,
      asked.repository !== undefined,
    ),
  );
  const left = (): void => {
    const path = repositoryAddClosedPath(
      repositoryConnectPath(currentPath(), repositoryConnectUnasked),
      currentAnchor(),
    );
    if (path !== undefined)
      void navigate({ href: path, replace: true, resetScroll: false });
  };
  return {
    asked,
    open,
    opened: (next) => {
      setOpen(next);
      if (next) return;
      setAsked(repositoryConnectUnasked);
      left();
    },
    bound: left,
  };
}

function RepositoriesSection(props: {
  readonly partition: PartitionIdentity;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly bindings: readonly ProjectRepositoryListedResponse[] | undefined;
  readonly reaches: BindingReaches | undefined;
  readonly line: RepositoryOffersLine | undefined;
  readonly addable: boolean;
  readonly returned: ForgeReturnWord | undefined;
  readonly unready: ReactNode;
  readonly runner: WorkRunner;
}): ReactNode {
  const text = useCopyText();
  const bindings = props.bindings?.filter(
    (binding) => binding.retiredAt === undefined,
  );
  const picker = usePicker(props.returned);
  const portal = forgePortalInstallations(props.installations);
  const current = repositoryStepCurrent(
    props.line,
    repositoryAddLeads({
      bindings,
      installations: props.installations,
      line: props.line,
    }),
  );
  const add = {
    label: text({ id: "repositories-add" }),
    onPress: () => {
      picker.opened(true);
    },
    disabled: !props.addable,
  };
  return (
    <>
      <PageHeader
        title={text({ id: "repositories-title" })}
        description={text({ id: "repositories-about" })}
        {...(current === undefined ? { primary: add } : { secondary: [add] })}
      />
      <AddRepository
        partition={props.partition}
        installations={portal}
        workers={forgeWorkerInstallations(props.installations)}
        bound={bindings ?? []}
        runner={props.runner}
        addable={props.addable}
        asked={picker.asked}
        returned={props.returned}
        open={picker.open}
        onOpenChange={picker.opened}
        onBound={picker.bound}
      />
      <ForgeReturned word={props.returned} />
      <RepositoryOffers
        tenant={props.partition.tenant}
        line={props.line}
        current={current}
        onAdd={add.onPress}
      />
      {props.unready}
      {bindings === undefined ? null : (
        <BindingList
          partition={props.partition}
          bindings={bindings}
          reaches={props.reaches}
        />
      )}
    </>
  );
}

export function RepositoriesPage(): ReactNode {
  const params = useParams({ from: repositoriesRoutePath });
  const partition: PartitionIdentity = {
    tenant: params.tenant,
    project: params.project,
  };
  const accounts = usePanelState(forgeInstallationsQuery(partition.tenant));
  const apps = usePanelState(projectForgeAppsQuery(partition));
  const bindings = usePanelState(
    projectRepositoriesReachUnaskedQuery(partition),
  );
  const reached = usePanelState(projectRepositoriesQuery(partition));
  const returned = useForgeReturned(partition.tenant);
  const runner = useWorkRunner(partition, "Reader");
  return (
    <div
      className="repositories-page grid min-w-0 max-w-settings gap-4"
      data-fills-width
    >
      <RepositoriesSection
        partition={partition}
        installations={
          accounts.state === "Ready" ? accounts.value.installations : []
        }
        bindings={
          bindings.state === "Ready" ? bindings.value.repositories : undefined
        }
        reaches={
          reached.state === "Ready"
            ? new Map(
                reached.value.repositories.map((binding) => [
                  binding.repository,
                  binding.workerReach,
                ]),
              )
            : undefined
        }
        line={repositoryOffersLine(accounts, apps)}
        addable={repositoryAddable(accounts, apps)}
        returned={returned}
        unready={<PanelUnready state={bindings} />}
        runner={runner}
      />
    </div>
  );
}
