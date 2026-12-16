import type { AccessCallerAccount } from "../contract/accessPlane.ts";
import type { AccessDirectory } from "./accessDirectory.ts";
import { accessAccountsNamed } from "./accessPlane.ts";
import { oidcPrincipalSubject, type Principal } from "./principal.ts";

export interface AccessCallerAccountPorts {
  readonly directory?: AccessDirectory | undefined;
}

export interface AccessCallerAccountSettings {
  readonly issuer: string;
}

export interface AccessCallerAccountRead {
  callerAccount(caller: Principal): Promise<AccessCallerAccount | undefined>;
}

async function accessCallerAccountNamed(
  ports: AccessCallerAccountPorts,
  settings: AccessCallerAccountSettings,
  caller: Principal,
): Promise<AccessCallerAccount | undefined> {
  const subject = oidcPrincipalSubject(settings.issuer, caller);
  if (subject === undefined) return undefined;
  const [named] = await accessAccountsNamed(ports.directory, [
    { subject, principal: caller },
  ]);
  return named;
}

export function accessCallerAccount(
  ports: AccessCallerAccountPorts,
  settings: AccessCallerAccountSettings,
): AccessCallerAccountRead {
  return {
    callerAccount: (caller) =>
      accessCallerAccountNamed(ports, settings, caller),
  };
}
