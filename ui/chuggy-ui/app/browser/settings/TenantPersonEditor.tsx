import { useId, useState } from "react";
import type { ReactNode } from "react";

import type {
  AccessTenantAbilities,
  AccessTenantPerson,
} from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { ApiPorts, ApiResult } from "../../core/apiRequest.ts";
import {
  apiGrantHostedRuns,
  apiGrantPersonalRunners,
  apiGrantProjectRole,
  apiGrantTenantRole,
  apiGrantUnscopedChat,
  apiRemoveHostedRuns,
  apiRemovePersonalRunners,
  apiRemoveProjectRole,
  apiRemoveTenantRole,
  apiRemoveUnscopedChat,
} from "../../core/accessRoutes.ts";
import {
  ConsoleWriteProgress,
  consoleWriteKey,
} from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import type { CopyText } from "../../core/copy.ts";
import {
  accessFailureLabel,
  tenantPersonBoxChecked,
  tenantPersonChangeAsks,
  tenantPersonName,
  tenantRunnerRemovalOffered,
  tenantPersonProjectBox,
  tenantPersonProjectDrawn,
  tenantPersonQuestion,
  tenantPersonWorkspaceBoxes,
} from "../../core/tenantPeople.ts";
import type {
  TenantPersonBox,
  TenantPersonChange,
} from "../../core/tenantPeople.ts";
import { useConsoleWrite, useConsoleWriteProgress } from "../consoleWrite.tsx";
import { Button } from "../ui/Button.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { tenantPeopleReread } from "./tenantPeopleResource.ts";
import { TenantPersonRunner } from "./TenantPersonRunner.tsx";
import { TenantProjectsGrid } from "./TenantProjectsGrid.tsx";

function tenantPersonChangeSent(
  ports: ApiPorts,
  tenant: string,
  subject: string,
  change: TenantPersonChange,
): Promise<ApiResult<undefined>> {
  if (change.scope === "HostedRuns")
    return change.held
      ? apiRemoveHostedRuns(ports, tenant, subject)
      : apiGrantHostedRuns(ports, tenant, subject);
  if (change.scope === "PersonalRunners")
    return change.held
      ? apiRemovePersonalRunners(ports, tenant, subject)
      : apiGrantPersonalRunners(ports, tenant, subject);
  if (change.scope === "UnscopedChat")
    return change.held
      ? apiRemoveUnscopedChat(ports, tenant, subject)
      : apiGrantUnscopedChat(ports, tenant, subject);
  if (change.scope === "Tenant")
    return change.held
      ? apiRemoveTenantRole(ports, tenant, subject, change.role)
      : apiGrantTenantRole(ports, tenant, subject, change.role);
  return change.held
    ? apiRemoveProjectRole(ports, tenant, change.project, subject, change.role)
    : apiGrantProjectRole(ports, tenant, change.project, subject, change.role);
}

interface TenantPersonChanging {
  readonly sending: TenantPersonChange | undefined;
  readonly unanswered: boolean;
  readonly note: string | undefined;
  readonly asking: TenantPersonChange | undefined;
  readonly begin: () => void;
  readonly press: (change: TenantPersonChange) => void;
  readonly send: (change: TenantPersonChange) => void;
  readonly cancel: () => void;
}

interface TenantPersonChangePressed {
  readonly change: TenantPersonChange;
  readonly progress: ConsoleWriteProgress<"Answered">;
}

function tenantPersonChangeWrite(
  tenant: string,
  subject: string,
  text: CopyText,
): ConsoleWrite<TenantPersonChangePressed, undefined> {
  return {
    mutationKey: consoleWriteKey("tenant-person-change", tenant, subject),
    write: async (ports, pressed, client) => {
      const answered = await tenantPersonChangeSent(
        ports,
        tenant,
        subject,
        pressed.change,
      );
      pressed.progress.report("Answered");
      if (answered.outcome !== "Ok") void tenantPeopleReread(client, tenant);
      return answered;
    },
    refusal: (failure) => text(accessFailureLabel(failure)),
    landed: (client) => tenantPeopleReread(client, tenant),
  };
}

function useTenantPersonChange(
  tenant: string,
  person: AccessTenantPerson,
  open: boolean,
): TenantPersonChanging {
  const text = useCopyText();
  const writing = useConsoleWrite(
    tenantPersonChangeWrite(tenant, person.subject, text),
    { drawn: open },
  );
  const answered =
    useConsoleWriteProgress(writing.variables?.progress) === "Answered";
  const [asking, setAsking] = useState<TenantPersonChange | undefined>(
    undefined,
  );
  const send = (change: TenantPersonChange): void => {
    writing.mutate(
      { change, progress: new ConsoleWriteProgress() },
      {
        onSettled: () => {
          setAsking(undefined);
        },
      },
    );
  };
  return {
    sending: writing.isPending ? writing.variables?.change : undefined,
    unanswered: writing.isPending && !answered,
    note: writing.error?.message,
    asking: writing.isPending && answered ? undefined : asking,
    send,
    begin: () => {
      setAsking(undefined);
      writing.reset();
    },
    press: (change) => {
      if (tenantPersonChangeAsks(person, change)) setAsking(change);
      else send(change);
    },
    cancel: () => {
      setAsking(undefined);
    },
  };
}

function tenantPersonChangeHeld(changing: TenantPersonChanging): boolean {
  return changing.asking !== undefined || changing.sending !== undefined;
}

function TenantPersonWorkspace(props: {
  readonly boxes: readonly TenantPersonBox[];
  readonly changing: TenantPersonChanging;
}): ReactNode {
  const text = useCopyText();
  const labelled = useId();
  const changing = props.changing;
  if (props.boxes.length === 0) return null;
  return (
    <div role="group" aria-labelledby={labelled} className="grid gap-2">
      <span id={labelled} className="text-sm text-ink-3">
        {text({ id: "settings-people-workspace" })}
      </span>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {props.boxes.map((box) => (
          <Checkbox
            key={box.label.id}
            label={text(box.label)}
            checked={tenantPersonBoxChecked(box, changing.sending)}
            disabled={!box.offered}
            held={tenantPersonChangeHeld(changing)}
            onChange={() => {
              changing.press(box.change);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function TenantPersonAsked(props: {
  readonly changing: TenantPersonChanging;
}): ReactNode {
  const text = useCopyText();
  const changing = props.changing;
  const asking = changing.asking;
  if (asking === undefined) return null;
  const asked = tenantPersonQuestion(asking);
  return (
    <Confirm
      question={text(asked.question)}
      confirm={text({ id: "settings-remove" })}
      busy={changing.sending !== undefined}
      onConfirm={() => {
        changing.send(asking);
      }}
      onCancel={changing.cancel}
    >
      {text(asked.line)}
    </Confirm>
  );
}

function TenantPersonEditorBody(props: {
  readonly tenant: string;
  readonly person: AccessTenantPerson;
  readonly projects: readonly string[];
  readonly abilities: AccessTenantAbilities | undefined;
  readonly changing: TenantPersonChanging;
}): ReactNode {
  const text = useCopyText();
  const { person, abilities, changing } = props;
  return (
    <div className="grid gap-5" aria-busy={changing.sending !== undefined}>
      <p className="m-0 text-sm text-ink-3">
        {text({ id: "settings-people-applied" })}
      </p>
      <TenantPersonWorkspace
        boxes={tenantPersonWorkspaceBoxes(abilities, person)}
        changing={changing}
      />
      <TenantPersonAsked changing={changing} />
      {tenantRunnerRemovalOffered(abilities) ? (
        <TenantPersonRunner
          tenant={props.tenant}
          subject={person.subject}
          name={tenantPersonName(person).name}
        />
      ) : null}
      <TenantProjectsGrid
        tenant={props.tenant}
        projects={props.projects.filter((project) =>
          tenantPersonProjectDrawn(abilities, person, project),
        )}
        box={(project, role) => {
          const box = tenantPersonProjectBox(abilities, person, project, role);
          if (box === undefined) return undefined;
          return {
            checked: tenantPersonBoxChecked(box, changing.sending),
            disabled: !box.offered,
            held: tenantPersonChangeHeld(changing),
          };
        }}
        onToggle={(project, role) => {
          const box = tenantPersonProjectBox(abilities, person, project, role);
          if (box !== undefined) changing.press(box.change);
        }}
      />
    </div>
  );
}

export function TenantPersonEditor(props: {
  readonly tenant: string;
  readonly person: AccessTenantPerson;
  readonly projects: readonly string[];
  readonly abilities: AccessTenantAbilities | undefined;
}): ReactNode {
  const text = useCopyText();
  const [open, setOpen] = useState(false);
  const changing = useTenantPersonChange(props.tenant, props.person, open);
  const name = tenantPersonName(props.person).name;
  const busy = changing.unanswered;
  return (
    <Dialog
      size="form"
      title={name}
      trigger={text({ id: "settings-edit" })}
      triggerNamed={text({ id: "settings-people-edit-named", args: { name } })}
      triggerVariant="quiet"
      open={open}
      onOpenChange={(opened) => {
        if (opened) changing.begin();
        setOpen(opened);
      }}
      busy={busy}
      note={changing.note}
      foot={
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            setOpen(false);
          }}
        >
          {text({ id: "settings-done" })}
        </Button>
      }
    >
      <TenantPersonEditorBody
        tenant={props.tenant}
        person={props.person}
        projects={props.projects}
        abilities={props.abilities}
        changing={changing}
      />
    </Dialog>
  );
}
