import { accessShadowProcessLog } from "../interpreter/accessShadow.ts";
import {
  projectPrincipalGrant,
  projectTenantGrant,
  projectTenantRelation,
  sitePrincipalGrant,
  tenantPrincipalGrant,
  type ProjectGrant,
  type ProjectGrantSubject,
} from "../interpreter/projectGrant.ts";
import { accessAuthority } from "./accessAuthority.ts";
import { planeEnvironmentPositive } from "./planeEnvironment.ts";

const actionVariable = "CHUG_PROVISION_ACTION";
const issuerVariable = "CHUG_API_OIDC_ISSUER";
const subjectVariable = "CHUG_PROVISION_SUBJECT";
const tenantVariable = "CHUG_PROVISION_TENANT";
const projectVariable = "CHUG_PROVISION_PROJECT";
const relationVariable = "CHUG_PROVISION_RELATION";
const levelVariable = "CHUG_PROVISION_LEVEL";

const siteLevel = "site";
const siteAdministratorRelation = "admins";

const grantAction = "grant";
const revokeAction = "revoke";

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.length === 0)
    throw new Error(`${name} is required`);
  return value;
}

function optionalEnvironment(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value.length === 0 ? undefined : value;
}

function provisionAction(): "Grant" | "Revoke" {
  const value = requiredEnvironment(actionVariable);
  if (value === grantAction) return "Grant";
  if (value === revokeAction) return "Revoke";
  throw new Error(
    `${actionVariable} must be ${grantAction} or ${revokeAction}`,
  );
}

function provisionSiteGrant(): ProjectGrant {
  for (const variable of [tenantVariable, projectVariable])
    if (optionalEnvironment(variable) !== undefined)
      throw new Error(
        `${levelVariable}=${siteLevel} names no tenant or project, so ${variable} must be unset`,
      );
  const relation = requiredEnvironment(relationVariable);
  if (relation !== siteAdministratorRelation)
    throw new Error(
      `${levelVariable}=${siteLevel} writes only ${relationVariable}=${siteAdministratorRelation}`,
    );
  return sitePrincipalGrant({
    issuer: requiredEnvironment(issuerVariable),
    subject: requiredEnvironment(subjectVariable),
    relation,
  });
}

function provisionGrants(action: "Grant" | "Revoke"): readonly ProjectGrant[] {
  const level = optionalEnvironment(levelVariable);
  if (level !== undefined) {
    if (level !== siteLevel)
      throw new Error(`${levelVariable} must be ${siteLevel} or unset`);
    return [provisionSiteGrant()];
  }
  const tenant = requiredEnvironment(tenantVariable);
  const relation = requiredEnvironment(relationVariable);
  const project = optionalEnvironment(projectVariable);
  if (project === undefined)
    return [
      tenantPrincipalGrant({
        issuer: requiredEnvironment(issuerVariable),
        subject: requiredEnvironment(subjectVariable),
        tenant,
        relation,
      }),
    ];
  const link = projectTenantGrant({ tenant, project });
  if (relation === projectTenantRelation) return [link];
  const granted = projectPrincipalGrant({
    issuer: requiredEnvironment(issuerVariable),
    subject: requiredEnvironment(subjectVariable),
    tenant,
    project,
    relation,
  });
  return action === "Grant" ? [link, granted] : [granted];
}

function provisionHolderText(holder: ProjectGrantSubject): string {
  switch (holder.subject) {
    case "Principal":
      return holder.principal;
    case "Object":
      return `${holder.namespace}:${holder.object}`;
    case "Holders":
      return `${holder.namespace}:${holder.object}#${holder.relation}`;
  }
}

function provisionGrantText(grant: ProjectGrant): string {
  return `${grant.namespace}:${grant.object}#${grant.relation} for ${provisionHolderText(grant.holder)}`;
}

async function main(): Promise<void> {
  const action = provisionAction();
  const named = provisionGrants(action);
  const authority = accessAuthority(
    "CHUG_PROVISION_",
    process.env,
    {
      read: "Unread",
      write: "Required",
      timeout: "Unread",
      bound: planeEnvironmentPositive,
    },
    accessShadowProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
  try {
    for (const grant of named) {
      if (action === "Grant") {
        await authority.grants.write(grant);
        process.stdout.write(`granted ${provisionGrantText(grant)}\n`);
      } else {
        await authority.grants.remove(grant);
        process.stdout.write(`revoked ${provisionGrantText(grant)}\n`);
      }
    }
  } finally {
    authority.close();
  }
}

await main().catch((failure: unknown) => {
  const message =
    failure instanceof Error ? failure.message : "unknown provisioning failure";
  process.stderr.write(`provision project access: ${message}\n`);
  process.exitCode = 1;
});
