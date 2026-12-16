import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import {
  briefChecksMax,
  briefLinkScheme,
  briefLinksMax,
} from "../../../../src/contract/brief.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  DraftResponse,
  ProjectRepositoryResponse,
} from "../../../../src/contract/responses.ts";
import type { ApiFailure, ApiPorts } from "../core/apiRequest.ts";
import { base64urlFromBytes } from "../core/base64url.ts";
import { readFailedLine } from "../core/failureWords.ts";
import { operationFailureSentence } from "../core/codeSentences.ts";
import { ConsoleWriteProgress, consoleWriteKey } from "../core/consoleWrite.ts";
import type {
  ConsoleWrite,
  ConsoleWriteRefused,
} from "../core/consoleWrite.ts";
import type { ProjectQueryKey } from "../core/projectQueryKeys.ts";
import { FinalizationChoiceFields } from "./FinalizationChoice.tsx";
import { epicPickerMax, epicPickerOptions, epicsQuery } from "../core/epics.ts";
import type { EpicPicked } from "../core/epics.ts";
import { repositoryLabel } from "../core/projectRepositories.ts";
import { configurationsPartialLabel } from "../core/repositoryConfigurations.ts";
import {
  configurationCatalogChoices,
  configurationCatalogSelected,
  configurationCatalogSelection,
} from "../core/configurationCatalog.ts";
import type { CatalogSelected } from "../core/configurationCatalog.ts";
import {
  creationBodyFrom,
  creationBootstrapLine,
  creationBranchFieldHint,
  creationBranchProposed,
  creationCatalogOf,
  creationConfigurationAsked,
  creationConfigurationChosen,
  creationConfigurationLabel,
  creationFormFrom,
  creationFormProposed,
  creationOfferDrawn,
  creationOfferOf,
  creationRepositories,
  creationRepositoryChosen,
  creationSelectionChosen,
  creationStandingOf,
  creationStart,
  creationStepSentence,
  creationSubmitEffect,
  creationSubmitMotion,
  creationTargetBranchFieldHint,
} from "../core/ticketCreation.ts";
import type {
  AuthoringStanding,
  CreationFault,
  CreationField,
  CreationMotion,
  CreationAssembly,
  CreationOffer,
  CreationStart,
  TicketCreationForm,
} from "../core/ticketCreation.ts";
import {
  createAndReleaseTicket,
  creationContextSentence,
  creationDraftHeldSentence,
  creationStaleUnreadSentence,
  creationTicketExistsSentence,
} from "../core/ticketCreationRun.ts";
import { TicketCreationRefused } from "../core/ticketCreationRefused.ts";
import type {
  CreationContext,
  CreationDraftHeld,
  DraftHeld,
  TicketCreationRequest,
  TicketCreationUnmade,
} from "../core/ticketCreationRun.ts";
import { draftFollowCreationHeld } from "../core/draftFollow.ts";
import { ticketDuplicateDroppedSentence } from "../core/ticketDuplicate.ts";
import type { TicketDuplicateSeed } from "../core/ticketDuplicate.ts";
import { operationSubmitting } from "../core/operationFollow.ts";
import type { OperationStep } from "../core/operationFollow.ts";
import { creationContextQuery } from "../core/configurationQueries.ts";
import { usePanelState, useApiPorts } from "./api.ts";
import { useConsoleWrite, useConsoleWriteProgress } from "./consoleWrite.tsx";
import type { ConsoleWriting } from "./consoleWrite.tsx";
import {
  creationDraftHeldAt,
  creationDraftKeptAt,
} from "./creationDraftsHeld.ts";
import { useConsoleDispatch, useConsoleSelector } from "./store.ts";
import type { ConsoleDispatch } from "./store.ts";
import { DataPanel, ReadFailed } from "./DataPanel.tsx";
import {
  ticketConfigurationKept,
  ticketConfigurationStored,
  ticketYamlDuplicateStoreKey,
  ticketYamlForgotten,
  ticketYamlStoreKey,
  useAuthoringGuards,
} from "./editor/authoringGuards.tsx";
import { TicketAuthoring } from "./editor/TicketAuthoring.tsx";
import type { AuthoringFollow } from "./editor/TicketAuthoring.tsx";
import { drawBytes } from "./ports.ts";
import {
  useProjectAbilities,
  useProjectAbilityRead,
} from "./projectAbilities.tsx";
import { operationIdBytesCount } from "../core/operationFollow.ts";
import { DraftScreen } from "./ticket/DraftScreen.tsx";
import { TicketCreationAdvanced } from "./TicketCreationAdvanced.tsx";
import { ConfigurationOverrides } from "./ConfigurationOverrides.tsx";
import {
  overrideDocumentOf,
  overrideFields,
  overridesNestedOf,
} from "../core/ticketOverrides.ts";
import type { OverrideField } from "../core/ticketOverrides.ts";
import {
  creationDisclosedHeld,
  creationFieldDisclosed,
  creationFieldFirstFaulted,
} from "../core/ticketCreationDisclosed.ts";
import { Panel } from "./ui/Panel.tsx";
import { CreationImages } from "./TicketCreationImages.tsx";
import type { CreationImagesApi } from "./TicketCreationImages.tsx";
import { Button } from "./ui/Button.tsx";
import { EmptyState } from "./ui/EmptyState.tsx";
import { Notice } from "./ui/Notice.tsx";
import { FormField } from "./ui/FormField.tsx";
import { Input } from "./ui/Input.tsx";
import { Picker } from "./ui/Picker.tsx";
import type { PickerAction } from "./ui/Picker.tsx";
import { Textarea } from "./ui/Textarea.tsx";
import { Tooltip } from "./ui/Tooltip.tsx";
import { AddRunnerLink, useWorkRunner } from "./workRunner.tsx";
import { useCopyText } from "../copy/CopyProvider.tsx";
import type { Copy, CopyText } from "../core/copy.ts";
import { settingsRoutes } from "../core/settingsNav.ts";

import "./TicketCreation.css";
import "./DataPanel.css";

export type Attempt<Held extends DraftHeld = DraftHeld> =
  | { readonly attempt: "Idle" }
  | { readonly attempt: "Running"; readonly step: OperationStep }
  | {
      readonly attempt: "Failed";
      readonly reason: string;
      readonly held: Held | undefined;
      readonly unread?: ApiFailure | undefined;
    }
  | { readonly attempt: "Stale"; readonly reason: string };

interface FormEdit {
  readonly form: TicketCreationForm;
  readonly onChange: (form: TicketCreationForm) => void;
}

function Fault(props: {
  readonly field: CreationField;
  readonly faults: readonly CreationFault[];
  readonly id?: string;
}): ReactNode {
  const text = useCopyText();
  const found = props.faults.find((fault) => fault.field === props.field);
  return found === undefined ? null : (
    <p id={props.id} className="form-field-error">
      {text(found.reason)}
    </p>
  );
}

function faultParts(
  field: CreationField,
  faults: readonly CreationFault[],
  text: CopyText,
): { readonly error?: string } {
  const found = faults.find((fault) => fault.field === field);
  return found === undefined ? {} : { error: text(found.reason) };
}

function FieldAt(props: {
  readonly field: CreationField;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="creation-at" data-creation-field={props.field}>
      {props.children}
    </div>
  );
}

function ConfigurationLine(props: {
  readonly offer: CreationOffer;
}): ReactNode {
  const text = useCopyText();
  const shaping = creationConfigurationLabel(props.offer);
  return (
    <Tooltip trigger="abbreviation" text={shaping.title}>
      <p className="creation-sole text-ink-3">{text(shaping.text)}</p>
    </Tooltip>
  );
}

type FormDrawn = FormEdit & {
  readonly offers: readonly CreationOffer[];
  readonly repositories: readonly ProjectRepositoryResponse[];
};

function Configuration(
  props: FormDrawn & { readonly faults: readonly CreationFault[] },
): ReactNode {
  const { form, onChange, offers, repositories } = props;
  const text = useCopyText();
  const chosen = creationOfferOf(offers, form.configuration);
  const sole = creationConfigurationAsked(offers, form.configuration)
    ? undefined
    : chosen;
  const bootstrap =
    chosen === undefined ? undefined : creationBootstrapLine(chosen);
  const label = text({ id: "ticket-authoring-configuration" });
  return (
    <FieldAt field="configuration">
      {sole === undefined ? (
        <FormField
          label={label}
          {...faultParts("configuration", props.faults, text)}
        >
          {(field) => (
            <Picker
              label={label}
              field={field}
              value={form.configuration}
              placeholder={text({ id: "ticket-authoring-choose" })}
              hint={chosen?.initialization.configuration.revision}
              options={offers.map((offer) => ({
                value: offer.name,
                text: offer.name,
              }))}
              onChoose={(name) => {
                onChange(
                  creationConfigurationChosen(form, offers, name, repositories),
                );
              }}
            />
          )}
        </FormField>
      ) : (
        <>
          <ConfigurationLine offer={sole} />
          <Fault field="configuration" faults={props.faults} />
        </>
      )}
      {bootstrap === undefined ? null : (
        <Notice tone="info" detail={text(bootstrap)} />
      )}
    </FieldAt>
  );
}

const selectionLabels: Readonly<
  Record<Exclude<keyof CatalogSelected, "configuration">, Copy>
> = {
  work: { id: "ticket-authoring-selection-work" },
  evaluation: { id: "ticket-authoring-selection-evaluation" },
  finalization: { id: "ticket-authoring-selection-finalization" },
};

function Selection(
  props: FormDrawn & { readonly faults: readonly CreationFault[] },
): ReactNode {
  const text = useCopyText();
  const { form, onChange, offers, repositories } = props;
  const catalog = creationCatalogOf(
    creationOfferOf(offers, form.configuration),
  );
  if (catalog === undefined) return null;
  const selected = configurationCatalogSelected(catalog, form.selection);
  const choices = configurationCatalogChoices(catalog, text);
  return (
    <FieldAt field="overrides">
      {(["work", "evaluation", "finalization"] as const).map((part) =>
        choices[part].length === 0 ? null : (
          <FormField key={part} label={text(selectionLabels[part])}>
            {(field) => (
              <Picker
                label={text(selectionLabels[part])}
                field={field}
                value={selected[part] ?? ""}
                placeholder={text({ id: "ticket-authoring-none" })}
                options={choices[part]}
                onChoose={(name) => {
                  onChange(
                    creationSelectionChosen(
                      form,
                      offers,
                      configurationCatalogSelection(catalog, {
                        ...selected,
                        [part]: name,
                      }),
                      repositories,
                    ),
                  );
                }}
              />
            )}
          </FormField>
        ),
      )}
      <Fault field="overrides" faults={props.faults} />
    </FieldAt>
  );
}

type FormFaulted = FormEdit & { readonly faults: readonly CreationFault[] };

function Title(props: FormFaulted): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  return (
    <FieldAt field="title">
      <Input
        labelShown
        label={text({ id: "ticket-authoring-title" })}
        value={form.title}
        placeholder={text({ id: "ticket-authoring-title-placeholder" })}
        {...faultParts("title", props.faults, text)}
        onChange={(title) => {
          onChange({ ...form, title });
        }}
      />
    </FieldAt>
  );
}

function Intent(props: FormFaulted): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  return (
    <FieldAt field="intent">
      <Textarea
        labelShown
        required
        label={text({ id: "ticket-authoring-intent" })}
        value={form.intent}
        placeholder={text({ id: "ticket-authoring-intent-placeholder" })}
        {...faultParts("intent", props.faults, text)}
        onChange={(intent) => {
          onChange({ ...form, intent });
        }}
      />
    </FieldAt>
  );
}

function CreationLines(props: {
  readonly field: CreationField;
  readonly legend: string;
  readonly lineLabel: (number: string) => string;
  readonly placeholder: string;
  readonly addLabel: string;
  readonly lines: readonly string[];
  readonly linesMax: number;
  readonly faults: readonly CreationFault[];
  readonly onLines: (lines: readonly string[]) => void;
}): ReactNode {
  const { lines, onLines } = props;
  const text = useCopyText();
  const errorId = useId();
  const faulted = props.faults.some((fault) => fault.field === props.field);
  return (
    <FieldAt field={props.field}>
      <fieldset className="creation-set">
        <legend className="form-field-label">{props.legend}</legend>
        {lines.map((line, index) => (
          <div key={index} className="creation-line">
            <Input
              label={props.lineLabel(String(index + 1))}
              value={line}
              placeholder={props.placeholder}
              invalid={faulted}
              {...(faulted ? { describedBy: errorId } : {})}
              onChange={(value) => {
                onLines(lines.map((held, at) => (at === index ? value : held)));
              }}
            />
            <Button
              size="sm"
              onClick={() => {
                onLines(lines.filter((_, at) => at !== index));
              }}
            >
              {text({ id: "ticket-authoring-remove" })}
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          disabled={lines.length >= props.linesMax}
          onClick={() => {
            onLines([...lines, ""]);
          }}
        >
          {props.addLabel}
        </Button>
        <Fault field={props.field} faults={props.faults} id={errorId} />
      </fieldset>
    </FieldAt>
  );
}

function Links(props: FormFaulted): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  return (
    <CreationLines
      field="links"
      legend={text({ id: "ticket-authoring-links" })}
      lineLabel={(number) =>
        text({ id: "ticket-authoring-link", args: { number } })
      }
      placeholder={briefLinkScheme}
      addLabel={text({ id: "ticket-authoring-add-link" })}
      lines={form.links}
      linesMax={briefLinksMax}
      faults={props.faults}
      onLines={(links) => {
        onChange({ ...form, links });
      }}
    />
  );
}

function Checks(props: FormFaulted): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  return (
    <CreationLines
      field="checks"
      legend={text({ id: "ticket-authoring-checks" })}
      lineLabel={(number) =>
        text({ id: "ticket-authoring-check", args: { number } })
      }
      placeholder={text({ id: "ticket-authoring-check-placeholder" })}
      addLabel={text({ id: "ticket-authoring-add-check" })}
      lines={form.checks}
      linesMax={briefChecksMax}
      faults={props.faults}
      onLines={(checks) => {
        onChange({ ...form, checks });
      }}
    />
  );
}

function Branch(
  props: FormFaulted & { readonly proposed: string | undefined },
): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  return (
    <FieldAt field="branch">
      <Input
        labelShown
        label={text({ id: "ticket-authoring-branch" })}
        hint={text(creationBranchFieldHint)}
        value={form.branchName}
        placeholder={
          props.proposed ?? text({ id: "ticket-authoring-branch-placeholder" })
        }
        {...faultParts("branch", props.faults, text)}
        onChange={(branchName) => {
          onChange({ ...form, branchName });
        }}
      />
    </FieldAt>
  );
}

function TargetBranch(props: FormFaulted): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  return (
    <FieldAt field="target">
      <Input
        labelShown
        label={text({ id: "ticket-authoring-target-branch" })}
        hint={text(creationTargetBranchFieldHint(form.finalization))}
        value={form.targetBranchName}
        placeholder={text({ id: "ticket-authoring-target-branch-placeholder" })}
        {...faultParts("target", props.faults, text)}
        onChange={(targetBranchName) => {
          onChange({ ...form, targetBranchName });
        }}
      />
    </FieldAt>
  );
}

function Repository(
  props: FormDrawn & { readonly faults: readonly CreationFault[] },
): ReactNode {
  const { form, onChange, offers, repositories } = props;
  const text = useCopyText();
  if (repositories.length === 0) return null;
  const label = text({ id: "ticket-authoring-repository" });
  return (
    <FieldAt field="repository">
      <FormField
        label={label}
        {...faultParts("repository", props.faults, text)}
      >
        {(field) => (
          <Picker
            label={label}
            field={field}
            value={form.repository}
            placeholder={text({ id: "ticket-authoring-choose" })}
            hint={form.repository === "" ? undefined : form.repository}
            options={repositories.map((binding) => ({
              value: binding.repository,
              text: repositoryLabel(binding.repository),
            }))}
            onChoose={(repository) => {
              onChange(
                creationRepositoryChosen(
                  form,
                  repositories,
                  repository,
                  offers,
                ),
              );
            }}
          />
        )}
      </FormField>
    </FieldAt>
  );
}

const epicNone = "none";

function epicChoiceActions(
  text: CopyText,
  after: number | undefined,
  nextAfter: number | undefined,
  setAfter: (after: number | undefined) => void,
): PickerAction[] {
  return [
    ...(nextAfter === undefined
      ? []
      : [
          {
            text: text({ id: "ticket-authoring-epics-more" }),
            onSelect: () => {
              setAfter(nextAfter);
            },
          },
        ]),
    ...(after === undefined
      ? []
      : [
          {
            text: text({ id: "ticket-authoring-epics-first" }),
            onSelect: () => {
              setAfter(undefined);
            },
          },
        ]),
  ];
}

function EpicChoice(
  props: FormEdit & { readonly partition: PartitionIdentity },
) {
  const { form, onChange, partition } = props;
  const text = useCopyText();
  const [after, setAfter] = useState<number | undefined>(undefined);
  const [picked, setPicked] = useState<EpicPicked | undefined>(undefined);
  const state = usePanelState(
    epicsQuery(partition, {
      visibility: "Active",
      sort: "title",
      after,
      limit: epicPickerMax,
    }),
  );
  const page = state.state === "Ready" ? state.value : undefined;
  if (page === undefined && after === undefined) return null;
  const epics = page?.epics ?? [];
  if (epics.length === 0 && after === undefined && form.epic === "")
    return null;
  const label = text({ id: "ticket-authoring-epic" });
  return (
    <FormField label={label}>
      {(field) => (
        <Picker
          label={label}
          field={field}
          value={form.epic === "" ? epicNone : form.epic}
          placeholder={text({ id: "ticket-authoring-none" })}
          options={[
            { value: epicNone, text: text({ id: "ticket-authoring-none" }) },
            ...epicPickerOptions(
              epics,
              picked !== undefined && String(picked.number) === form.epic
                ? picked
                : undefined,
            ),
          ]}
          onChoose={(epic) => {
            setPicked(epics.find((held) => String(held.number) === epic));
            onChange({ ...form, epic: epic === epicNone ? "" : epic });
          }}
          actions={epicChoiceActions(text, after, page?.nextAfter, setAfter)}
        />
      )}
    </FormField>
  );
}

function Finalization(props: FormFaulted): ReactNode {
  const { form, onChange } = props;
  const errorId = useId();
  const faulted = props.faults.some((fault) => fault.field === "finalization");
  return (
    <FieldAt field="finalization">
      <FinalizationChoiceFields
        choice={form.finalization}
        describedBy={faulted ? errorId : undefined}
        onChoose={(finalization) => {
          onChange({ ...form, finalization });
        }}
        row={(label, control) => (
          <div className="form-field">
            <span className="form-field-label">{label}</span>
            {control}
          </div>
        )}
      />
      <Fault field="finalization" faults={props.faults} id={errorId} />
    </FieldAt>
  );
}

export function attemptHeldDraft(
  draft: DraftResponse | undefined,
  motion: CreationMotion,
): Copy | undefined {
  if (draft === undefined || motion !== "Update") return undefined;
  return {
    id: "ticket-authoring-held-draft",
    args: { version: String(draft.authoringVersion) },
  };
}

export function attemptReasonHeld(
  reason: string,
  held: Copy | undefined,
  text: CopyText,
): string {
  return held === undefined
    ? reason
    : text({
        id: "ticket-authoring-joined",
        args: { first: reason, second: held },
      });
}

export function AttemptNote(props: {
  readonly attempt: Attempt;
  readonly motion?: CreationMotion;
}): ReactNode {
  const attempt = props.attempt;
  const motion = props.motion ?? "Release";
  const text = useCopyText();
  switch (attempt.attempt) {
    case "Idle":
      return null;
    case "Running":
      return (
        <p className="panel-note">
          {text(creationStepSentence(attempt.step, motion))}
        </p>
      );
    case "Stale":
      return <p className="panel-absent">{attempt.reason}</p>;
    case "Failed":
      return (
        <>
          {attempt.unread === undefined ? null : (
            <ReadFailed
              subject={text({ id: "ticket-authoring-draft" })}
              failure={attempt.unread}
            />
          )}
          <p className="panel-failed">
            {attemptReasonHeld(
              attempt.reason,
              attemptHeldDraft(attempt.held?.draft, motion),
              text,
            )}
          </p>
        </>
      );
  }
}

function Overrides(
  props: FormEdit & {
    readonly offer: CreationOffer | undefined;
    readonly faults: readonly CreationFault[];
  },
): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  const canonical = props.offer?.initialization.configuration.canonical;
  const document = useMemo(
    () => (canonical === undefined ? undefined : overrideDocumentOf(canonical)),
    [canonical],
  );
  const general = props.faults.filter(
    (fault) => fault.field === "overrides" && fault.override === undefined,
  );
  const faults = new Map<OverrideField, Copy>(
    props.faults.flatMap((fault) =>
      fault.override === undefined ? [] : [[fault.override, fault.reason]],
    ),
  );
  if (canonical === undefined) return null;
  return (
    <FieldAt field="overrides">
      <h4 className="creation-subheading">
        {text({ id: "ticket-authoring-overrides" })}
      </h4>
      <ConfigurationOverrides
        document={document}
        overrides={form.overrides}
        fields={overrideFields}
        faults={faults}
        onChange={(overrides) => {
          onChange({ ...form, overrides });
        }}
      />
      <Fault field="overrides" faults={general} />
    </FieldAt>
  );
}

interface CreationFieldsProps extends FormEdit {
  readonly faults: readonly CreationFault[];
  readonly offers: readonly CreationOffer[];
  readonly partial?: boolean;
  readonly repositories: readonly ProjectRepositoryResponse[];
  readonly branchProposed?: string | undefined;
  readonly api: CreationImagesApi;
  readonly epicChoice?: boolean;
  readonly standing?: AuthoringStanding;
}

function CreationGroup(props: {
  readonly heading: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section className="creation-group">
      <h3 className="creation-group-heading">{props.heading}</h3>
      {props.children}
    </section>
  );
}

function CreationEssentials(props: CreationFieldsProps): ReactNode {
  const text = useCopyText();
  const { faults, form, onChange, offers, repositories } = props;
  const drawing: FormDrawn = { form, onChange, offers, repositories };
  return (
    <>
      <Configuration {...drawing} faults={faults} />
      {props.partial === true ? (
        <p className="text-ink-3 text-sm">{text(configurationsPartialLabel)}</p>
      ) : null}
      <Intent form={form} onChange={onChange} faults={faults} />
      <Repository {...drawing} faults={faults} />
    </>
  );
}

function CreationDetails(props: CreationFieldsProps): ReactNode {
  const text = useCopyText();
  const { faults, form, onChange } = props;
  const drawn = creationOfferDrawn(props.offers, form);
  return (
    <CreationGroup heading={text({ id: "ticket-authoring-group-details" })}>
      <Title form={form} onChange={onChange} faults={faults} />
      {props.epicChoice === true ? (
        <EpicChoice
          form={form}
          onChange={onChange}
          partition={props.api.partition}
        />
      ) : null}
      <Links form={form} onChange={onChange} faults={faults} />
      <FieldAt field="images">
        <CreationImages form={form} onChange={onChange} api={props.api} />
        <Fault field="images" faults={faults} />
      </FieldAt>
      {drawn?.initialization.commandedCheckStage === undefined ? null : (
        <Checks form={form} onChange={onChange} faults={faults} />
      )}
    </CreationGroup>
  );
}

function CreationLanding(props: CreationFieldsProps): ReactNode {
  const text = useCopyText();
  const { faults, form, onChange } = props;
  return (
    <CreationGroup heading={text({ id: "ticket-authoring-group-landing" })}>
      <Branch
        form={form}
        onChange={onChange}
        faults={faults}
        proposed={props.branchProposed}
      />
      <Finalization form={form} onChange={onChange} faults={faults} />
      {form.finalization.kind === "None" ? null : (
        <TargetBranch form={form} onChange={onChange} faults={faults} />
      )}
    </CreationGroup>
  );
}

function CreationStages(props: CreationFieldsProps): ReactNode {
  const text = useCopyText();
  const { faults, form, onChange, offers, repositories } = props;
  const drawn = creationOfferDrawn(offers, form);
  return (
    <CreationGroup heading={text({ id: "ticket-authoring-group-stages" })}>
      <Selection
        form={form}
        onChange={onChange}
        offers={offers}
        repositories={repositories}
        faults={faults}
      />
      <FieldAt field="authoring">
        {drawn === undefined ? null : (
          <TicketCreationAdvanced
            form={form}
            onChange={onChange}
            initialization={drawn.initialization}
            maySkipPlanned={props.standing?.maySkipPlanned !== false}
          />
        )}
        <Fault field="authoring" faults={faults} />
      </FieldAt>
      {creationCatalogOf(drawn) === undefined &&
      (props.standing?.mayOverride !== false ||
        overridesNestedOf(form.overrides) !== undefined) ? (
        <Overrides {...props} offer={drawn} />
      ) : null}
    </CreationGroup>
  );
}

function useCreationMoreOpen(
  faults: readonly CreationFault[],
  catalog: boolean,
): {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
} {
  const [chosen, setChosen] = useState(false);
  const [closedOver, setClosedOver] = useState<readonly CreationFault[]>();
  const faulted = creationFieldFirstFaulted(
    faults.map((fault) => fault.field),
    catalog,
  );
  const forced =
    faulted !== undefined &&
    creationFieldDisclosed(faulted) &&
    closedOver !== faults;
  return {
    open: chosen || forced,
    onOpenChange: (open) => {
      setChosen(open);
      setClosedOver(open ? undefined : faults);
    },
  };
}

const creationFocusable = [
  "input:not([type=hidden]):not(:disabled)",
  "textarea:not(:disabled)",
  "select:not(:disabled)",
  "button:not(:disabled)",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function useCreationFaultFocus(
  root: RefObject<HTMLElement | null>,
  faults: readonly CreationFault[],
  catalog: boolean,
): void {
  const answered = useRef<readonly CreationFault[]>(undefined);
  useEffect(() => {
    if (answered.current === faults) return;
    answered.current = faults;
    const first = creationFieldFirstFaulted(
      faults.map((fault) => fault.field),
      catalog,
    );
    if (first === undefined) return;
    const at = root.current?.querySelector(`[data-creation-field="${first}"]`);
    at?.querySelector<HTMLElement>(creationFocusable)?.focus();
  }, [root, faults, catalog]);
}

function CreationMore(
  props: CreationFieldsProps & {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
  },
): ReactNode {
  const text = useCopyText();
  const held = creationDisclosedHeld(
    props.offers,
    props.repositories,
    props.form,
    { epic: props.epicChoice === true },
  );
  return (
    <Panel
      variant="section"
      title={
        <span className="creation-more">
          {text({ id: "ticket-authoring-more" })}
          {held ? " " : null}
          {held ? (
            <span className="creation-more-held">
              {text({ id: "ticket-authoring-more-held" })}
            </span>
          ) : null}
        </span>
      }
      about={text({ id: "ticket-authoring-more-about" })}
      collapsible={{ open: props.open, onOpenChange: props.onOpenChange }}
    >
      <div className="creation-groups">
        <CreationDetails {...props} />
        <CreationLanding {...props} />
        <CreationStages {...props} />
      </div>
    </Panel>
  );
}

export function CreationFields(props: CreationFieldsProps): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  const catalog =
    creationCatalogOf(creationOfferDrawn(props.offers, props.form)) !==
    undefined;
  const more = useCreationMoreOpen(props.faults, catalog);
  useCreationFaultFocus(root, props.faults, catalog);
  return (
    <div className="creation-fields" ref={root}>
      <CreationEssentials {...props} />
      <CreationMore {...props} {...more} />
      <Fault field="fence" faults={props.faults} />
    </div>
  );
}

type CreationAttempt =
  | Attempt<CreationDraftHeld>
  | {
      readonly attempt: "Exists";
      readonly ticket: number;
      readonly held: CreationDraftHeld;
    }
  | { readonly attempt: "Held"; readonly held: CreationDraftHeld };

function creationAttemptEnded(ended: TicketCreationUnmade): CreationAttempt {
  switch (ended.created) {
    case "Stale":
      return { attempt: "Stale", reason: ended.reason };
    case "Exists":
      return { attempt: "Exists", ticket: ended.ticket, held: ended.held };
    case "Refused":
      return {
        attempt: "Failed",
        reason: ended.reason,
        held: ended.held,
        unread: ended.unread,
      };
  }
}

function creationAttemptHeld(
  attempt: CreationAttempt,
): CreationDraftHeld | undefined {
  return attempt.attempt === "Failed" || attempt.attempt === "Exists"
    ? attempt.held
    : undefined;
}

function creationAttemptCreates(attempt: CreationAttempt): boolean {
  return (
    attempt.attempt !== "Held" && creationAttemptHeld(attempt) === undefined
  );
}

function creationRefusedHeld(
  refused: ConsoleWriteRefused,
): CreationDraftHeld | undefined {
  return refused instanceof TicketCreationRefused
    ? creationAttemptHeld(creationAttemptEnded(refused.ended))
    : undefined;
}

function CreationAttemptNote(props: {
  readonly attempt: CreationAttempt;
  readonly motion: CreationMotion;
  readonly existing: (ticket: number) => ReactNode;
}): ReactNode {
  const attempt = props.attempt;
  const text = useCopyText();
  if (attempt.attempt === "Held")
    return (
      <p className="panel-note">
        {text(creationDraftHeldSentence(attempt.held))}
      </p>
    );
  if (attempt.attempt !== "Exists")
    return <AttemptNote attempt={attempt} motion={props.motion} />;
  return (
    <p className="panel-failed">
      {text(creationTicketExistsSentence(attempt.held))} —{" "}
      {props.existing(attempt.ticket)}
    </p>
  );
}

export function attemptRunning(step: OperationStep | undefined): {
  readonly attempt: "Running";
  readonly step: OperationStep;
} {
  return { attempt: "Running", step: step ?? operationSubmitting() };
}

function creationWriting(
  writing: ConsoleWriting<CreationPressed, number>,
): boolean {
  return writing.isPending || (writing.isSuccess && !writing.takenUp);
}

function creationAttemptOf(
  writing: ConsoleWriting<CreationPressed, number>,
  step: OperationStep | undefined,
  held: CreationDraftHeld | undefined,
): CreationAttempt {
  if (creationWriting(writing)) return attemptRunning(step);
  if (writing.isSuccess) return { attempt: "Idle" };
  const error = writing.error;
  if (error === null)
    return held === undefined ? { attempt: "Idle" } : { attempt: "Held", held };
  if (error instanceof TicketCreationRefused)
    return creationAttemptEnded(error.ended);
  return { attempt: "Failed", reason: error.message, held: undefined };
}

function creationUnmadeSentence(
  ended: TicketCreationUnmade,
  text: CopyText,
): string {
  if (ended.created === "Exists")
    return text(creationTicketExistsSentence(ended.held));
  return ended.created === "Refused" && ended.unread !== undefined
    ? text({
        id: "ticket-authoring-joined",
        args: {
          first: readFailedLine({ id: "ticket-authoring-draft" }, ended.unread),
          second: ended.reason,
        },
      })
    : ended.reason;
}

interface CreationPressed {
  readonly request: TicketCreationRequest;
  readonly progress: ConsoleWriteProgress<OperationStep>;
}

function creationWrite(
  ports: ApiPorts,
  partition: PartitionIdentity,
  queryKey: ProjectQueryKey,
  storeKey: string,
  dispatch: ConsoleDispatch,
  text: CopyText,
): ConsoleWrite<CreationPressed, number> {
  return {
    mutationKey: consoleWriteKey("ticket-creation", storeKey),
    write: async (_ports, pressed, client) => {
      const created = await createAndReleaseTicket(
        ports,
        partition,
        pressed.request,
        (step) => {
          pressed.progress.report(step);
        },
        text,
      );
      if (created.created === "Created")
        return { outcome: "Ok", value: created.ticket };
      if (created.created !== "Stale")
        throw new TicketCreationRefused(
          creationUnmadeSentence(created, text),
          created,
        );
      await client.invalidateQueries({ queryKey });
      const ended =
        client.getQueryState(queryKey)?.status === "error"
          ? {
              created: "Stale" as const,
              reason: text(creationStaleUnreadSentence),
            }
          : created;
      throw new TicketCreationRefused(ended.reason, ended);
    },
    refusal: (failure) => text(operationFailureSentence(failure)),
    landed: () => {
      dispatch(creationDraftKeptAt({ storeKey, held: undefined }));
      return Promise.resolve();
    },
    refused: (refused) => {
      dispatch(
        creationDraftKeptAt({ storeKey, held: creationRefusedHeld(refused) }),
      );
    },
  };
}

export interface CreationOnto {
  readonly base: DraftResponse;
  readonly version: number;
}

export interface CreationSubmit {
  readonly attempt: CreationAttempt;
  readonly busy: boolean;
  readonly held: CreationDraftHeld | undefined;
  readonly submit: (form: TicketCreationForm, onto?: CreationOnto) => void;
}

function operationDrawn(): string {
  return base64urlFromBytes(drawBytes(operationIdBytesCount));
}

export function useCreationSubmit(props: {
  readonly ports: ApiPorts;
  readonly partition: PartitionIdentity;
  readonly queryKey: ProjectQueryKey;
  readonly storeKey: string;
  readonly standing: AuthoringStanding;
  readonly offers: readonly CreationOffer[];
  readonly repositories: readonly ProjectRepositoryResponse[];
  readonly dispatches: boolean;
  readonly onFaults: (faults: readonly CreationFault[]) => void;
  readonly onCreated: (ticket: number) => void;
}): CreationSubmit {
  const { dispatches, standing, offers, onFaults, repositories } = props;
  const dispatch = useConsoleDispatch();
  const text = useCopyText();
  const writing = useConsoleWrite(
    creationWrite(
      props.ports,
      props.partition,
      props.queryKey,
      props.storeKey,
      dispatch,
      text,
    ),
    { drawn: true },
  );
  const step = useConsoleWriteProgress(writing.variables?.progress);
  const held = useConsoleSelector((state) =>
    creationDraftHeldAt(state, props.storeKey),
  );
  const attempt = creationAttemptOf(writing, step, held);

  const submit = (form: TicketCreationForm, onto?: CreationOnto): void => {
    const assembled = creationBodyFrom(offers, form, repositories, standing);
    if (assembled.assembled === "Faults") {
      onFaults(assembled.faults);
      return;
    }
    onFaults([]);
    const operation = operationDrawn();
    const request: TicketCreationRequest = {
      body: assembled.body,
      operation,
      held:
        onto === undefined
          ? held
          : draftFollowCreationHeld(held, onto, operation),
      dispatchOperation: dispatches ? operationDrawn() : undefined,
      expectedVersion: onto?.version,
    };
    writing.mutate(
      { request, progress: new ConsoleWriteProgress<OperationStep>() },
      { onSuccess: props.onCreated },
    );
  };

  return { attempt, busy: creationWriting(writing), held, submit };
}

function useCreationHeld(
  props: {
    readonly partition: PartitionIdentity;
    readonly context: Extract<CreationContext, { context: "Ready" }>;
    readonly duplicate?: CreationDuplicate | undefined;
    readonly epic?: number | undefined;
  },
  repositories: readonly ProjectRepositoryResponse[],
): CreationHeld {
  const [edited, setEdited] = useState<TicketCreationForm | undefined>(
    undefined,
  );
  const { partition, context } = props;
  const { offers, partial } = context;
  const seeded = props.duplicate?.seed.form;
  const [preferred] = useState(() => ticketConfigurationStored(partition));
  const epic = props.epic;
  const initial = useMemo(() => {
    if (seeded !== undefined) return seeded;
    const fresh = creationFormFrom(offers, repositories, preferred, partial);
    return epic === undefined ? fresh : { ...fresh, epic: String(epic) };
  }, [seeded, offers, repositories, preferred, partial, epic]);
  const form = edited ?? initial;
  return {
    initial,
    form,
    changed: creationChoiceKept(partition, form, setEdited),
  };
}

export interface CreationHeld {
  readonly initial: TicketCreationForm;
  readonly form: TicketCreationForm;
  readonly changed: (form: TicketCreationForm) => void;
}

export function creationChoiceKept(
  partition: PartitionIdentity,
  form: TicketCreationForm,
  changed: (form: TicketCreationForm) => void,
): (form: TicketCreationForm) => void {
  return (next) => {
    if (next.configuration !== "" && next.configuration !== form.configuration)
      ticketConfigurationKept(partition, next.configuration);
    changed(next);
  };
}

export interface CreationDuplicate {
  readonly from: number;
  readonly seed: TicketDuplicateSeed;
}

function creationStoreKey(
  partition: PartitionIdentity,
  duplicate: CreationDuplicate | undefined,
): string {
  return duplicate === undefined
    ? ticketYamlStoreKey(partition, undefined)
    : ticketYamlDuplicateStoreKey(partition, duplicate.from);
}

function CreationDuplicateDropped(props: {
  readonly duplicate: CreationDuplicate | undefined;
}): ReactNode {
  const text = useCopyText();
  const dropped =
    props.duplicate === undefined
      ? undefined
      : ticketDuplicateDroppedSentence(props.duplicate.seed.dropped);
  return dropped === undefined ? null : (
    <Notice tone="info" detail={text(dropped)} />
  );
}

function creationAssembler(
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
  standing: AuthoringStanding,
): (form: TicketCreationForm) => CreationAssembly {
  return (form) => creationBodyFrom(offers, form, repositories, standing);
}

export interface CreationFormProps {
  readonly ports: ApiPorts;
  readonly partition: PartitionIdentity;
  readonly queryKey: ProjectQueryKey;
  readonly context: Extract<CreationContext, { context: "Ready" }>;
  readonly start: CreationStart;
  readonly standing?: AuthoringStanding;
  readonly onCreated: (ticket: number) => void;
  readonly existing: (ticket: number) => ReactNode;
  readonly onDirty?: (dirty: boolean) => void;
  readonly duplicate?: CreationDuplicate;
  readonly epic?: number | undefined;
}

export interface CreationFormDrawnProps extends CreationFormProps {
  readonly repositories: readonly ProjectRepositoryResponse[];
  readonly storeKey: string;
  readonly faults: readonly CreationFault[];
  readonly held: CreationHeld;
  readonly attempt: CreationAttempt;
  readonly busy: boolean;
  readonly onSubmit: (form: TicketCreationForm) => void;
  readonly lead: ReactNode;
  readonly following?: AuthoringFollow;
  readonly epicChoice?: boolean;
}

export function CreationFormDrawn(props: CreationFormDrawnProps): ReactNode {
  const text = useCopyText();
  const { held, repositories } = props;
  const { offers, partial } = props.context;
  const standing = props.standing ?? { mayOverride: true };
  return (
    <div className="creation">
      {props.lead}
      <p className="text-ink-3 text-sm">
        {text({ id: "ticket-authoring-chat-line" })}
      </p>
      <TicketAuthoring
        initial={held.initial}
        form={held.form}
        onForm={held.changed}
        offers={offers}
        repositories={repositories}
        assemble={creationAssembler(offers, repositories, standing)}
        proposed={creationFormProposed}
        storeKey={props.storeKey}
        submitLabel={text({ id: "ticket-authoring-create-ticket" })}
        submitEffect={text(creationSubmitEffect(props.start))}
        submitStep={
          props.start === "NoRunner" ? (
            <AddRunnerLink partition={props.partition} />
          ) : undefined
        }
        busy={props.busy}
        onSubmit={props.onSubmit}
        onDirty={props.onDirty}
        following={props.following}
        fields={
          <CreationFields
            form={held.form}
            onChange={held.changed}
            faults={props.faults}
            offers={offers}
            partial={partial}
            repositories={repositories}
            standing={standing}
            branchProposed={creationBranchProposed(held.form)}
            api={{
              ports: props.ports,
              partition: props.partition,
              storeKey: props.storeKey,
            }}
            epicChoice={props.epicChoice === true}
          />
        }
      />
      <CreationAttemptNote
        attempt={props.attempt}
        motion={creationSubmitMotion(props.start)}
        existing={props.existing}
      />
    </div>
  );
}

export function useCreationFormSubmit(
  props: CreationFormProps,
  repositories: readonly ProjectRepositoryResponse[],
  storeKey: string,
  onFaults: (faults: readonly CreationFault[]) => void,
): CreationSubmit {
  const onCreated = props.onCreated;
  return useCreationSubmit({
    standing: props.standing ?? { mayOverride: true },
    ports: props.ports,
    partition: props.partition,
    queryKey: props.queryKey,
    storeKey,
    offers: props.context.offers,
    repositories,
    dispatches: props.start === "Starts",
    onFaults,
    onCreated: (ticket) => {
      ticketYamlForgotten(storeKey);
      onCreated(ticket);
    },
  });
}

export function CreationForm(props: CreationFormProps): ReactNode {
  const [faults, setFaults] = useState<readonly CreationFault[]>([]);
  const bound = props.context.repositories;
  const repositories = useMemo(() => creationRepositories(bound), [bound]);
  const storeKey = creationStoreKey(props.partition, props.duplicate);
  const running = useCreationFormSubmit(
    props,
    repositories,
    storeKey,
    setFaults,
  );
  const held = useCreationHeld(props, repositories);
  return (
    <CreationFormDrawn
      {...props}
      repositories={repositories}
      storeKey={storeKey}
      faults={faults}
      held={held}
      attempt={running.attempt}
      busy={running.busy}
      onSubmit={running.submit}
      lead={<CreationDuplicateDropped duplicate={props.duplicate} />}
      epicChoice={creationAttemptCreates(running.attempt)}
    />
  );
}

export function CreationTicketLink(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
}): ReactNode {
  const text = useCopyText();
  return (
    <Link
      to="/$tenant/$project/tickets/$ticket"
      params={{ ...props.partition, ticket: String(props.ticket) }}
      ignoreBlocker
    >
      {text({
        id: "ticket-authoring-ticket",
        args: { ticket: String(props.ticket) },
      })}
    </Link>
  );
}

export function CreationContextAbsent(props: {
  readonly partition: PartitionIdentity;
  readonly context: Exclude<CreationContext, { context: "Ready" }>;
}): ReactNode {
  const { partition, context } = props;
  const text = useCopyText();
  if (context.context === "ReadyConfigurationUnknown")
    return (
      <p className="panel-absent">{text(creationContextSentence(context))}</p>
    );
  return (
    <EmptyState
      variant="page"
      label={text(creationContextSentence(context))}
      action={
        context.context === "NoRepository" ? (
          <Link to={settingsRoutes.project.repositories} params={partition}>
            {text({ id: "ticket-authoring-repositories" })}
          </Link>
        ) : undefined
      }
    />
  );
}

export interface CreationScreenReady {
  readonly ports: ApiPorts;
  readonly partition: PartitionIdentity;
  readonly queryKey: ProjectQueryKey;
  readonly context: Extract<CreationContext, { context: "Ready" }>;
  readonly start: CreationStart;
  readonly standing: AuthoringStanding;
  readonly onDirty: (dirty: boolean) => void;
  readonly onCreated: (ticket: number) => void;
  readonly existing: (ticket: number) => ReactNode;
}

function CreationScreenRead(props: {
  readonly partition: PartitionIdentity;
  readonly children: (ready: CreationScreenReady) => ReactNode;
}): ReactNode {
  const partition = props.partition;
  const ports = useApiPorts();
  const navigate = useNavigate();
  const [dirty, setDirty] = useState(false);
  const guard = useAuthoringGuards(dirty);
  const start = creationStart(
    useProjectAbilityRead(partition, "dispatch"),
    useWorkRunner(partition, "Reader"),
  );
  const standing = creationStandingOf(useProjectAbilities(partition));
  const query = creationContextQuery(partition);
  const queryKey = query.queryKey;
  const state = usePanelState(query);
  const text = useCopyText();
  return (
    <DataPanel title={text({ id: "ticket-authoring-draft" })} state={state}>
      {(context) =>
        context.context === "Ready" ? (
          props.children({
            ports,
            partition,
            queryKey,
            context,
            start,
            standing,
            onDirty: setDirty,
            onCreated: (ticket) => {
              guard.release();
              void navigate({
                to: "/$tenant/$project/tickets/$ticket",
                params: { ...partition, ticket: String(ticket) },
              });
            },
            existing: (ticket) => (
              <CreationTicketLink partition={partition} ticket={ticket} />
            ),
          })
        ) : (
          <CreationContextAbsent partition={partition} context={context} />
        )
      }
    </DataPanel>
  );
}

export function CreationScreen(props: {
  readonly heading: ReactNode;
  readonly named?: boolean;
  readonly children: (ready: CreationScreenReady) => ReactNode;
}): ReactNode {
  const params = useParams({ from: "/$tenant/$project" });
  const partition: PartitionIdentity = {
    tenant: params.tenant,
    project: params.project,
  };
  return (
    <DraftScreen
      partition={partition}
      heading={props.heading}
      named={props.named === true}
    >
      <CreationScreenRead partition={partition}>
        {props.children}
      </CreationScreenRead>
    </DraftScreen>
  );
}

export function TicketCreation(props: {
  readonly epic?: number | undefined;
}): ReactNode {
  const text = useCopyText();
  return (
    <CreationScreen heading={text({ id: "ticket-authoring-new-ticket" })} named>
      {(ready) => <CreationForm {...ready} epic={props.epic} />}
    </CreationScreen>
  );
}
