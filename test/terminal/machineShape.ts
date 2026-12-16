export interface MachineFailure {
  readonly exit: number;
  readonly aside: string;
  readonly echoes: boolean;
}

export type MachineAct =
  "install" | "register" | "service" | "reload" | "start" | "restart";

export interface MachineKnobs {
  readonly prefix: string;
  readonly version: string;
  readonly engines: Readonly<Record<string, boolean>>;
  readonly memoryBytes: number;
  readonly services: boolean;
  readonly lingerSaid: boolean;
  readonly lingerAsks: boolean;
  readonly stays: boolean;
  readonly polls: boolean;
  readonly doctor: { readonly aside: string; readonly exit: number } | null;
  readonly fails: Readonly<Partial<Record<MachineAct, MachineFailure>>>;
}

export interface MachineState {
  readonly linger: boolean;
  readonly units: Readonly<
    Record<string, { readonly enabled: boolean; readonly active: boolean }>
  >;
}

export interface MachineCall {
  readonly name: string;
  readonly argv: readonly string[];
  readonly stdin: string;
  readonly leads: boolean;
}

export const machineFiles = {
  knobs: "knobs.json",
  state: "state.json",
  calls: "calls",
} as const;

export const machineSender = "x-stand-in-sender";

export function machineNamePart(text: string): string {
  return [...new TextEncoder().encode(text)]
    .map((octet) =>
      /[A-Za-z0-9-]/u.test(String.fromCharCode(octet))
        ? String.fromCharCode(octet)
        : `_${octet.toString(16).padStart(2, "0")}`,
    )
    .join("");
}

export const machineRunAs = "STAND_IN_RUN_AS";

export function machineWrapper(
  node: string,
  script: string,
  state: string,
  name: string,
): string {
  return `#!/bin/sh\nexport ${machineRunAs}="$0"\nexec '${node}' '${script}' '${state}' '${name}' "$@"\n`;
}
