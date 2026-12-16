import {
  agreementPlanePersonStandingPath,
  agreementStandingSchema,
  type AgreementStanding,
} from "../../contract/agreementPlane.ts";
import {
  AgreementStandingUnavailable,
  type AgreementStandings,
} from "../../interpreter/agreementStanding.ts";
import {
  boundedJsonRequest,
  BoundedJsonUnanswered,
  type BoundedJsonAnswer,
} from "../../interpreter/boundedJsonRequest.ts";
import type { Principal } from "../../interpreter/principal.ts";

export interface AgreementStandingSettings {
  readonly url: string;
  readonly requestTimeoutMs: number;
}

export const agreementStandingBytesMax = 256 * 1024;

export const agreementStandingReadsMax = 1_024;

function agreementStandingUrl(
  settings: AgreementStandingSettings,
  principal: Principal,
): URL {
  const base = settings.url.endsWith("/") ? settings.url : `${settings.url}/`;
  return new URL(agreementPlanePersonStandingPath(principal).slice(1), base);
}

async function agreementStandingAsked(
  settings: AgreementStandingSettings,
  fetcher: typeof fetch,
  principal: Principal,
): Promise<BoundedJsonAnswer> {
  try {
    return await boundedJsonRequest({
      fetcher,
      url: agreementStandingUrl(settings, principal),
      method: "GET",
      signal: AbortSignal.timeout(settings.requestTimeoutMs),
      bytesMax: agreementStandingBytesMax,
      readsMax: agreementStandingReadsMax,
    });
  } catch (failure) {
    if (failure instanceof BoundedJsonUnanswered)
      throw new AgreementStandingUnavailable(failure.message);
    throw failure;
  }
}

async function agreementStandingRead(
  settings: AgreementStandingSettings,
  fetcher: typeof fetch,
  principal: Principal,
): Promise<AgreementStanding> {
  const answer = await agreementStandingAsked(settings, fetcher, principal);
  if (answer.status !== 200)
    throw new AgreementStandingUnavailable(
      `the plane answered ${String(answer.status)}`,
    );
  const read = agreementStandingSchema.safeParse(answer.json);
  if (!read.success)
    throw new AgreementStandingUnavailable(
      "the plane answered a body that is not a standing",
    );
  return read.data;
}

export function agreementPlaneStandings(
  settings: AgreementStandingSettings,
  fetcher: typeof fetch = fetch,
): AgreementStandings {
  return {
    standing: (principal) =>
      agreementStandingRead(settings, fetcher, principal),
  };
}
