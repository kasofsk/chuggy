import type { AgreementStanding } from "../contract/agreementPlane.ts";
import type { Principal } from "./principal.ts";

export class AgreementStandingUnavailable extends Error {
  constructor(why: string) {
    super(`agreement standing: ${why}`);
    this.name = "AgreementStandingUnavailable";
  }
}

export interface AgreementStandings {
  standing(principal: Principal): Promise<AgreementStanding>;
}

export function agreementStandingAgreed(standing: AgreementStanding): boolean {
  return standing.policies.every((entry) => entry.agreedAt !== undefined);
}
