import { lazy, Suspense, useEffect, useId, useMemo, useState } from "react";
import type { ReactNode } from "react";

import type { ProjectRepositoryResponse } from "../../../../../src/contract/responses.ts";
import type {
  CreationFault,
  CreationOffer,
  TicketCreationForm,
} from "../../core/ticketCreation.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Notice.tsx";
import { ToggleGroup } from "../ui/ToggleGroup.tsx";
import {
  EditorBoundary,
  ticketYamlForgotten,
  ticketYamlImagesStored,
  ticketYamlStored,
} from "./authoringGuards.tsx";
import type { TicketYamlAuthoringProps } from "./TicketYamlAuthoring.tsx";
import "../DataPanel.css";

const TicketYamlAuthoring = lazy(() => import("./TicketYamlAuthoring.tsx"));

const authoringModes = ["Form", "YAML"] as const;
type AuthoringMode = (typeof authoringModes)[number];

const authoringModeWords: Readonly<Record<AuthoringMode, Copy>> = {
  Form: { id: "ticket-authoring-mode-form" },
  YAML: { id: "ticket-authoring-mode-yaml" },
};

function formsAgree(a: TicketCreationForm, b: TicketCreationForm): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

type Assembled =
  | { readonly assembled: "Body" }
  | { readonly assembled: "Faults"; readonly faults: readonly CreationFault[] };

export interface AuthoringFollow {
  readonly seeding: number;
  readonly onAuthored: (authored: boolean) => void;
  readonly withheld: boolean;
}

export interface TicketAuthoringProps {
  readonly initial: TicketCreationForm;
  readonly form: TicketCreationForm;
  readonly onForm: (form: TicketCreationForm) => void;
  readonly offers: readonly CreationOffer[];
  readonly repositories: readonly ProjectRepositoryResponse[];
  readonly assemble: (form: TicketCreationForm) => Assembled;
  readonly proposed?:
    ((form: TicketCreationForm) => TicketCreationForm) | undefined;
  readonly fields: ReactNode;
  readonly storeKey: string;
  readonly submitLabel: string;
  readonly submitEffect?: string | undefined;
  readonly submitStep?: ReactNode;
  readonly busy: boolean;
  readonly onSubmit: (form: TicketCreationForm) => void;
  readonly onDirty?: ((dirty: boolean) => void) | undefined;
  readonly following?: AuthoringFollow | undefined;
}

function YamlSide(props: TicketYamlAuthoringProps): ReactNode {
  const text = useCopyText();
  return (
    <EditorBoundary
      fallback={
        <Notice
          tone="danger"
          inline
          detail={text({ id: "ticket-authoring-yaml-unloaded" })}
        />
      }
    >
      <Suspense
        fallback={
          <p className="panel-note">
            {text({ id: "ticket-authoring-yaml-loading" })}
          </p>
        }
      >
        <TicketYamlAuthoring {...props} />
      </Suspense>
    </EditorBoundary>
  );
}

function ModeSwitch(props: {
  readonly mode: AuthoringMode;
  readonly stuck: boolean;
  readonly onMode: (mode: AuthoringMode) => void;
}): ReactNode {
  const text = useCopyText();
  const word = (mode: AuthoringMode): string => text(authoringModeWords[mode]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ToggleGroup
        label={text({ id: "ticket-authoring-mode-switch" })}
        options={authoringModes.map(word)}
        value={word(props.mode)}
        onChange={(value) => {
          const chosen = authoringModes.find((held) => word(held) === value);
          if (chosen !== undefined) props.onMode(chosen);
        }}
      />
      {props.stuck ? (
        <span className="text-ink-3 text-sm">
          {text({ id: "ticket-authoring-yaml-stuck" })}
        </span>
      ) : null}
    </div>
  );
}

function FormSubmit(props: {
  readonly label: string;
  readonly effect: string | undefined;
  readonly step: ReactNode;
  readonly busy: boolean;
  readonly sending: boolean;
  readonly onSubmit: () => void;
}): ReactNode {
  const effect = useId();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="primary"
        disabled={props.busy}
        busy={props.sending}
        {...(props.effect === undefined ? {} : { describedBy: effect })}
        onClick={props.onSubmit}
      >
        {props.label}
      </Button>
      {props.effect === undefined ? null : (
        <span className="text-ink-3 text-sm">
          <span id={effect}>{props.effect}</span>
          {props.step === undefined ? null : <> · {props.step}</>}
        </span>
      )}
    </div>
  );
}

function useYamlContext(props: TicketAuthoringProps) {
  const { initial, offers, repositories, storeKey } = props;
  const held = props.form.images;
  const [kept] = useState(() => ticketYamlImagesStored(storeKey));
  return useMemo(
    () => ({
      base: initial,
      offers,
      repositories,
      images: [...new Set([...initial.images, ...held, ...kept])],
    }),
    [initial, offers, repositories, held, kept],
  );
}

export function TicketAuthoring(props: TicketAuthoringProps): ReactNode {
  const { assemble, initial, onDirty } = props;
  const sent = props.proposed?.(props.form) ?? props.form;
  const storeKey = props.storeKey;
  const [mode, setMode] = useState<AuthoringMode>(() =>
    ticketYamlStored(storeKey) === undefined ? "Form" : "YAML",
  );
  const [readable, setReadable] = useState(true);
  const stuck = mode === "YAML" && !readable;
  const dirty = !formsAgree(props.form, initial) || stuck;
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  const context = useYamlContext(props);
  const following = props.following;
  const busy = props.busy || following?.withheld === true;
  const faultsOf = (held: TicketCreationForm): readonly CreationFault[] => {
    const assembled = assemble(held);
    return assembled.assembled === "Faults" ? assembled.faults : [];
  };
  return (
    <>
      <ModeSwitch
        mode={mode}
        stuck={stuck}
        onMode={(chosen) => {
          if (chosen === "Form" && stuck) return;
          if (chosen === "Form") {
            ticketYamlForgotten(storeKey);
            following?.onAuthored(false);
          }
          setReadable(true);
          setMode(chosen);
        }}
      />
      {mode === "YAML" ? (
        <YamlSide
          key={following?.seeding ?? 0}
          context={context}
          form={sent}
          onForm={props.onForm}
          onReadable={setReadable}
          onAuthored={following?.onAuthored}
          faultsOf={faultsOf}
          storeKey={storeKey}
          submitLabel={props.submitLabel}
          submitEffect={props.submitEffect}
          submitStep={props.submitStep}
          busy={busy}
          sending={props.busy}
          onSubmit={props.onSubmit}
        />
      ) : (
        <>
          {props.fields}
          <FormSubmit
            label={props.submitLabel}
            effect={props.submitEffect}
            step={props.submitStep}
            busy={busy}
            sending={props.busy}
            onSubmit={() => {
              props.onSubmit(sent);
            }}
          />
        </>
      )}
    </>
  );
}
