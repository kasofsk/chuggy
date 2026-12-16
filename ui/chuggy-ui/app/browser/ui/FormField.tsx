import { useId } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";

import "./FormField.css";

export interface FormFieldBinding {
  readonly id: string | undefined;
  readonly labelId: string | undefined;
  readonly describedBy: string | undefined;
  readonly invalid: boolean;
  readonly required: boolean;
}

export interface FormFieldParts {
  readonly hint?: string;
  readonly error?: string;
  readonly required?: boolean;
}

export type FormFieldLabelling =
  | { readonly labelShown?: false }
  | ({ readonly labelShown: true } & FormFieldParts);

export function formFieldDescribedBy(
  ids: readonly (string | undefined)[],
): string | undefined {
  const present = ids.filter((id) => id !== undefined && id !== "");
  return present.length === 0 ? undefined : present.join(" ");
}

export function FormField(
  props: FormFieldParts & {
    readonly label: string;
    readonly describedBy?: string | undefined;
    readonly invalid?: boolean | undefined;
    readonly children: (binding: FormFieldBinding) => ReactNode;
  },
): ReactNode {
  const text = useCopyText();
  const id = useId();
  const hintId = props.hint === undefined ? undefined : `${id}-hint`;
  const errorId = props.error === undefined ? undefined : `${id}-error`;
  const required = props.required === true;
  return (
    <div className="form-field">
      <label className="form-field-label" id={`${id}-label`} htmlFor={id}>
        {props.label}
        {required ? (
          <span className="form-field-required" aria-hidden="true">
            {text({ id: "ui-required" })}
          </span>
        ) : null}
      </label>
      {props.children({
        id,
        labelId: `${id}-label`,
        describedBy: formFieldDescribedBy([props.describedBy, hintId, errorId]),
        invalid: errorId !== undefined || props.invalid === true,
        required,
      })}
      {hintId === undefined ? null : (
        <p id={hintId} className="form-field-hint">
          {props.hint}
        </p>
      )}
      {errorId === undefined ? null : (
        <p id={errorId} className="form-field-error">
          {props.error}
        </p>
      )}
    </div>
  );
}

export function FormFieldControl(
  props: FormFieldLabelling & {
    readonly label: string;
    readonly describedBy?: string | undefined;
    readonly invalid?: boolean | undefined;
    readonly children: (binding: FormFieldBinding) => ReactNode;
  },
): ReactNode {
  if (props.labelShown !== true) {
    return props.children({
      id: undefined,
      labelId: undefined,
      describedBy: props.describedBy,
      invalid: props.invalid === true,
      required: false,
    });
  }
  return (
    <FormField
      label={props.label}
      describedBy={props.describedBy}
      invalid={props.invalid}
      {...(props.hint === undefined ? {} : { hint: props.hint })}
      {...(props.error === undefined ? {} : { error: props.error })}
      {...(props.required === undefined ? {} : { required: props.required })}
    >
      {props.children}
    </FormField>
  );
}
