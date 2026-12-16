import { briefBranchPrefix } from "../../../../src/contract/brief.ts";
import type {
  ConfigurationResponse,
  ConfigurationSummary,
  ExecutionSummary,
} from "../../../../src/contract/responses.ts";
import { tenantPersonName } from "./tenantPeople.ts";
import type { TenantSubject } from "./tenantPeople.ts";

export interface Label {
  readonly text: string;
  readonly title: string;
}

type ConfigurationVersion = NonNullable<ConfigurationResponse["version"]>;
type ConfigurationProvenance = ConfigurationSummary["provenance"];
type Worker = NonNullable<ExecutionSummary["worker"]>;

const imageDigestHexCharsShort = 8;

const commitCharsShort = 7;

const digestCharsShortHead = 12;
const digestCharsShortTail = 6;

export function digestShortened(digest: string): string {
  return digest.length <= digestCharsShortHead + digestCharsShortTail
    ? digest
    : `${digest.slice(0, digestCharsShortHead)}…${digest.slice(-digestCharsShortTail)}`;
}

export function configurationLabel(
  revision: string,
  version: ConfigurationVersion | undefined,
): Label {
  return {
    text:
      version === undefined
        ? revision
        : `${version.name} #${String(version.number)}`,
    title: revision,
  };
}

export function configurationCommitShort(
  provenance: ConfigurationProvenance,
): string | undefined {
  return provenance.source === "Authored"
    ? undefined
    : provenance.commit.slice(0, commitCharsShort);
}

export function commitLabel(commit: string): Label {
  return { text: commit.slice(0, commitCharsShort), title: commit };
}

export function branchName(reference: string): string {
  return reference.startsWith(briefBranchPrefix)
    ? reference.slice(briefBranchPrefix.length)
    : reference;
}

export function creatorSubject(principal: string): string {
  const prefix = /^(\d+):/u.exec(principal);
  const issuerEndsAt =
    prefix === null ? 0 : prefix[0].length + Number(prefix[1]);
  return issuerEndsAt < principal.length
    ? principal.slice(issuerEndsAt)
    : principal;
}

export function creatorNamesOf(
  people: readonly TenantSubject[],
): ReadonlyMap<string, string> {
  return new Map(
    people.flatMap((person) => {
      const named = tenantPersonName(person);
      const called =
        named.githubLogin ?? (named.subject ? undefined : named.name);
      return called === undefined ? [] : [[person.subject, called]];
    }),
  );
}

export function creatorLabel(
  principal: string,
  names: ReadonlyMap<string, string> = new Map(),
): Label {
  const subject = creatorSubject(principal);
  return {
    text: names.get(subject) ?? digestShortened(subject),
    title: principal,
  };
}

export function imageShortened(image: string): string {
  const segment = image.slice(image.lastIndexOf("/") + 1);
  const digestAt = segment.indexOf("@");
  if (digestAt === -1) return segment;
  const algorithmAt = segment.indexOf(":", digestAt);
  if (algorithmAt === -1) return segment;
  return segment.slice(0, algorithmAt + 1 + imageDigestHexCharsShort);
}

export function workerLabel(worker: Worker | undefined, image: string): Label {
  return {
    text:
      worker === undefined
        ? imageShortened(image)
        : `${worker.name} ${worker.version}`,
    title: image,
  };
}
