import { DropdownMenu } from "radix-ui";
import { useId } from "react";
import type { ReactNode } from "react";

import { buttonLookClassName } from "./Button.tsx";
import type { FormFieldBinding } from "./FormField.tsx";
import { MenuContent, menuItemClassName } from "./Menu.tsx";
import { Tooltip } from "./Tooltip.tsx";

import "./Picker.css";

export interface PickerOption {
  readonly value: string;
  readonly text: string;
  readonly glyph?: ReactNode;
}

export interface PickerAction {
  readonly text: string;
  readonly onSelect: () => void;
}

function PickerActions(props: {
  readonly actions: readonly PickerAction[];
  readonly separated: boolean;
}): ReactNode {
  if (props.actions.length === 0) return null;
  return (
    <>
      {props.separated ? (
        <DropdownMenu.Separator className="bg-edge my-1 h-px" />
      ) : null}
      {props.actions.map((action) => (
        <DropdownMenu.Item
          key={action.text}
          className={menuItemClassName}
          onSelect={action.onSelect}
        >
          <span className="picker-gutter" />
          {action.text}
        </DropdownMenu.Item>
      ))}
    </>
  );
}

function PickerTrigger(props: {
  readonly label: string;
  readonly glyph: ReactNode;
  readonly iconOnly: boolean;
  readonly text: string;
  readonly hint: string | undefined;
  readonly field: FormFieldBinding | undefined;
}): ReactNode {
  const textId = useId();
  const field = props.field;
  const labelled =
    field?.labelId === undefined ? undefined : `${field.labelId} ${textId}`;
  return (
    <Tooltip trigger="control" text={props.hint}>
      <DropdownMenu.Trigger
        className={`${buttonLookClassName({ size: "sm" })} min-w-0 max-w-full`}
        id={field?.id}
        aria-labelledby={labelled}
        aria-describedby={field?.describedBy}
        aria-invalid={field?.invalid === true ? true : undefined}
      >
        <span className="visually-hidden">{props.label}</span> {props.glyph}
        <span
          id={textId}
          className={
            props.iconOnly ? "visually-hidden" : "picker-text min-w-0 truncate"
          }
        >
          {props.text}
        </span>
      </DropdownMenu.Trigger>
    </Tooltip>
  );
}

export function Picker(props: {
  readonly label: string;
  readonly glyph?: ReactNode;
  readonly iconOnly?: boolean;
  readonly value: string;
  readonly options: readonly PickerOption[];
  readonly onChoose: (value: string) => void;
  readonly sideOffset?: number;
  readonly align?: "start" | "end";
  readonly placeholder?: string;
  readonly hint?: string | undefined;
  readonly actions?: readonly PickerAction[];
  readonly field?: FormFieldBinding;
}): ReactNode {
  const chosen = props.options.find(
    (candidate) => candidate.value === props.value,
  );
  return (
    <DropdownMenu.Root modal={false}>
      <PickerTrigger
        label={props.label}
        glyph={props.glyph}
        iconOnly={props.iconOnly === true}
        text={chosen?.text ?? props.placeholder ?? props.value}
        hint={
          props.iconOnly === true
            ? (props.hint ?? `${props.label} · ${chosen?.text ?? props.value}`)
            : props.hint
        }
        field={props.field}
      />
      <DropdownMenu.Portal>
        <MenuContent
          sideOffset={props.sideOffset ?? 4}
          align={props.align ?? "center"}
        >
          <DropdownMenu.RadioGroup
            value={props.value}
            onValueChange={props.onChoose}
          >
            {props.options.map((option) => (
              <DropdownMenu.RadioItem
                key={option.value}
                className={menuItemClassName}
                value={option.value}
              >
                <span className="picker-gutter">
                  <DropdownMenu.ItemIndicator className="picker-mark" />
                </span>
                {option.glyph}
                {option.text}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <PickerActions
            actions={props.actions ?? []}
            separated={props.options.length > 0}
          />
        </MenuContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
