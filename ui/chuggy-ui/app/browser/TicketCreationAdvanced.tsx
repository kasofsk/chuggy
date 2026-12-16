import type { ReactNode } from "react";

import {
  configurationFollowings,
  type ConfigurationFollowing,
} from "../../../../src/contract/configurationDocument.ts";
import {
  configurationFollowingOf,
  type ConfigurationSelection,
} from "../../../../src/contract/configurationSelection.ts";
import type { DraftInitializationResponse } from "../../../../src/contract/responses.ts";
import { configurationCatalogOf } from "../core/configurationCatalog.ts";
import {
  programPlanned,
  programShort,
  programStageLeast,
} from "../core/programPlan.ts";
import type { PlannedTask } from "../core/programPlan.ts";
import {
  creationOffered,
  creationStageLabel,
  creationStageOf,
} from "../core/ticketCreation.ts";
import type {
  CreationStage,
  TicketCreationForm,
} from "../core/ticketCreation.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import { Button } from "./ui/Button.tsx";
import { Checkbox } from "./ui/Checkbox.tsx";
import { Select } from "./ui/Select.tsx";
import "./DataPanel.css";

interface FormEdit {
  readonly form: TicketCreationForm;
  readonly onChange: (form: TicketCreationForm) => void;
}

function ChoiceRow<T>(props: {
  readonly label: string;
  readonly offered: readonly T[];
  readonly chosen: T;
  readonly render: (value: T) => string;
  readonly onChoose: (value: T) => void;
}): ReactNode {
  const options = creationOffered(props.offered, props.chosen, props.render);
  const { onChoose, render } = props;
  return (
    <Select
      labelShown
      label={props.label}
      value={render(props.chosen)}
      options={options.map((value) => ({
        value: render(value),
        text: render(value),
      }))}
      onChange={(chosen) => {
        const found = options.findIndex((value) => render(value) === chosen);
        if (found !== -1) onChoose(options[found] as T);
      }}
    />
  );
}

function Dependencies(
  props: FormEdit & {
    readonly candidates: readonly number[];
    readonly truncated: boolean;
  },
): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  if (props.candidates.length === 0)
    return (
      <p className="panel-note">
        {text({ id: "ticket-authoring-dependencies-none" })}
      </p>
    );
  return (
    <fieldset className="creation-set">
      <legend className="form-field-label">
        {text({ id: "ticket-authoring-dependencies" })}
      </legend>
      {props.candidates.map((candidate) => (
        <Checkbox
          key={candidate}
          label={text({
            id: "ticket-authoring-ticket",
            args: { ticket: String(candidate) },
          })}
          checked={form.dependencies.includes(candidate)}
          onChange={(checked) => {
            onChange({
              ...form,
              dependencies: checked
                ? [...form.dependencies, candidate]
                : form.dependencies.filter((held) => held !== candidate),
            });
          }}
        />
      ))}
      {props.truncated ? (
        <p className="panel-note">
          {text({ id: "ticket-authoring-dependencies-truncated" })}
        </p>
      ) : null}
    </fieldset>
  );
}

function configurationVersionChosen(
  selection: ConfigurationSelection,
  configuration: ConfigurationFollowing | undefined,
): ConfigurationSelection {
  const rest = { ...selection };
  delete rest.configuration;
  return configuration === undefined ? rest : { ...rest, configuration };
}

function ConfigurationVersion(
  props: FormEdit & { readonly initialization: DraftInitializationResponse },
): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  const catalog = configurationCatalogOf(
    props.initialization.configuration.canonical,
  );
  if (catalog === undefined) return null;
  const defaulted = configurationFollowingOf(undefined, catalog.defaults);
  return (
    <ChoiceRow<ConfigurationFollowing | undefined>
      label={text({ id: "ticket-authoring-configuration-version" })}
      offered={[undefined, ...configurationFollowings]}
      chosen={form.selection.configuration}
      render={(value) =>
        value ??
        text({
          id: "ticket-authoring-configuration-version-default",
          args: { following: defaulted },
        })
      }
      onChoose={(value) => {
        onChange({
          ...form,
          selection: configurationVersionChosen(form.selection, value),
        });
      }}
    />
  );
}

function evaluatorCountsOffered(
  least: number,
  evaluatorsMax: number,
): readonly number[] {
  return Array.from(
    { length: Math.max(evaluatorsMax - least + 1, 0) },
    (_, index) => least + index,
  );
}

function programPositioned(program: readonly CreationStage[]): CreationStage[] {
  return program.map((stage, index) => ({ ...stage, key: index + 1 }));
}

function stageAdded(
  form: TicketCreationForm,
  evaluatorsMax: number,
): CreationStage[] {
  const last = form.program[form.program.length - 1];
  const count = Math.min(last?.evaluators.length ?? 1, evaluatorsMax);
  return programPositioned([...form.program, creationStageOf(count, 1)]);
}

function stageRemoved(
  form: TicketCreationForm,
  index: number,
): CreationStage[] {
  return programPositioned(form.program.filter((_, at) => at !== index));
}

function Program(
  props: FormEdit & {
    readonly evaluatorsMax: number;
    readonly stagesMax: number;
    readonly planned: readonly PlannedTask[] | undefined;
  },
): ReactNode {
  const { form, evaluatorsMax, onChange, planned } = props;
  const text = useCopyText();
  return (
    <fieldset className="creation-set">
      <legend className="form-field-label">
        {text({ id: "ticket-authoring-evaluators-per-stage" })}
      </legend>
      {form.program.map((stage, index) => (
        <div
          key={`${String(index)}-${creationStageLabel(stage)}`}
          className="creation-stage"
        >
          <ChoiceRow
            label={text({
              id: "ticket-authoring-stage",
              args: { number: String(index + 1) },
            })}
            offered={evaluatorCountsOffered(
              planned === undefined ? 1 : programStageLeast(planned, index + 1),
              evaluatorsMax,
            )}
            chosen={stage.evaluators.length}
            render={(count) => String(count)}
            onChoose={(count) => {
              onChange({
                ...form,
                program: programPositioned(
                  form.program.map((held, at) =>
                    at === index ? creationStageOf(count, 1) : held,
                  ),
                ),
              });
            }}
          />
          {planned !== undefined &&
          programShort(planned, stageRemoved(form, index)) ? null : (
            <Button
              size="sm"
              onClick={() => {
                onChange({ ...form, program: stageRemoved(form, index) });
              }}
            >
              {text({ id: "ticket-authoring-remove" })}
            </Button>
          )}
        </div>
      ))}
      <Button
        size="sm"
        disabled={form.program.length >= props.stagesMax}
        onClick={() => {
          onChange({ ...form, program: stageAdded(form, evaluatorsMax) });
        }}
      >
        {text({ id: "ticket-authoring-add-stage" })}
      </Button>
    </fieldset>
  );
}

export function TicketCreationAdvanced(
  props: FormEdit & {
    readonly initialization: DraftInitializationResponse;
    readonly maySkipPlanned?: boolean;
  },
): ReactNode {
  const { form, initialization, onChange } = props;
  return (
    <>
      <ConfigurationVersion
        form={form}
        onChange={onChange}
        initialization={initialization}
      />
      <Dependencies
        form={form}
        onChange={onChange}
        candidates={initialization.dependencyCandidates}
        truncated={initialization.dependencyCandidatesTruncated}
      />
      <Program
        form={form}
        onChange={onChange}
        evaluatorsMax={initialization.choices.evaluatorsMax}
        stagesMax={initialization.choices.programStagesMax}
        planned={
          props.maySkipPlanned === false
            ? programPlanned(initialization)
            : undefined
        }
      />
    </>
  );
}
