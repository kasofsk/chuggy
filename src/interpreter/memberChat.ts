import type { AccessProjectRole } from "../contract/accessPlane.ts";
import type { ChatAbilitiesResponse } from "../contract/responses.ts";
import {
  nativeHttpPageItemsMax,
  threadsAnsweredMax,
} from "../contract/http.ts";
import {
  memberScopePartition,
  type SessionId,
  type SessionScope,
  type SessionTurnId,
} from "./agentSession.ts";
import type {
  SessionTranscriptQuery,
  SessionTranscriptRead,
} from "./sessionTranscriptPage.ts";
import { nativeThreadMethods, type NativeThreadPorts } from "./nativeWeb.ts";
import type { Authority } from "./operationInbox.ts";
import type {
  SessionContextPageRead,
  SessionContextQuery,
} from "./sessionContext.ts";
import type { Principal } from "./principal.ts";
import {
  memberAuthority,
  type ProjectAccess,
  type ProjectAccessKind,
} from "./projectAccess.ts";
import type {
  Lifecycle,
  Partition,
  ProjectId,
  TenantId,
} from "./projectStore.ts";
import {
  sessionSpendRoute,
  type SessionRouteReads,
} from "./sessionPlacement.ts";
import {
  memberThreadSystemPrompt,
  threadTurnInput,
  threadTurnInputCharsMax,
} from "./thread.ts";
import {
  checkedThreadMessage,
  checkedThreadMessageImages,
  threadEntry,
  threadMessageSent,
  type MemberThreadRecord,
  type ThreadClosing,
  type ThreadEntry,
  type ThreadHiding,
  type ThreadMailboxQuery,
  type ThreadMessageSent,
  type ThreadOpening,
  type ThreadOpenKey,
  type ThreadRead,
  type ThreadRenaming,
  type ThreadTurnStopping,
} from "./threadRead.ts";

export interface MemberChatProjectRow {
  readonly project: ProjectId;
  readonly lifecycle: Lifecycle;
}

export interface MemberChatProjectStore {
  projects(
    tenant: TenantId,
    after: ProjectId | undefined,
    limit: number,
  ): Promise<readonly MemberChatProjectRow[]>;
}

export interface MemberChatProject extends MemberChatProjectRow {
  readonly role: AccessProjectRole;
}

export type MemberChatProjectsRead =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly projects: readonly MemberChatProject[];
      readonly nextAfter?: ProjectId;
    };

export interface MemberChatThreadEntry extends ThreadEntry {
  readonly scope: SessionScope;
  readonly project?: ProjectId;
}

export type MemberChatThreadsRead =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly threads: readonly MemberChatThreadEntry[];
    };

export interface MemberChat {
  opens(principal: Principal, tenant: TenantId): Promise<boolean>;
  abilities(
    principal: Principal,
    tenant: TenantId,
  ): Promise<ChatAbilitiesResponse>;
  projects(
    principal: Principal,
    tenant: TenantId,
    query: { readonly after?: ProjectId; readonly limit: number },
  ): Promise<MemberChatProjectsRead>;
  threads(
    principal: Principal,
    tenant: TenantId,
  ): Promise<MemberChatThreadsRead>;
  thread(
    principal: Principal,
    tenant: TenantId,
    session: SessionId,
    query: ThreadMailboxQuery,
  ): Promise<ThreadRead>;
  threadTranscript(
    principal: Principal,
    tenant: TenantId,
    session: SessionId,
    query: SessionTranscriptQuery,
  ): Promise<SessionTranscriptRead>;
  threadContext(
    principal: Principal,
    tenant: TenantId,
    session: SessionId,
    query: SessionContextQuery,
  ): Promise<SessionContextPageRead>;
  openThread(
    principal: Principal,
    tenant: TenantId,
    key: ThreadOpenKey,
  ): Promise<ThreadOpening>;
  sendThreadMessage(
    principal: Principal,
    tenant: TenantId,
    input: {
      readonly session: SessionId;
      readonly turn: SessionTurnId;
      readonly message: string;
      readonly images?: readonly string[];
    },
  ): Promise<ThreadMessageSent>;
  stopThreadTurn(
    principal: Principal,
    tenant: TenantId,
    input: { readonly session: SessionId; readonly turn: SessionTurnId },
  ): Promise<ThreadTurnStopping>;
  closeThread(
    principal: Principal,
    tenant: TenantId,
    session: SessionId,
  ): Promise<ThreadClosing>;
  renameThread(
    principal: Principal,
    tenant: TenantId,
    input: { readonly session: SessionId; readonly title: string },
  ): Promise<ThreadRenaming>;
  hideThread(
    principal: Principal,
    tenant: TenantId,
    input: { readonly session: SessionId; readonly hidden: boolean },
  ): Promise<ThreadHiding>;
}

const memberChatRoleKinds: readonly (readonly [
  AccessProjectRole,
  ProjectAccessKind,
])[] = [
  ["Admin", "Administer"],
  ["Developer", "Mutate"],
  ["Dispatcher", "DispatchTicket"],
];

async function memberChatGranted(
  access: ProjectAccess,
  principal: Principal,
  tenant: TenantId,
): Promise<Authority | undefined> {
  return (await access.authorizeTenant(
    principal,
    tenant,
    "OpenUnscopedChat",
  )) === undefined
    ? undefined
    : memberAuthority(principal);
}

export function memberChatAccess(access: ProjectAccess): ProjectAccess {
  return {
    authorize: (principal, partition) =>
      memberScopePartition(partition.tenant, principal).project ===
      partition.project
        ? memberChatGranted(access, principal, partition.tenant)
        : Promise.resolve(undefined),
    authorizeTenant: (principal, tenant, kind) =>
      access.authorizeTenant(principal, tenant, kind),
    authorizeSite: (principal, kind) => access.authorizeSite(principal, kind),
    readableProjects: () => Promise.resolve([]),
  };
}

async function memberChatRole(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<AccessProjectRole> {
  for (const [role, kind] of memberChatRoleKinds)
    if ((await access.authorize(principal, partition, kind)) !== undefined)
      return role;
  return "Viewer";
}

export function checkedMemberChatProjectsLimit(limit: number): number {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > nativeHttpPageItemsMax
  )
    throw new RangeError(
      `a project listing answers between 1 and ${String(nativeHttpPageItemsMax)} projects`,
    );
  return limit;
}

function memberChatProjectsMethod(
  access: ProjectAccess,
  store: MemberChatProjectStore,
): MemberChat["projects"] {
  return async (principal, tenant, query) => {
    if ((await memberChatGranted(access, principal, tenant)) === undefined)
      return { result: "NotFound" };
    const limit = checkedMemberChatProjectsLimit(query.limit);
    const scanned = await store.projects(tenant, query.after, limit);
    const seen: MemberChatProject[] = [];
    for (const row of scanned) {
      const partition = { tenant, project: row.project };
      if (
        (await access.authorize(principal, partition, "ChatMetadata")) !==
        undefined
      )
        seen.push({
          ...row,
          role: await memberChatRole(access, principal, partition),
        });
    }
    const last = scanned.at(-1)?.project;
    return {
      result: "Found",
      projects: seen,
      ...(scanned.length < limit || last === undefined
        ? {}
        : { nextAfter: last }),
    };
  };
}

async function memberChatProjectsSeen(
  access: ProjectAccess,
  principal: Principal,
  tenant: TenantId,
  records: readonly MemberThreadRecord[],
): Promise<ReadonlySet<ProjectId>> {
  const projects = [
    ...new Set(
      records
        .filter((record) => record.scope === "Project")
        .map((record) => record.project),
    ),
  ];
  const seen = new Set<ProjectId>();
  for (const project of projects)
    if (
      (await access.authorize(
        principal,
        { tenant, project },
        "ChatMetadata",
      )) !== undefined
    )
      seen.add(project);
  return seen;
}

function memberChatThreadsMethod(
  access: ProjectAccess,
  threads: NativeThreadPorts,
): MemberChat["threads"] {
  return async (principal, tenant) => {
    const authority = await memberChatGranted(access, principal, tenant);
    if (authority === undefined) return { result: "NotFound" };
    const records = await threads.threads.memberThreads({
      tenant,
      principal,
      limit: threadsAnsweredMax,
    });
    const seen = await memberChatProjectsSeen(
      access,
      principal,
      tenant,
      records,
    );
    return {
      result: "Found",
      threads: records
        .filter(
          (record) => record.scope === "Member" || seen.has(record.project),
        )
        .map((record) => ({
          ...threadEntry(record, principal, authority.subject),
          scope: record.scope,
          ...(record.scope === "Project" ? { project: record.project } : {}),
        })),
    };
  };
}

function memberChatOpenMethod(
  access: ProjectAccess,
  threads: NativeThreadPorts,
  routes: SessionRouteReads,
): MemberChat["openThread"] {
  return async (principal, tenant, key) => {
    const own = memberScopePartition(tenant, principal);
    const authority = await access.authorize(principal, own, "Mutate");
    if (authority === undefined) return { result: "NotFound" };
    const spend = await sessionSpendRoute(access, routes, principal, own);
    if (spend.spend !== "Admitted") return { result: spend.spend };
    const opened = await threads.threads.openUnscoped({
      partition: own,
      principal,
      session: threads.sessions.session(),
      key,
      systemPrompt: memberThreadSystemPrompt({
        tenant,
        owner: authority.subject,
      }),
      credentialSlot: threads.credentialSlot,
    });
    if (opened.opened === "ThreadLimitReached")
      return { result: opened.opened, threadsMax: opened.threadsMax };
    return {
      result: opened.opened,
      thread: threadEntry(opened.thread, principal, authority.subject),
    };
  };
}

function memberChatSendMethod(
  access: ProjectAccess,
  threads: NativeThreadPorts,
  routes: SessionRouteReads,
): MemberChat["sendThreadMessage"] {
  return async (principal, tenant, input) => {
    const own = memberScopePartition(tenant, principal);
    if ((await access.authorize(principal, own, "Mutate")) === undefined)
      return { result: "NotFound" };
    const spend = await sessionSpendRoute(access, routes, principal, own);
    if (spend.spend !== "Admitted") return { result: spend.spend };
    const message = checkedThreadMessage(input.message);
    if (checkedThreadMessageImages(input.images ?? []).length > 0)
      return { result: "ImageUnknown" };
    const mine = await threads.threads.standing({
      partition: own,
      session: input.session,
      query: { limit: 1 },
    });
    if (mine === undefined) return { result: "NotFound" };
    if (mine.thread.principal !== principal) return { result: "NotYourThread" };
    if (mine.thread.state === "Closed") return { result: "Closed" };
    let turnInput: string;
    try {
      turnInput = threadTurnInput(message);
    } catch (failure) {
      if (failure instanceof RangeError)
        return { result: "TooLarge", charsMax: threadTurnInputCharsMax };
      throw failure;
    }
    return threadMessageSent(
      await threads.threads.enqueueMessage({
        partition: own,
        principal,
        session: input.session,
        turn: input.turn,
        input: turnInput,
        route: spend.route,
      }),
      input.turn,
    );
  };
}

export function memberChat(
  access: ProjectAccess,
  threads: NativeThreadPorts,
  routes: SessionRouteReads,
  projects: MemberChatProjectStore,
): MemberChat {
  const own = memberChatAccess(access);
  const doors = nativeThreadMethods(own, threads, routes);
  const at = (principal: Principal, tenant: TenantId) =>
    memberScopePartition(tenant, principal);
  return {
    opens: async (principal, tenant) =>
      (await memberChatGranted(access, principal, tenant)) !== undefined,
    abilities: async (principal, tenant) => {
      const held = async (
        kind: Parameters<ProjectAccess["authorizeTenant"]>[2],
      ) =>
        (await access.authorizeTenant(principal, tenant, kind)) !== undefined;
      const [
        openUnscopedChat,
        executeHosted,
        registerPersonalRunner,
        administerTenant,
      ] = await Promise.all([
        held("OpenUnscopedChat"),
        held("ExecuteHosted"),
        held("RegisterPersonalRunner"),
        held("AdministerTenant"),
      ]);
      return {
        principal,
        openUnscopedChat,
        executeHosted,
        registerPersonalRunner,
        administerTenant,
      };
    },
    projects: memberChatProjectsMethod(access, projects),
    threads: memberChatThreadsMethod(access, threads),
    thread: (principal, tenant, session, query) =>
      doors.thread(principal, at(principal, tenant), session, query),
    threadTranscript: (principal, tenant, session, query) =>
      doors.threadTranscript(principal, at(principal, tenant), session, query),
    threadContext: (principal, tenant, session, query) =>
      doors.threadContext(principal, at(principal, tenant), session, query),
    openThread: memberChatOpenMethod(own, threads, routes),
    sendThreadMessage: memberChatSendMethod(own, threads, routes),
    stopThreadTurn: (principal, tenant, input) =>
      doors.stopThreadTurn(principal, at(principal, tenant), input),
    closeThread: (principal, tenant, session) =>
      doors.closeThread(principal, at(principal, tenant), session),
    renameThread: (principal, tenant, input) =>
      doors.renameThread(principal, at(principal, tenant), input),
    hideThread: (principal, tenant, input) =>
      doors.hideThread(principal, at(principal, tenant), input),
  };
}
