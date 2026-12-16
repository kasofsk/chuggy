import {
  accessOwnedTenantSchema,
  accessWorkspaceLinkDisplayName,
  type AccessInvitationGrants,
  type AccessInviteLink,
  type AccessInviteLinkMinted,
  type AccessInviteLinkRedeemed,
  type AccessInviteLinkSummary,
  type AccessInviteLinks,
  type AccessTenantRole,
  type AccessWorkspaceLink,
  type AccessWorkspaceLinkCreation,
  type AccessWorkspaceLinks,
} from "../contract/accessPlane.ts";
import {
  accessDirectorySubject,
  type AccessDirectory,
} from "./accessDirectory.ts";
import {
  accessInvitationAdmitted,
  accessInvitationGrantable,
  accessInvitationGrants,
} from "./accessInvitation.ts";
import {
  accessAccountsNamed,
  accessTenantListed,
  type AccessTupleReader,
} from "./accessPlane.ts";
import {
  accessOwnerInvitationAdmitted,
  accessOwnerInvitationGrants,
} from "./accessOwnerInvitation.ts";
import { oidcPrincipalSubject, type Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { TenantClaims } from "./projectCreation.ts";
import {
  accessTenantDisplayNames,
  type AccessTenantNameStore,
} from "./accessTenantNames.ts";
import type { ProjectGrantWriter } from "./projectGrant.ts";
import { asTenantId, type TenantId } from "./projectStore.ts";

export interface AccessInviteLinkGrants {
  readonly role: AccessTenantRole;
  readonly projects: NonNullable<AccessInvitationGrants["projects"]>;
}

export type AccessInviteLinkStored = AccessInviteLinkGrants & {
  readonly link: string;
  readonly newAccounts: boolean;
  readonly mintedBy: string;
  readonly mintedAtMs: number;
  readonly expiresAtMs: number;
} & (
    | { readonly state: "Open" | "Revoked" | "Expired" }
    | {
        readonly state: "Used";
        readonly usedBy: string;
        readonly usedAtMs: number;
      }
  );

export type AccessInviteLinkPresented = { readonly mintedBy: string } & (
  | { readonly kind: "Workspace" }
  | {
      readonly kind: "Tenant";
      readonly tenant: TenantId;
      readonly role: AccessTenantRole;
    }
);

export interface AccessInviteLinkMint extends AccessInviteLinkGrants {
  readonly tenant: TenantId;
  readonly digest: string;
  readonly newAccounts: boolean;
  readonly mintedBy: string;
}

export interface AccessWorkspaceLinkMint {
  readonly digest: string;
  readonly createAccounts: boolean;
  readonly note: string | undefined;
  readonly newAccounts: boolean;
  readonly mintedBy: string;
}

export type AccessWorkspaceLinkStored = {
  readonly link: string;
  readonly createAccounts: boolean;
  readonly note: string | undefined;
  readonly newAccounts: boolean;
  readonly mintedBy: string;
  readonly mintedAtMs: number;
  readonly expiresAtMs: number;
} & (
  | { readonly state: "Open" | "Revoked" | "Expired" }
  | {
      readonly state: "Used";
      readonly usedBy: string;
      readonly usedAtMs: number;
      readonly workspace: TenantId;
    }
);

export type AccessWorkspaceLinkSpent =
  | {
      readonly spent: "Spent";
      readonly link: string;
      readonly createAccounts: boolean;
    }
  | { readonly spent: "Taken" };

export type AccessInviteLinkWritten =
  | {
      readonly written: "Minted";
      readonly link: string;
      readonly expiresAtMs: number;
    }
  | { readonly written: "LimitReached" };

export interface AccessInviteLinkSpent extends AccessInviteLinkGrants {
  readonly link: string;
  readonly tenant: TenantId;
}

export interface AccessInviteLinkStore {
  mint(link: AccessInviteLinkMint): Promise<AccessInviteLinkWritten>;
  listed(tenant: TenantId): Promise<readonly AccessInviteLinkStored[]>;
  held(
    tenant: TenantId,
    link: string,
  ): Promise<(AccessInviteLinkGrants & { readonly open: boolean }) | undefined>;
  revoke(tenant: TenantId, link: string): Promise<boolean>;
  spend(
    digest: string,
    subject: string,
  ): Promise<AccessInviteLinkSpent | undefined>;
  restore(link: string): Promise<boolean>;
  opened(
    digest: string,
  ): Promise<{ readonly newAccounts: boolean } | undefined>;
  presented(digest: string): Promise<"Tenant" | "Workspace" | undefined>;
  summarized(digest: string): Promise<AccessInviteLinkPresented | undefined>;
  usedBy(
    digest: string,
    subject: string,
  ): Promise<AccessInviteLinkUsed | undefined>;
  workspaceMint(
    link: AccessWorkspaceLinkMint,
  ): Promise<AccessInviteLinkWritten>;
  workspaceListed(): Promise<readonly AccessWorkspaceLinkStored[]>;
  workspaceHeld(
    link: string,
  ): Promise<
    { readonly createAccounts: boolean; readonly open: boolean } | undefined
  >;
  workspaceRevoke(link: string): Promise<boolean>;
  workspaceSpend(
    digest: string,
    subject: string,
    workspace: TenantId,
  ): Promise<AccessWorkspaceLinkSpent | undefined>;
}

export type AccessInviteLinkUsed =
  | ({
      readonly kind: "Tenant";
      readonly tenant: TenantId;
    } & AccessInviteLinkGrants)
  | { readonly kind: "Workspace"; readonly workspace: TenantId };

export interface AccessInviteLinkSecrets {
  readonly draw: () => string;
  readonly digest: (token: string) => string;
  readonly workspace: () => string;
}

export interface AccessInviteLinkPorts {
  readonly access: ProjectAccess;
  readonly tuples: AccessTupleReader;
  readonly grants: ProjectGrantWriter;
  readonly claims: TenantClaims;
  readonly directory?: AccessDirectory | undefined;
  readonly links?:
    | {
        readonly store: AccessInviteLinkStore;
        readonly secrets: AccessInviteLinkSecrets;
        readonly names: AccessTenantNameStore;
      }
    | undefined;
}

export interface AccessInviteLinkSettings {
  readonly issuer: string;
}

export interface AccessInviteLinkRefusal {
  readonly outcome: "NotConfigured" | "Absent";
}

export type AccessInviteLinkMintResult =
  | { readonly outcome: "Minted"; readonly minted: AccessInviteLinkMinted }
  | AccessInviteLinkRefusal
  | { readonly outcome: "ProjectUnknown" | "Refused" | "LimitReached" };

export type AccessInviteLinksResult =
  | { readonly outcome: "Listed"; readonly listed: AccessInviteLinks }
  | AccessInviteLinkRefusal;

export type AccessWorkspaceLinkMintResult =
  | { readonly outcome: "Minted"; readonly minted: AccessInviteLinkMinted }
  | AccessInviteLinkRefusal
  | { readonly outcome: "Refused" | "LimitReached" };

export type AccessWorkspaceLinksResult =
  | { readonly outcome: "Listed"; readonly listed: AccessWorkspaceLinks }
  | AccessInviteLinkRefusal;

export type AccessInviteLinkRevocation =
  | AccessInviteLinkRefusal
  | { readonly outcome: "Revoked" | "Refused" | "Ended" };

export type AccessInviteLinkRedemption =
  | {
      readonly outcome: "Redeemed";
      readonly redeemed: AccessInviteLinkRedeemed;
    }
  | AccessInviteLinkRefusal
  | { readonly outcome: "TenantTaken" };

export type AccessInviteLinkSummaryResult =
  | {
      readonly outcome: "Summarized";
      readonly summary: AccessInviteLinkSummary;
    }
  | { readonly outcome: "NotConfigured" };

export interface AccessInviteLinkService {
  mint(
    caller: Principal,
    tenant: TenantId,
    grants: AccessInvitationGrants,
  ): Promise<AccessInviteLinkMintResult>;
  listed(caller: Principal, tenant: TenantId): Promise<AccessInviteLinksResult>;
  revoked(
    caller: Principal,
    tenant: TenantId,
    link: string,
  ): Promise<AccessInviteLinkRevocation>;
  workspaceMint(
    caller: Principal,
    creation: AccessWorkspaceLinkCreation,
  ): Promise<AccessWorkspaceLinkMintResult>;
  workspaceListed(caller: Principal): Promise<AccessWorkspaceLinksResult>;
  workspaceRevoked(
    caller: Principal,
    link: string,
  ): Promise<AccessInviteLinkRevocation>;
  redeemed(
    caller: Principal,
    token: string,
  ): Promise<AccessInviteLinkRedemption>;
  summarized(token: string): Promise<AccessInviteLinkSummaryResult>;
  registrationAdmitted(token: string | undefined): Promise<boolean>;
}

function accessInviteLinkSubject(issuer: string, caller: Principal): string {
  const subject = oidcPrincipalSubject(issuer, caller);
  if (subject === undefined)
    throw new RangeError(
      "access invite link: the caller is not a subject of the plane's issuer",
    );
  return subject;
}

type AccessInviteLinkKept = NonNullable<AccessInviteLinkPorts["links"]>;

function accessInviteLinkMintAnswer(
  written: AccessInviteLinkWritten,
  token: string,
  newAccounts: boolean,
):
  | { readonly outcome: "Minted"; readonly minted: AccessInviteLinkMinted }
  | { readonly outcome: "LimitReached" } {
  if (written.written === "LimitReached") return { outcome: "LimitReached" };
  return {
    outcome: "Minted",
    minted: {
      link: written.link,
      token,
      expiresAtMs: written.expiresAtMs,
      newAccounts,
    },
  };
}

async function accessInviteLinkMinted(
  ports: AccessInviteLinkPorts,
  links: AccessInviteLinkKept,
  settings: AccessInviteLinkSettings,
  request: {
    readonly caller: Principal;
    readonly tenant: TenantId;
    readonly grants: AccessInvitationGrants;
  },
): Promise<AccessInviteLinkMintResult> {
  const { caller, tenant, grants } = request;
  const refused = await accessInvitationAdmitted(ports, caller, tenant, grants);
  if (refused !== undefined) return { outcome: refused.invited };
  const newAccounts =
    (await ports.access.authorizeSite(caller, "CreateAccount")) !== undefined;
  const token = links.secrets.draw();
  const written = await links.store.mint({
    tenant,
    digest: links.secrets.digest(token),
    role: grants.role,
    projects: grants.projects ?? [],
    newAccounts,
    mintedBy: accessInviteLinkSubject(settings.issuer, caller),
  });
  return accessInviteLinkMintAnswer(written, token, newAccounts);
}

async function accessWorkspaceLinkMinted(
  ports: AccessInviteLinkPorts,
  links: AccessInviteLinkKept,
  settings: AccessInviteLinkSettings,
  request: {
    readonly caller: Principal;
    readonly creation: AccessWorkspaceLinkCreation;
  },
): Promise<AccessWorkspaceLinkMintResult> {
  const { caller, creation } = request;
  const refused = await accessOwnerInvitationAdmitted(
    ports.access,
    caller,
    creation,
  );
  if (refused !== undefined) return { outcome: refused.invited };
  const newAccounts =
    (await ports.access.authorizeSite(caller, "CreateAccount")) !== undefined;
  const token = links.secrets.draw();
  const written = await links.store.workspaceMint({
    digest: links.secrets.digest(token),
    createAccounts: creation.createAccounts,
    note: creation.note,
    newAccounts,
    mintedBy: accessInviteLinkSubject(settings.issuer, caller),
  });
  return accessInviteLinkMintAnswer(written, token, newAccounts);
}

async function accessInviteLinkPeople(
  directory: AccessDirectory | undefined,
  subjects: readonly string[],
): Promise<(subject: string) => AccessInviteLink["mintedBy"]> {
  const named = new Map(
    (
      await accessAccountsNamed(
        directory,
        [...new Set(subjects)].map((subject) => ({ subject })),
      )
    ).map((person) => [person.subject, person] as const),
  );
  return (subject) => named.get(subject) ?? { subject };
}

async function accessInviteLinksNamed(
  directory: AccessDirectory | undefined,
  stored: readonly AccessInviteLinkStored[],
): Promise<AccessInviteLinks> {
  const person = await accessInviteLinkPeople(
    directory,
    stored.flatMap((link) =>
      link.state === "Used" ? [link.mintedBy, link.usedBy] : [link.mintedBy],
    ),
  );
  return {
    links: stored.map((link): AccessInviteLink => {
      const kept = {
        link: link.link,
        role: link.role,
        projects: [...link.projects],
        newAccounts: link.newAccounts,
        mintedBy: person(link.mintedBy),
        mintedAtMs: link.mintedAtMs,
        expiresAtMs: link.expiresAtMs,
      };
      return link.state === "Used"
        ? {
            ...kept,
            state: link.state,
            usedBy: person(link.usedBy),
            usedAtMs: link.usedAtMs,
          }
        : { ...kept, state: link.state };
    }),
  };
}

async function accessWorkspaceLinksNamed(
  directory: AccessDirectory | undefined,
  stored: readonly AccessWorkspaceLinkStored[],
): Promise<AccessWorkspaceLinks> {
  const person = await accessInviteLinkPeople(
    directory,
    stored.flatMap((link) =>
      link.state === "Used" ? [link.mintedBy, link.usedBy] : [link.mintedBy],
    ),
  );
  return {
    links: stored.map((link): AccessWorkspaceLink => {
      const kept = {
        link: link.link,
        ...(link.note === undefined ? {} : { note: link.note }),
        createAccounts: link.createAccounts,
        newAccounts: link.newAccounts,
        mintedBy: person(link.mintedBy),
        mintedAtMs: link.mintedAtMs,
        expiresAtMs: link.expiresAtMs,
      };
      return link.state === "Used"
        ? {
            ...kept,
            state: link.state,
            usedBy: person(link.usedBy),
            usedAtMs: link.usedAtMs,
            workspace: link.workspace,
          }
        : { ...kept, state: link.state };
    }),
  };
}

async function accessInviteLinkRevoked(
  ports: AccessInviteLinkPorts,
  store: AccessInviteLinkStore,
  request: {
    readonly caller: Principal;
    readonly tenant: TenantId;
    readonly link: string;
  },
): Promise<AccessInviteLinkRevocation> {
  const { caller, tenant, link } = request;
  if (!(await accessTenantListed(ports.access, caller, tenant)))
    return { outcome: "Absent" };
  const held = await store.held(tenant, link);
  if (held === undefined) return { outcome: "Absent" };
  if (!(await accessInvitationGrantable(ports.access, caller, tenant, held)))
    return { outcome: "Refused" };
  if (!held.open) return { outcome: "Ended" };
  return (await store.revoke(tenant, link))
    ? { outcome: "Revoked" }
    : { outcome: "Ended" };
}

async function accessWorkspaceLinkRevoked(
  access: ProjectAccess,
  store: AccessInviteLinkStore,
  request: { readonly caller: Principal; readonly link: string },
): Promise<AccessInviteLinkRevocation> {
  const { caller, link } = request;
  if ((await access.authorizeSite(caller, "CreateTenant")) === undefined)
    return { outcome: "Absent" };
  const held = await store.workspaceHeld(link);
  if (held === undefined) return { outcome: "Absent" };
  if (
    held.createAccounts &&
    (await access.authorizeSite(caller, "ManageSiteAuthorities")) === undefined
  )
    return { outcome: "Refused" };
  if (!held.open) return { outcome: "Ended" };
  return (await store.workspaceRevoke(link))
    ? { outcome: "Revoked" }
    : { outcome: "Ended" };
}

async function accessInviteLinkGrantsWritten(
  ports: AccessInviteLinkPorts,
  store: AccessInviteLinkStore,
  link: string,
  grants: Parameters<ProjectGrantWriter["writeAll"]>[0],
): Promise<void> {
  try {
    await ports.grants.writeAll(grants);
  } catch (failure) {
    await store.restore(link);
    throw failure;
  }
}

async function accessInviteLinkUsedAnswer(
  store: AccessInviteLinkStore,
  digest: string,
  subject: string,
): Promise<AccessInviteLinkRedemption> {
  const used = await store.usedBy(digest, subject);
  if (used === undefined) return { outcome: "Absent" };
  switch (used.kind) {
    case "Tenant":
      return {
        outcome: "Redeemed",
        redeemed: {
          tenant: used.tenant,
          role: used.role,
          projects: [...used.projects],
        },
      };
    case "Workspace":
      return {
        outcome: "Redeemed",
        redeemed: { tenant: used.workspace, role: "Admin", projects: [] },
      };
  }
}

async function accessWorkspaceLinkRedeemedDisplayName(
  directory: AccessDirectory | undefined,
  subject: string,
): Promise<string> {
  if (directory === undefined || !accessDirectorySubject(subject))
    return accessWorkspaceLinkDisplayName(undefined);
  const account = (await directory.accounts([subject])).find(
    (found) => found.subject.toLowerCase() === subject.toLowerCase(),
  );
  return accessWorkspaceLinkDisplayName(account?.githubLogin);
}

async function accessWorkspaceLinkRedeemed(
  ports: AccessInviteLinkPorts,
  links: AccessInviteLinkKept,
  settings: AccessInviteLinkSettings,
  request: { readonly subject: string; readonly digest: string },
): Promise<AccessInviteLinkRedemption> {
  const { subject, digest } = request;
  const drawn = links.secrets.workspace();
  if (!accessOwnedTenantSchema.safeParse(drawn).success)
    throw new RangeError(
      "access workspace link: the drawn id is not a name a new tenant may take",
    );
  const tenant = asTenantId(drawn);
  if (await ports.claims.claimed(tenant)) return { outcome: "TenantTaken" };
  const displayName = await accessWorkspaceLinkRedeemedDisplayName(
    ports.directory,
    subject,
  );
  const spent = await links.store.workspaceSpend(digest, subject, tenant);
  if (spent === undefined)
    return accessInviteLinkUsedAnswer(links.store, digest, subject);
  if (spent.spent === "Taken") return { outcome: "TenantTaken" };
  await accessInviteLinkGrantsWritten(
    ports,
    links.store,
    spent.link,
    accessOwnerInvitationGrants(
      settings.issuer,
      tenant,
      subject,
      spent.createAccounts,
    ),
  );
  await links.names.renamed(tenant, displayName);
  return {
    outcome: "Redeemed",
    redeemed: { tenant, role: "Admin", projects: [] },
  };
}

async function accessInviteLinkRedeemed(
  ports: AccessInviteLinkPorts,
  links: AccessInviteLinkKept,
  settings: AccessInviteLinkSettings,
  request: {
    readonly caller: Principal;
    readonly token: string;
  },
): Promise<AccessInviteLinkRedemption> {
  const subject = accessInviteLinkSubject(settings.issuer, request.caller);
  const digest = links.secrets.digest(request.token);
  const presented = await links.store.presented(digest);
  if (presented === undefined)
    return accessInviteLinkUsedAnswer(links.store, digest, subject);
  if (presented === "Workspace")
    return accessWorkspaceLinkRedeemed(ports, links, settings, {
      subject,
      digest,
    });
  const spent = await links.store.spend(digest, subject);
  if (spent === undefined)
    return accessInviteLinkUsedAnswer(links.store, digest, subject);
  await accessInviteLinkGrantsWritten(
    ports,
    links.store,
    spent.link,
    accessInvitationGrants(settings.issuer, spent.tenant, spent, subject),
  );
  return {
    outcome: "Redeemed",
    redeemed: {
      tenant: spent.tenant,
      role: spent.role,
      projects: [...spent.projects],
    },
  };
}

async function accessInviteLinkSummarized(
  ports: AccessInviteLinkPorts,
  links: AccessInviteLinkKept,
  token: string,
): Promise<AccessInviteLinkSummary> {
  const presented = await links.store.summarized(links.secrets.digest(token));
  if (presented === undefined) return { state: "Ended" };
  const maker = (
    await accessInviteLinkPeople(ports.directory, [presented.mintedBy])
  )(presented.mintedBy);
  const mintedBy =
    maker.githubLogin === undefined ? {} : { mintedBy: maker.githubLogin };
  if (presented.kind === "Workspace")
    return { state: "Open", kind: "Workspace", ...mintedBy };
  const displayName = await accessTenantDisplayNames(links.names, [
    presented.tenant,
  ]);
  return {
    state: "Open",
    kind: "Tenant",
    displayName: displayName(presented.tenant),
    role: presented.role,
    ...mintedBy,
  };
}

function accessWorkspaceLinkRoutes(
  ports: AccessInviteLinkPorts,
  links: AccessInviteLinkKept,
  settings: AccessInviteLinkSettings,
): Pick<
  AccessInviteLinkService,
  "workspaceMint" | "workspaceListed" | "workspaceRevoked"
> {
  return {
    workspaceMint: (caller, creation) =>
      accessWorkspaceLinkMinted(ports, links, settings, { caller, creation }),
    workspaceListed: async (caller) => {
      if (
        (await ports.access.authorizeSite(caller, "CreateTenant")) === undefined
      )
        return { outcome: "Absent" };
      return {
        outcome: "Listed",
        listed: await accessWorkspaceLinksNamed(
          ports.directory,
          await links.store.workspaceListed(),
        ),
      };
    },
    workspaceRevoked: (caller, link) =>
      accessWorkspaceLinkRevoked(ports.access, links.store, { caller, link }),
  };
}

export function accessInviteLinks(
  ports: AccessInviteLinkPorts,
  settings: AccessInviteLinkSettings,
): AccessInviteLinkService {
  const { links } = ports;
  if (links === undefined) {
    const notConfigured = () =>
      Promise.resolve({ outcome: "NotConfigured" } as const);
    return {
      mint: notConfigured,
      listed: notConfigured,
      revoked: notConfigured,
      workspaceMint: notConfigured,
      workspaceListed: notConfigured,
      workspaceRevoked: notConfigured,
      redeemed: notConfigured,
      summarized: notConfigured,
      registrationAdmitted: () => Promise.resolve(false),
    };
  }
  return {
    mint: (caller, tenant, grants) =>
      accessInviteLinkMinted(ports, links, settings, {
        caller,
        tenant,
        grants,
      }),
    listed: async (caller, tenant) => {
      if (!(await accessTenantListed(ports.access, caller, tenant)))
        return { outcome: "Absent" };
      return {
        outcome: "Listed",
        listed: await accessInviteLinksNamed(
          ports.directory,
          await links.store.listed(tenant),
        ),
      };
    },
    revoked: (caller, tenant, link) =>
      accessInviteLinkRevoked(ports, links.store, { caller, tenant, link }),
    ...accessWorkspaceLinkRoutes(ports, links, settings),
    redeemed: (caller, token) =>
      accessInviteLinkRedeemed(ports, links, settings, { caller, token }),
    summarized: async (token) => ({
      outcome: "Summarized",
      summary: await accessInviteLinkSummarized(ports, links, token),
    }),
    registrationAdmitted: async (token) =>
      token !== undefined &&
      token !== "" &&
      (await links.store.opened(links.secrets.digest(token)))?.newAccounts ===
        true,
  };
}
