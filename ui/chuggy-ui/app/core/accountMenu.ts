import type { AccessCallerAccount } from "../../../../src/contract/accessPlane.ts";

export interface AccountMenuShown {
  readonly login: string | undefined;
  readonly email: string | undefined;
  readonly initials: string | undefined;
}

const accountMenuInitialsWordsMax = 2;

function accountMenuInitials(name: string): string | undefined {
  const words = name
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "")
    .slice(0, accountMenuInitialsWordsMax);
  if (words.length === 0) return undefined;
  return words
    .map((word) => String.fromCodePoint(word.codePointAt(0) ?? 0))
    .join("")
    .toUpperCase();
}

export function accountMenuShown(
  account: AccessCallerAccount | undefined,
): AccountMenuShown {
  const login = account?.githubLogin;
  const email = account?.email;
  const initials =
    (login === undefined ? undefined : accountMenuInitials(login)) ??
    (email === undefined
      ? undefined
      : accountMenuInitials(email.slice(0, email.lastIndexOf("@"))));
  return { login, email, initials };
}
