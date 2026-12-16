import {
  agreementPlaneRoutes,
  agreementPoliciesSchema,
  agreementStandingSchema,
  type AgreementPolicies,
  type AgreementRequest,
  type AgreementStanding,
} from "../../../../src/contract/agreementPlane.ts";

import { apiRead } from "./apiRequest.ts";
import type { ApiPorts, ApiResult } from "./apiRequest.ts";

export function apiAgreementPolicies(
  ports: ApiPorts,
): Promise<ApiResult<AgreementPolicies>> {
  return apiRead(ports, agreementPlaneRoutes.policies, (value) =>
    agreementPoliciesSchema.parse(value),
  );
}

export function apiAgreementStanding(
  ports: ApiPorts,
): Promise<ApiResult<AgreementStanding>> {
  return apiRead(ports, agreementPlaneRoutes.standing, (value) =>
    agreementStandingSchema.parse(value),
  );
}

export function apiAgree(
  ports: ApiPorts,
  request: AgreementRequest,
): Promise<ApiResult<AgreementStanding>> {
  return apiRead(
    ports,
    { ...agreementPlaneRoutes.agreements, body: request },
    (value) => agreementStandingSchema.parse(value),
  );
}
