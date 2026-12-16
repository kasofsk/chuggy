import type { ReactNode } from "react";

import { FormFieldControl } from "./FormField.tsx";
import type { FormFieldLabelling } from "./FormField.tsx";

import "./Textarea.css";

export const textareaRowsLeast = 6;

export function Textarea(
  props: {
    readonly label: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly placeholder?: string;
    readonly mono?: boolean;
    readonly invalid?: boolean;
  } & FormFieldLabelling,
): ReactNode {
  return (
    <FormFieldControl {...props}>
      {(binding) => (
        <textarea
          className="textarea"
          id={binding.id}
          data-mono={props.mono === true ? "" : undefined}
          rows={textareaRowsLeast}
          aria-label={binding.id === undefined ? props.label : undefined}
          aria-invalid={binding.invalid}
          aria-describedby={binding.describedBy}
          aria-required={binding.required ? true : undefined}
          value={props.value}
          placeholder={props.placeholder}
          onChange={(event) => {
            props.onChange(event.target.value);
          }}
        />
      )}
    </FormFieldControl>
  );
}
