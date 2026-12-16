import { assertNever } from "../domain/assertNever.ts";
import {
  projectDisplayNameSchema,
  projectNameSchema,
  tenantNameReserved,
} from "../contract/requests.ts";
import type { OperationId, Authority } from "./operationInbox.ts";
import { memberAuthority, type ProjectAccess } from "./projectAccess.ts";
import {
  projectAuthorityDefaults,
  projectTenantGrant,
  tenantMakerGrants,
  type ProjectGrant,
  type ProjectGrantWriter,
} from "./projectGrant.ts";
import type { Principal } from "./principal.ts";
import type { AccessErasure } from "./unrunDeletion.ts";
import {
  asProjectId,
  asTenantId,
  type NamedPartition,
  type Partition,
  type TenantId,
} from "./projectStore.ts";

export interface ProjectCreationRequest {
  readonly tenant: string;
  readonly project: string;
  readonly name: string;
  readonly operation: OperationId;
}

export type ProjectCreationField = "tenant" | "project" | "name";

export const allProjectCreationOutcomes = [
  "Created",
  "AlreadyCreated",
  "ProjectExists",
  "TenantTaken",
  "TenantReserved",
  "OperationConflict",
] as const;

export type ProjectCreationOutcome =
  (typeof allProjectCreationOutcomes)[number];

export interface ProjectCreationAnswer {
  readonly outcome: ProjectCreationOutcome;
  readonly name?: string;
  readonly tenantCreated: boolean;
  readonly grantsWritten: boolean;
  readonly operation: OperationId;
}

export type TenantStanding = "Administers" | "Claimed" | "Unclaimed";

export interface ProjectCreationWrite {
  readonly partition: Partition;
  readonly name: string;
  readonly standing: TenantStanding;
  readonly reserved: boolean;
  readonly operation: OperationId;
  readonly authority: Authority;
}

export interface TenantClaims {
  claimed(tenant: TenantId): Promise<boolean>;
}

export interface ProjectCreationStore {
  create(write: ProjectCreationWrite): Promise<ProjectCreationAnswer>;
  recordGrants(operation: OperationId): Promise<void>;
  vacated(partition: Partition): Promise<boolean>;
  fillVacancy(partition: Partition): Promise<void>;
}

export interface ProjectCreationAuthority {
  readonly grants: ProjectGrantWriter;
  readonly erasure: Pick<AccessErasure, "projectErased">;
}

export interface ProjectCreationPorts {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly store: ProjectCreationStore;
  readonly authority?: ProjectCreationAuthority;
}

export type ProjectCreationResult =
  | { readonly result: "Created"; readonly project: NamedPartition }
  | { readonly result: "AlreadyCreated"; readonly project: NamedPartition }
  | { readonly result: "ProjectExists" }
  | { readonly result: "TenantTaken" }
  | { readonly result: "OperationConflict" }
  | { readonly result: "NameInvalid"; readonly field: ProjectCreationField }
  | { readonly result: "TenantCreationNotPermitted" }
  | { readonly result: "TenantReserved" }
  | { readonly result: "NotConfigured" };

export interface ProjectCreation {
  create(
    principal: Principal,
    request: ProjectCreationRequest,
  ): Promise<ProjectCreationResult>;
}

export function projectCreationNameFault(
  request: Pick<ProjectCreationRequest, "tenant" | "project" | "name">,
): ProjectCreationField | undefined {
  if (!projectNameSchema.safeParse(request.tenant).success) return "tenant";
  if (!projectNameSchema.safeParse(request.project).success) return "project";
  if (!projectDisplayNameSchema.safeParse(request.name).success) return "name";
  return undefined;
}

export function projectCreationGrants(
  principal: Principal,
  partition: Partition,
  tenantCreated: boolean,
): readonly ProjectGrant[] {
  return [
    ...(tenantCreated ? tenantMakerGrants(principal, partition.tenant) : []),
    projectTenantGrant(partition),
    ...projectAuthorityDefaults(partition),
  ];
}

async function projectCreationStanding(
  ports: ProjectCreationPorts,
  principal: Principal,
  partition: Partition,
): Promise<TenantStanding> {
  const administers = await ports.access.authorizeTenant(
    principal,
    partition.tenant,
    "AdministerTenant",
  );
  if (administers !== undefined) return "Administers";
  return (await ports.claims.claimed(partition.tenant))
    ? "Claimed"
    : "Unclaimed";
}

async function projectCreationCreate(
  ports: ProjectCreationPorts,
  authority: ProjectCreationAuthority,
  principal: Principal,
  request: ProjectCreationRequest,
): Promise<ProjectCreationResult> {
  const field = projectCreationNameFault(request);
  if (field !== undefined) return { result: "NameInvalid", field };
  const partition: Partition = {
    tenant: asTenantId(request.tenant),
    project: asProjectId(request.project),
  };
  const standing = await projectCreationStanding(ports, principal, partition);
  if (
    standing === "Unclaimed" &&
    (await ports.access.authorizeSite(principal, "CreateTenant")) === undefined
  )
    return { result: "TenantCreationNotPermitted" };
  const answer = await ports.store.create({
    partition,
    name: projectDisplayNameSchema.parse(request.name),
    standing,
    reserved: tenantNameReserved(partition.tenant),
    operation: request.operation,
    authority: memberAuthority(principal),
  });
  switch (answer.outcome) {
    case "Created":
    case "AlreadyCreated":
      if (!answer.grantsWritten) {
        if (await ports.store.vacated(partition)) {
          await authority.erasure.projectErased(partition);
          await ports.store.fillVacancy(partition);
        }
        await authority.grants.writeAll(
          projectCreationGrants(principal, partition, answer.tenantCreated),
        );
        await ports.store.recordGrants(answer.operation);
      }
      return {
        result: answer.outcome,
        project: { ...partition, name: projectCreationNamed(answer) },
      };
    case "ProjectExists":
    case "TenantTaken":
    case "TenantReserved":
    case "OperationConflict":
      return { result: answer.outcome };
    default:
      return assertNever(answer.outcome);
  }
}

function projectCreationNamed(answer: ProjectCreationAnswer): string {
  if (answer.name === undefined)
    throw new Error(
      `project creation: ${answer.outcome} answered no name for ${answer.operation}`,
    );
  return answer.name;
}

export function projectCreation(ports: ProjectCreationPorts): ProjectCreation {
  return {
    create: (principal, request) => {
      const authority = ports.authority;
      if (authority === undefined)
        return Promise.resolve({ result: "NotConfigured" });
      return projectCreationCreate(ports, authority, principal, request);
    },
  };
}
