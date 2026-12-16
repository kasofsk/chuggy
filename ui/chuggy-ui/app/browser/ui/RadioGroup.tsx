import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { useId } from "react";
import type { ReactNode } from "react";

import "./RadioGroup.css";

export interface RadioOption {
  readonly value: string;
  readonly text: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

function RadioGroupOption(props: {
  readonly option: RadioOption;
  readonly itemId: string;
  readonly describedBy: string;
}): ReactNode {
  const description = props.option.description;
  return (
    <span
      className={
        description === undefined ? "flex items-center gap-2" : "radio-option"
      }
    >
      <RadioGroupPrimitive.Item
        id={props.itemId}
        value={props.option.value}
        className="radio-item"
        disabled={props.option.disabled ?? false}
        {...(description === undefined
          ? {}
          : { "aria-describedby": props.describedBy })}
      >
        <RadioGroupPrimitive.Indicator className="radio-mark" />
      </RadioGroupPrimitive.Item>
      <label
        htmlFor={props.itemId}
        className={`text-md ${props.option.disabled === true ? "text-ink-3" : "text-ink-2"}`}
      >
        {props.option.text}
      </label>
      {description === undefined ? null : (
        <span id={props.describedBy} className="radio-about text-sm text-ink-3">
          {description}
        </span>
      )}
    </span>
  );
}

export function RadioGroup(props: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly RadioOption[];
  readonly disabled?: boolean;
  readonly describedBy?: string | undefined;
  readonly onChoose: (value: string) => void;
}): ReactNode {
  const group = useId();
  const described = props.options.some(
    (option) => option.description !== undefined,
  );
  return (
    <RadioGroupPrimitive.Root
      className={described ? "grid gap-2" : "flex items-center gap-4"}
      aria-label={props.label}
      aria-describedby={props.describedBy}
      value={props.value}
      disabled={props.disabled ?? false}
      onValueChange={props.onChoose}
    >
      {props.options.map((option, at) => (
        <RadioGroupOption
          key={option.value}
          option={option}
          itemId={`${group}-${option.value}`}
          describedBy={`${group}-about-${String(at)}`}
        />
      ))}
    </RadioGroupPrimitive.Root>
  );
}
