import type { ReactNode } from "react";

import { FormFieldControl } from "./FormField.tsx";
import type { FormFieldBinding, FormFieldLabelling } from "./FormField.tsx";

import "./Input.css";

type InputTyping =
  | { readonly readOnly?: false; readonly onChange: (value: string) => void }
  | { readonly readOnly: true };

type InputProps = InputTyping & {
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly placeholder?: string;
  readonly numeric?: boolean;
  readonly invalid?: boolean;
  readonly disabled?: boolean | undefined;
  readonly describedBy?: string;
  readonly autoFocus?: boolean;
};

export function Input(props: InputProps & FormFieldLabelling): ReactNode {
  return (
    <FormFieldControl {...props}>
      {(binding) => <InputBox props={props} binding={binding} />}
    </FormFieldControl>
  );
}

function InputBox(input: {
  readonly props: InputProps;
  readonly binding: FormFieldBinding;
}): ReactNode {
  const { props, binding } = input;
  const typed = props.readOnly === true ? undefined : props.onChange;
  return (
    <span
      className="input"
      data-numeric={props.numeric === true ? "" : undefined}
      data-invalid={binding.invalid ? "" : undefined}
    >
      <input
        className="input-box"
        id={binding.id}
        aria-label={binding.id === undefined ? props.label : undefined}
        aria-invalid={binding.invalid}
        aria-describedby={binding.describedBy}
        aria-required={binding.required ? true : undefined}
        inputMode={props.numeric === true ? "numeric" : undefined}
        autoFocus={props.autoFocus}
        disabled={props.disabled}
        readOnly={typed === undefined}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(event) => {
          typed?.(event.target.value);
        }}
      />
      {props.unit === undefined ? null : (
        <span className="input-unit">{props.unit}</span>
      )}
    </span>
  );
}
