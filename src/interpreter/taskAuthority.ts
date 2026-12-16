export type FilesystemAccess = "None" | "ReadWorkspace" | "WriteWorkspace";

export const filesystemAccessOrder: readonly FilesystemAccess[] = [
  "None",
  "ReadWorkspace",
  "WriteWorkspace",
];

export interface PolicyAuthorityGrant {
  readonly tools: readonly string[];
  readonly credentials: readonly string[];
  readonly network: boolean;
  readonly filesystem: FilesystemAccess;
  readonly mayCompleteTask: boolean;
}

export interface AuthorityRequest {
  readonly tools?: readonly string[];
  readonly credentials?: readonly string[];
  readonly network?: boolean;
  readonly filesystem?: FilesystemAccess;
  readonly mayCompleteTask?: boolean;
}

const authorityGrant: unique symbol = Symbol("chuggy:task-authority");

export interface TaskAuthority {
  readonly [authorityGrant]: PolicyAuthorityGrant;
}

function authoritySorted(names: readonly string[]): readonly string[] {
  return [...new Set(names)].sort();
}

export function taskAuthorityGrant(
  authority: TaskAuthority,
): PolicyAuthorityGrant {
  return authority[authorityGrant];
}

function authorityReachAt(access: FilesystemAccess): number | undefined {
  const at = filesystemAccessOrder.indexOf(access);
  return at === -1 ? undefined : at;
}

function authorityHeld(grant: PolicyAuthorityGrant): TaskAuthority {
  return Object.freeze({
    [authorityGrant]: Object.freeze({
      tools: Object.freeze(grant.tools),
      credentials: Object.freeze(grant.credentials),
      network: grant.network,
      filesystem: grant.filesystem,
      mayCompleteTask: grant.mayCompleteTask,
    }),
  });
}

export function grantTaskAuthority(grant: PolicyAuthorityGrant): TaskAuthority {
  if (authorityReachAt(grant.filesystem) === undefined) {
    throw new RangeError(
      "task authority: a policy grant names a filesystem reach this order does not",
    );
  }
  return authorityHeld({
    tools: authoritySorted(grant.tools),
    credentials: authoritySorted(grant.credentials),
    network: grant.network,
    filesystem: grant.filesystem,
    mayCompleteTask: grant.mayCompleteTask,
  });
}

function authorityMeetNames(
  held: readonly string[],
  asked: readonly string[] | undefined,
): readonly string[] {
  if (asked === undefined) return held;
  const wanted = new Set(asked);
  return held.filter((name) => wanted.has(name));
}

function authorityMeetFilesystem(
  held: FilesystemAccess,
  asked: FilesystemAccess | undefined,
): FilesystemAccess {
  if (asked === undefined) return held;
  const wanted = authorityReachAt(asked);
  const holds = authorityReachAt(held);
  if (wanted === undefined || holds === undefined) return held;
  return wanted < holds ? asked : held;
}

export function narrowTaskAuthority(
  authority: TaskAuthority,
  request: AuthorityRequest,
): TaskAuthority {
  const held = authority[authorityGrant];
  return authorityHeld({
    tools: authorityMeetNames(held.tools, request.tools),
    credentials: authorityMeetNames(held.credentials, request.credentials),
    network: held.network && (request.network ?? true),
    filesystem: authorityMeetFilesystem(held.filesystem, request.filesystem),
    mayCompleteTask: held.mayCompleteTask && (request.mayCompleteTask ?? true),
  });
}

function authorityReachWithin(
  narrower: FilesystemAccess,
  wider: FilesystemAccess,
): boolean {
  const at = authorityReachAt(narrower);
  const ceiling = authorityReachAt(wider);
  return at !== undefined && ceiling !== undefined && at <= ceiling;
}

export function taskAuthorityIncludes(
  wider: PolicyAuthorityGrant,
  narrower: PolicyAuthorityGrant,
): boolean {
  const tools = new Set(wider.tools);
  const credentials = new Set(wider.credentials);
  return (
    narrower.tools.every((tool) => tools.has(tool)) &&
    narrower.credentials.every((credential) => credentials.has(credential)) &&
    (wider.network || !narrower.network) &&
    authorityReachWithin(narrower.filesystem, wider.filesystem) &&
    (wider.mayCompleteTask || !narrower.mayCompleteTask)
  );
}

export function resolveTaskAuthority(
  grant: PolicyAuthorityGrant,
  requests: readonly AuthorityRequest[],
): TaskAuthority {
  const folded = requests.reduce(
    (held, request) => narrowTaskAuthority(held, request),
    grantTaskAuthority(grant),
  );
  const resolved = requests.some(({ credentials }) => credentials !== undefined)
    ? folded
    : narrowTaskAuthority(folded, { credentials: [] });
  if (!taskAuthorityIncludes(grant, taskAuthorityGrant(resolved))) {
    throw new RangeError(
      "task authority: a narrowing produced an authority the policy grant does not include",
    );
  }
  return resolved;
}
