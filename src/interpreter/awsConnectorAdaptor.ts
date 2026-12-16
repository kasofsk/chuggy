import type { Connector } from "../contract/connectors.ts";
import { textCodePointsCount } from "../contract/http.ts";
import type { WorkerHeldCredentialBundle } from "../contract/workerPlane.ts";
import {
  connectorCredentialBundle,
  connectorTokenFile,
} from "./connectorCredentialBundle.ts";
import type {
  JobIdentitySubject,
  JobIdentityTarget,
} from "./jobIdentityToken.ts";

export type AwsConnector = Extract<Connector, { readonly kind: "Aws" }>;

export const awsTokenAudience = "sts.amazonaws.com";

export const awsSubjectBytesMax = 255;

export const awsSessionTagClaimPrefix =
  "https://aws.amazon.com/tags/principal_tags/";

export const awsSessionTagValueCharsMax = 256;

const awsSessionTagValuePattern = /^[\p{L}\p{N} _.:/=+\-@]*$/u;

const awsSessionTagValuePrefixReserved = "aws:";

export type AwsTokenTargetRefusal = {
  readonly reason:
    | "SessionTagTooLong"
    | "SessionTagCharacterRefused"
    | "SessionTagPrefixReserved";
  readonly key: string;
};

export type AwsTokenTargetBuilt =
  | { readonly result: "Target"; readonly target: JobIdentityTarget }
  | { readonly result: "Refused"; readonly refusal: AwsTokenTargetRefusal };

export function awsSessionTags(
  subject: JobIdentitySubject,
): readonly (readonly [string, string])[] {
  const tags: [string, string][] = [
    ["tenant", subject.tenant],
    ["project", subject.project],
    ["workload", subject.workload],
    ["task_kind", subject.task.taskKind === "Work" ? "work" : "evaluation"],
  ];
  if (subject.task.taskKind === "Evaluation")
    tags.push(["evaluator", String(subject.task.evaluator)]);
  tags.push(["ticket", String(subject.ticket)]);
  if (subject.repository !== undefined)
    tags.push(["repository", subject.repository]);
  return tags;
}

function awsTokenTargetRefusal(
  key: string,
  value: string,
): AwsTokenTargetRefusal | undefined {
  if (textCodePointsCount(value) > awsSessionTagValueCharsMax)
    return { reason: "SessionTagTooLong", key };
  if (!awsSessionTagValuePattern.test(value))
    return { reason: "SessionTagCharacterRefused", key };
  if (value.toLowerCase().startsWith(awsSessionTagValuePrefixReserved))
    return { reason: "SessionTagPrefixReserved", key };
  return undefined;
}

export function awsTokenTarget(
  connector: AwsConnector,
  subject: JobIdentitySubject,
): AwsTokenTargetBuilt {
  const claims: Record<string, string> = {};
  if (connector.settings.sessionTags === true)
    for (const [key, value] of awsSessionTags(subject)) {
      const refusal = awsTokenTargetRefusal(key, value);
      if (refusal !== undefined) return { result: "Refused", refusal };
      claims[`${awsSessionTagClaimPrefix}${key}`] = value;
    }
  return {
    result: "Target",
    target: {
      audience: awsTokenAudience,
      subjectBytesMax: awsSubjectBytesMax,
      claims,
    },
  };
}

export function awsCredentialBundle(
  connector: AwsConnector,
  token: string,
  expiresAtMs: number,
): WorkerHeldCredentialBundle {
  return connectorCredentialBundle(connector, token, expiresAtMs, {
    files: [],
    variables: [
      {
        kind: "Path",
        variable: "AWS_WEB_IDENTITY_TOKEN_FILE",
        file: connectorTokenFile,
      },
      {
        kind: "Value",
        variable: "AWS_ROLE_ARN",
        value: connector.settings.roleArn,
      },
    ],
  });
}
