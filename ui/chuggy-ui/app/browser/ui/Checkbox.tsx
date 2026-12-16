import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { useId } from "react";
import type { ReactNode } from "react";

import "./Checkbox.css";

function CheckboxMark(): ReactNode {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className="checkbox-mark">
      <path
        d="M2.5 6.5 L5 9 L9.5 3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Checkbox(props: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly held?: boolean;
  readonly bare?: boolean;
}): ReactNode {
  const id = useId();
  const bare = props.bare === true;
  const held = props.held === true;
  const still = held || props.disabled === true;
  const box = (
    <CheckboxPrimitive.Root
      id={id}
      className="checkbox"
      checked={props.checked}
      disabled={props.disabled ?? false}
      onCheckedChange={(checked) => {
        if (!held) props.onChange(checked === true);
      }}
      {...(held ? { "aria-disabled": true } : {})}
      {...(bare ? { "aria-label": props.label } : {})}
    >
      <CheckboxPrimitive.Indicator className="flex">
        <CheckboxMark />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
  if (bare) return box;
  return (
    <span className="inline-flex items-center gap-2">
      {box}
      <label
        htmlFor={id}
        className={`text-md ${still ? "text-ink-3" : "text-ink-2"}`}
      >
        {props.label}
      </label>
    </span>
  );
}
