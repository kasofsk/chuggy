import { principalCharsMax } from "../contract/http.ts";
import { asBoundedText } from "./boundedText.ts";

declare const principalBrand: unique symbol;

export type Principal = string & { readonly [principalBrand]: true };

export { principalCharsMax };

export function asPrincipal(value: string): Principal {
  return asBoundedText(value, "principal", principalCharsMax) as Principal;
}

export function oidcPrincipal(issuer: string, subject: string): Principal {
  if (issuer.length === 0) throw new RangeError("OIDC issuer is empty");
  if (subject.length === 0) throw new RangeError("OIDC subject is empty");
  return asPrincipal(`${String(issuer.length)}:${issuer}${subject}`);
}

export function oidcPrincipalSubject(
  issuer: string,
  principal: string,
): string | undefined {
  const prefix = `${String(issuer.length)}:${issuer}`;
  return principal.startsWith(prefix) && principal.length > prefix.length
    ? principal.slice(prefix.length)
    : undefined;
}
