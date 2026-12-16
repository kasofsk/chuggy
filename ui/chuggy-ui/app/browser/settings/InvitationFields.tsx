import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  tenantInvitationAccountLine,
  tenantInvitationEmailFault,
  tenantInvitationGithubFault,
} from "../../core/tenantPeople.ts";
import { Input } from "../ui/Input.tsx";

export const invitationLabelClassName = "text-sm font-medium text-ink-3";

export function InvitationFault(props: {
  readonly fault: string | undefined;
  readonly about?: string | undefined;
  readonly id?: string | undefined;
}): ReactNode {
  return (
    <span
      id={props.id}
      className={`text-xs ${props.fault === undefined ? "font-regular" : "text-tone-fail"}`}
    >
      {props.fault ?? props.about}
    </span>
  );
}

export function InvitationText(props: {
  readonly label: string;
  readonly value: string;
  readonly fault: string | undefined;
  readonly about?: string | undefined;
  readonly line?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const hint = props.fault === undefined ? props.about : undefined;
  return (
    <div className="grid gap-1">
      <Input
        labelShown
        label={props.label}
        value={props.value}
        onChange={props.onChange}
        disabled={props.disabled}
        {...(hint === undefined ? {} : { hint })}
        {...(props.fault === undefined ? {} : { error: props.fault })}
      />
      {props.line === undefined ? null : (
        <span className="text-xs font-regular">{props.line}</span>
      )}
    </div>
  );
}

interface InvitationField {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly onChange: (value: string) => void;
}

export function InvitationEmail(props: InvitationField): ReactNode {
  const text = useCopyText();
  const fault = tenantInvitationEmailFault(props.value);
  return (
    <InvitationText
      label={text({ id: "settings-invitation-email" })}
      fault={fault === undefined ? undefined : text(fault)}
      {...props}
    />
  );
}

export function InvitationGithub(
  props: InvitationField & {
    readonly abilities: { readonly createAccount: boolean } | undefined;
  },
): ReactNode {
  const { abilities, ...field } = props;
  const text = useCopyText();
  const fault = tenantInvitationGithubFault(field.value);
  const line = tenantInvitationAccountLine(abilities);
  return (
    <InvitationText
      label={text({ id: "settings-invitation-github" })}
      fault={fault === undefined ? undefined : text(fault)}
      line={line === undefined ? undefined : text(line)}
      {...field}
    />
  );
}
