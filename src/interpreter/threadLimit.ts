import { threadsOpenMax } from "../contract/http.ts";
import type { Authority } from "./operationInbox.ts";
import type { PlacementRead, PlacementWrite } from "./placementRoute.ts";
import { oidcPrincipal, type Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export interface ThreadLimitStore {
  limit(partition: Partition, member: Principal): Promise<number>;
  write(
    partition: Partition,
    member: Principal,
    threadsMax: number,
    authority: Authority,
  ): Promise<PlacementWrite>;
}

export interface ThreadLimitView {
  readonly threadsMax: number;
  readonly administers: boolean;
}

export type ThreadLimitWritten =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Written" | "Unchanged";
      readonly view: ThreadLimitView;
    };

export interface ThreadLimitAdministration {
  read(
    principal: Principal,
    partition: Partition,
    subject: string,
  ): Promise<PlacementRead<ThreadLimitView>>;
  write(
    principal: Principal,
    partition: Partition,
    subject: string,
    threadsMax: number,
  ): Promise<ThreadLimitWritten>;
}

export function checkedThreadsMax(threadsMax: number): number {
  if (
    !Number.isSafeInteger(threadsMax) ||
    threadsMax < 1 ||
    threadsMax > threadsOpenMax
  )
    throw new RangeError(
      `a member's thread limit is between 1 and ${String(threadsOpenMax)}`,
    );
  return threadsMax;
}

async function threadLimitRead(
  access: ProjectAccess,
  store: ThreadLimitStore,
  principal: Principal,
  partition: Partition,
  member: Principal,
): Promise<PlacementRead<ThreadLimitView>> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  const administers =
    (await access.authorize(principal, partition, "Administer")) !== undefined;
  return {
    result: "Found",
    view: { threadsMax: await store.limit(partition, member), administers },
  };
}

async function threadLimitWrite(
  access: ProjectAccess,
  store: ThreadLimitStore,
  principal: Principal,
  partition: Partition,
  member: Principal,
  threadsMax: number,
): Promise<ThreadLimitWritten> {
  const checked = checkedThreadsMax(threadsMax);
  const authority = await access.authorize(principal, partition, "Administer");
  if (authority === undefined) return { result: "NotFound" };
  const written = await store.write(partition, member, checked, authority);
  if (written === "NotFound") return { result: "NotFound" };
  return {
    result: written,
    view: {
      threadsMax: await store.limit(partition, member),
      administers: true,
    },
  };
}

export function threadLimitAdministration(
  access: ProjectAccess,
  store: ThreadLimitStore,
  issuer: string,
): ThreadLimitAdministration {
  return {
    read: (principal, partition, subject) =>
      threadLimitRead(
        access,
        store,
        principal,
        partition,
        oidcPrincipal(issuer, subject),
      ),
    write: (principal, partition, subject, threadsMax) =>
      threadLimitWrite(
        access,
        store,
        principal,
        partition,
        oidcPrincipal(issuer, subject),
        threadsMax,
      ),
  };
}
