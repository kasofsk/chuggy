/**
 * The administrative command that grants and revokes project access.
 *
 * IT WRITES A RELATION TUPLE, NOT A ROW. Access is the authority's to hold, so
 * this command connects to the authority's write side and to nothing else; the
 * database it used to write is not involved and no identity in it is.
 *
 * THE ISSUER VARIABLE IS THE SERVER'S OWN. An administrator provisions against
 * the issuer the API validates rather than a second copy of it, and the
 * principal is then derived by the function the API derives its own with.
 *
 * THERE IS NO PROJECT PRECONDITION. A tuple names an object rather than
 * referencing a row, so a grant written before its project exists is one that
 * starts answering when the project does — which is what lets an operator
 * write every member's access before the release that reads it.
 *
 * A PERSON'S PROJECT GRANT LINKS THE PROJECT TO ITS TENANT. The link is written
 * beside the grant because a project with no link does not hold its tenant,
 * which would then go to the first principal the site lets make a tenant to ask
 * for it. A revocation leaves
 * the link, which is the project's rather than the person's.
 *
 * THE SITE IS NAMED, NEVER DEFAULTED TO. A site grant is asked for by
 * `CHUG_PROVISION_LEVEL=site` and writes only the site's `admins`; beside a
 * tenant, a project or another relation it is refused before anything is
 * written, and without the level the command is a tenant's or a project's, so
 * a forgotten variable never makes anyone the site's administrator.
 */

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

/** The site's `admins` for the person the variables name, refused beside anything a site grant does not read. */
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

/**
 * The tuples the variables name, with the project's `tenant` link beside a
 * person's project grant, written first so a grant that fails after it leaves
 * the tenant held. A project is what decides which namespace the relation is
 * looked for in, and the link is the one arm naming no person.
 */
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

/** What one holder is reported as, in the notation the authority's own tuples use. */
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

/** What one tuple is reported as, naming the holder the authority will answer for. */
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
