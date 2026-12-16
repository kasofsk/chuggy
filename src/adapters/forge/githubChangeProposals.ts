import { z } from "zod";

import { textCodePointsCount } from "../../contract/http.ts";
import { assertNever } from "../../domain/assertNever.ts";
import { asBoundedText } from "../../interpreter/boundedText.ts";
import {
  asProposalDisplayUrl,
  changeProposalAnsweredReply,
  changeProposalUnreachedReply,
  type ChangeProposalForgeReply,
  type ChangeProposalReplied,
  type ChangeProposalUpdated,
  asProposalMergeState,
  asProposalNumber,
  asProposalQueueInstant,
  asProposalQueueWord,
  asProposalRemoteIdentity,
  proposalBodyCharsMax,
  proposalTitleCharsMax,
  type ChangeProposalCreated,
  type ChangeProposalDequeued,
  type ChangeProposalEnqueued,
  type ChangeProposalQueueRead,
  type ChangeProposalQueueRemoval,
  type ChangeProposalQueueRemovalKind,
  type ChangeProposalQueueStanding,
  type ProposalQueueInstant,
  type ChangeProposalCredentialRequest,
  type ChangeProposalEvidence,
  type ChangeProposalMerged,
  type ChangeProposalMergeRequest,
  type ChangeProposalPort,
  type ChangeProposalRead,
  type ChangeProposalRequest,
  type ChangeProposalStatus,
  type ForgeCredential,
  type ForgeCredentialPort,
} from "../../interpreter/changeProposal.ts";
import {
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type GitObjectId,
  type GitRefName,
  type RepositoryId,
} from "../../interpreter/finalizer.ts";
import {
  githubAddressOf,
  githubRepositoryHost,
  type GithubAddress,
} from "./githubAddress.ts";
import { githubResponseTextOf } from "./githubResponse.ts";

export interface GithubChangeProposalsHosts {
  readonly apiHost: string;
  readonly repositoryHost: string;
}

export interface GithubMergeRefusal {
  readonly repository: RepositoryId;
  readonly number: number;
  readonly status: number | undefined;
  readonly message: string | undefined;
}

export interface GithubChangeProposalsOptions {
  readonly credentials: ForgeCredentialPort;
  readonly fetch: typeof fetch;
  readonly hosts?: GithubChangeProposalsHosts;
  readonly requestTimeoutSecsMax?: number;
  readonly responseBytesMax?: number;
  readonly proposalsPerReadMax?: number;
  readonly mergeRefused?: (refusal: GithubMergeRefusal) => void;
}

export function githubMergeRefusedDefault(refusal: GithubMergeRefusal): void {
  process.stderr.write(
    `github proposals: a merge of ${refusal.repository} #${String(refusal.number)} was not made: status ${String(refusal.status ?? "none")}: ${JSON.stringify(refusal.message ?? null)}\n`,
  );
}

export const githubChangeProposalsDefaults = {
  hosts: { apiHost: "api.github.com", repositoryHost: githubRepositoryHost },
  requestTimeoutSecsMax: 30,
  responseBytesMax: 1_048_576,
  proposalsPerReadMax: 32,
} as const;

const githubAcceptMediaType = "application/vnd.github+json";
const githubRequestMediaType = "application/json";

const githubApiVersion = "2022-11-28";

const githubUserAgent = "chuggy-finalizer";

export const githubChangeProposalsPerPageMax = 100;

const githubBranchRefPrefix = "refs/heads/";

const githubRateLimitRemainingHeader = "x-ratelimit-remaining";

const githubRateLimitSpent = "0";

const githubRetryAfterHeader = "retry-after";

const githubDeniedStatuses: readonly number[] = [401, 403, 404];

const githubBusyStatus = 429;

const githubUnmergeableStatus = 405;

const githubStaleHeadStatus = 409;

const githubUpdateRefusedStatus = 422;

const githubMergedStatus = 200;

const githubMergeMethod = "merge";

const millisecondsPerSecond = 1_000;

interface GithubChangeProposalsState {
  readonly credentials: ForgeCredentialPort;
  readonly requestFetch: typeof fetch;
  readonly apiHost: string;
  readonly repositoryHost: string;
  readonly requestTimeoutSecsMax: number;
  readonly responseBytesMax: number;
  readonly proposalsPerReadMax: number;
  readonly mergeRefused: (refusal: GithubMergeRefusal) => void;
}

type GithubAnswer = (
  | { readonly answer: "Read"; readonly body: unknown }
  | { readonly answer: "Denied" }
  | { readonly answer: "Busy" }
  | {
      readonly answer: "Unsettled";
      readonly status: number | undefined;
      readonly message?: string;
    }
) & { readonly reply: ChangeProposalForgeReply };

type GithubSending =
  | { readonly method: "GET" }
  | { readonly method: "POST" | "PUT"; readonly body: string };

const githubRefusalBytesMax = 4_096;

type GithubAuthorized =
  | { readonly authorized: "Credential"; readonly credential: ForgeCredential }
  | {
      readonly authorized: "Refused";
      readonly refusal: "Denied" | "Unavailable";
    };

const githubPullRequestSchema = z.object({
  node_id: z.string().min(1),
  number: z.number(),
  html_url: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  merged_at: z.string().nullable().optional(),
  merge_commit_sha: z.string().nullable().optional(),
  draft: z.boolean().optional(),
  mergeable: z.boolean().nullable().optional(),
  mergeable_state: z.string().optional(),
  head: z.object({ ref: z.string().min(1), sha: z.string() }),
  base: z.object({
    ref: z.string().min(1),
    sha: z.string(),
    repo: z.object({ full_name: z.string() }).nullable(),
  }),
});

type GithubPullRequest = z.infer<typeof githubPullRequestSchema>;

const githubMergeSchema = z.object({
  sha: z.string(),
  merged: z.boolean(),
});

const githubConflictingState = "dirty";
const githubBehindState = "behind";
const githubRulesBlockedState = "blocked";
const githubBlockedStates: readonly string[] = [
  githubRulesBlockedState,
  "draft",
];

function githubChangeProposalsBound(
  value: number,
  what: string,
  valueMax = Number.MAX_SAFE_INTEGER,
): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`github proposals: ${what} is not a positive bound`);
  }
  if (value > valueMax) {
    throw new RangeError(
      `github proposals: ${what} is past the ${String(valueMax)} this forge serves`,
    );
  }
  return value;
}

function githubChangeProposalsHostUrl(value: string): URL | undefined {
  try {
    return new URL(`https://${value}`);
  } catch {
    return undefined;
  }
}

function githubChangeProposalsHost(value: string, what: string): string {
  const url = githubChangeProposalsHostUrl(value);
  if (url === undefined || url.host !== value || url.pathname !== "/") {
    throw new TypeError(`github proposals: ${what} is not a host`);
  }
  return value;
}

function githubChangeProposalsHostsOf(
  hosts: GithubChangeProposalsHosts | undefined,
): GithubChangeProposalsHosts {
  const named = hosts ?? githubChangeProposalsDefaults.hosts;
  return {
    apiHost: githubChangeProposalsHost(named.apiHost, "the API host"),
    repositoryHost: githubChangeProposalsHost(
      named.repositoryHost,
      "the repository host",
    ),
  };
}

function githubChangeProposalsBranchOf(ref: GitRefName): string | undefined {
  if (!ref.startsWith(githubBranchRefPrefix)) return undefined;
  const branch = ref.slice(githubBranchRefPrefix.length);
  return branch.length === 0 ? undefined : branch;
}

function githubChangeProposalsPullsUrl(
  own: GithubChangeProposalsState,
  address: GithubAddress,
): URL {
  return new URL(
    `/repos/${encodeURIComponent(address.owner)}/${encodeURIComponent(address.name)}/pulls`,
    `https://${own.apiHost}`,
  );
}

function githubChangeProposalsHeaders(
  credential: ForgeCredential,
  sending: boolean,
): Record<string, string> {
  return {
    accept: githubAcceptMediaType,
    authorization: `Bearer ${credential}`,
    "user-agent": githubUserAgent,
    "x-github-api-version": githubApiVersion,
    ...(sending ? { "content-type": githubRequestMediaType } : {}),
  };
}

function githubChangeProposalsThrottled(response: Response): boolean {
  return (
    response.headers.get(githubRateLimitRemainingHeader) ===
      githubRateLimitSpent ||
    response.headers.get(githubRetryAfterHeader) !== null
  );
}

function githubChangeProposalsRefusalOf(
  response: Response,
  reply: ChangeProposalForgeReply,
): GithubAnswer {
  if (response.status === githubBusyStatus) return { answer: "Busy", reply };
  if (githubDeniedStatuses.includes(response.status)) {
    return githubChangeProposalsThrottled(response)
      ? { answer: "Busy", reply }
      : { answer: "Denied", reply };
  }
  return { answer: "Unsettled", status: response.status, reply };
}

const githubMessageSchema = z.union([
  z.object({ message: z.string() }),
  z.object({
    errors: z.array(z.object({ message: z.string() })),
  }),
]);

function githubChangeProposalsMessageOf(
  body: unknown,
  credential: ForgeCredential,
): string | undefined {
  const parsed = githubMessageSchema.safeParse(body);
  if (!parsed.success) return undefined;
  const message =
    "message" in parsed.data
      ? parsed.data.message
      : parsed.data.errors[0]?.message;
  return message?.replaceAll(credential, "[credential]");
}

async function githubChangeProposalsBodyOf(
  own: GithubChangeProposalsState,
  response: Response,
): Promise<unknown> {
  try {
    return JSON.parse(
      await githubResponseTextOf(
        response,
        own.responseBytesMax,
        "github proposals",
      ),
    ) as unknown;
  } catch {
    await response.body?.cancel().catch(() => undefined);
    return undefined;
  }
}

function githubChangeProposalsFailureOf(raised: unknown): string {
  return raised instanceof Error ? raised.name : "Unknown";
}

async function githubChangeProposalsCredentialOf(
  own: GithubChangeProposalsState,
  request: ChangeProposalCredentialRequest,
): Promise<GithubAuthorized> {
  const resolved = await own.credentials.credential({
    binding: request.binding,
    partition: request.partition,
    repository: request.repository,
  });
  return resolved.resolved === "Credential"
    ? { authorized: "Credential", credential: resolved.credential }
    : { authorized: "Refused", refusal: resolved.resolved };
}

async function githubChangeProposalsRefusalTextOf(
  response: Response,
): Promise<string | undefined> {
  if (response.body === null) return undefined;
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    const reader = response.body.getReader();
    for (let chunks = 0; chunks <= githubRefusalBytesMax; chunks += 1) {
      const read = await reader.read();
      if (read.done) return text + decoder.decode();
      const chunk = (read.value as Uint8Array).subarray(
        0,
        githubRefusalBytesMax - bytes,
      );
      bytes += chunk.byteLength;
      text += decoder.decode(chunk, { stream: true });
      if (bytes >= githubRefusalBytesMax) break;
    }
    await reader.cancel();
    return text + decoder.decode();
  } catch {
    return undefined;
  }
}

function githubChangeProposalsRefusalMessageOf(
  text: string,
  credential: ForgeCredential,
): string | undefined {
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return text.replaceAll(credential, "[credential]");
  }
  return githubChangeProposalsMessageOf(body, credential);
}

async function githubChangeProposalsRefused(
  response: Response,
  credential: ForgeCredential,
): Promise<GithubAnswer> {
  const text = await githubChangeProposalsRefusalTextOf(response);
  const message =
    text === undefined
      ? undefined
      : githubChangeProposalsRefusalMessageOf(text, credential);
  const refusal = githubChangeProposalsRefusalOf(
    response,
    changeProposalAnsweredReply(response.status, message),
  );
  return refusal.answer === "Unsettled" && message !== undefined
    ? { ...refusal, message }
    : refusal;
}

async function githubChangeProposalsSend(
  own: GithubChangeProposalsState,
  url: URL,
  credential: ForgeCredential,
  sending: GithubSending,
): Promise<GithubAnswer> {
  const sends = sending.method !== "GET";
  let response: Response;
  try {
    response = await own.requestFetch(url, {
      method: sending.method,
      headers: githubChangeProposalsHeaders(credential, sends),
      ...(sending.method === "GET" ? {} : { body: sending.body }),
      redirect: "error",
      signal: AbortSignal.timeout(
        own.requestTimeoutSecsMax * millisecondsPerSecond,
      ),
    });
  } catch (raised) {
    return {
      answer: "Unsettled",
      status: undefined,
      reply: changeProposalUnreachedReply(
        githubChangeProposalsFailureOf(raised),
      ),
    };
  }
  if (!response.ok) return githubChangeProposalsRefused(response, credential);
  const body = await githubChangeProposalsBodyOf(own, response);
  const reply = changeProposalAnsweredReply(
    response.status,
    githubChangeProposalsMessageOf(body, credential),
  );
  return body === undefined
    ? { answer: "Unsettled", status: response.status, reply }
    : { answer: "Read", body, reply };
}

export function githubChangeProposalsBranded<Answered, Branded>(
  value: Answered,
  brand: (value: Answered) => Branded,
): Branded | undefined {
  try {
    return brand(value);
  } catch (raised) {
    if (raised instanceof RangeError) return undefined;
    throw raised;
  }
}

function githubChangeProposalsCommitOf(sha: string): GitObjectId | undefined {
  return githubChangeProposalsBranded(sha, asGitObjectId);
}

function githubChangeProposalsRefOf(branch: string): GitRefName | undefined {
  return githubChangeProposalsBranded(
    `${githubBranchRefPrefix}${branch}`,
    asGitRefName,
  );
}

function githubChangeProposalsStatusOf(
  pull: GithubPullRequest,
): ChangeProposalStatus {
  if (pull.state === "open") return "Open";
  return pull.merged_at === null || pull.merged_at === undefined
    ? "Closed"
    : "Merged";
}

function githubChangeProposalsMergeabilityOf(
  pull: GithubPullRequest,
): Pick<ChangeProposalEvidence, "mergeability"> {
  const state = pull.mergeable_state;
  if (pull.mergeable === undefined && state === undefined) return {};
  if (state === githubBehindState) return { mergeability: "Behind" };
  if (state !== undefined && githubBlockedStates.includes(state))
    return { mergeability: "Blocked" };
  if (pull.mergeable === false || state === githubConflictingState)
    return { mergeability: "Conflicting" };
  return { mergeability: pull.mergeable === true ? "Mergeable" : "Unknown" };
}

function githubChangeProposalsMergeStateOf(
  pull: GithubPullRequest,
): Pick<ChangeProposalEvidence, "mergeState"> {
  const state =
    pull.mergeable_state === undefined
      ? undefined
      : githubChangeProposalsBranded(
          pull.mergeable_state,
          asProposalMergeState,
        );
  return state === undefined ? {} : { mergeState: state };
}

function githubChangeProposalsMergeCommitOf(
  pull: GithubPullRequest,
  status: ChangeProposalStatus,
): Pick<ChangeProposalEvidence, "mergeCommit"> | undefined {
  if (status !== "Merged") return {};
  const merged = pull.merge_commit_sha ?? undefined;
  const commit =
    merged === undefined ? undefined : githubChangeProposalsCommitOf(merged);
  return commit === undefined ? undefined : { mergeCommit: commit };
}

function githubChangeProposalsUrlOf(
  pull: GithubPullRequest,
  host: string,
): Pick<ChangeProposalEvidence, "url"> {
  let url: URL;
  try {
    url = new URL(pull.html_url);
  } catch {
    return {};
  }
  if (url.protocol !== "https:" || url.host !== host) return {};
  const display = githubChangeProposalsBranded(
    pull.html_url,
    asProposalDisplayUrl,
  );
  return display === undefined ? {} : { url: display };
}

type GithubProposalOwner = Pick<
  ChangeProposalRequest,
  "binding" | "repository" | "marker"
>;

function githubChangeProposalsRepositoryOf(
  request: GithubProposalOwner,
  address: GithubAddress,
  host: string,
  pull: GithubPullRequest,
): RepositoryId | undefined {
  const named = pull.base.repo?.full_name;
  if (named === undefined) return undefined;
  const addressed = `${address.owner}/${address.name}`;
  if (named.toLowerCase() === addressed.toLowerCase())
    return request.repository;
  return githubChangeProposalsBranded(
    `https://${host}/${named}`,
    asRepositoryId,
  );
}

type GithubProposalMatch =
  | { readonly matched: "Evidence"; readonly evidence: ChangeProposalEvidence }
  | { readonly matched: "Unmarked" }
  | { readonly matched: "Unholdable" };

type GithubProposalIdentified = "ByMarker" | "ByNumber";

function githubChangeProposalsTextOf(
  identified: GithubProposalIdentified,
  value: string,
  what: string,
  charsMax: number,
): string | undefined {
  if (identified === "ByMarker")
    return githubChangeProposalsBranded(value, (text) =>
      asBoundedText(text, what, charsMax),
    );
  const held = value.toWellFormed().replaceAll("\u0000", "\uFFFD");
  return textCodePointsCount(held) <= charsMax
    ? held
    : [...held].slice(0, charsMax).join("");
}

function githubChangeProposalsWordsOf(
  identified: GithubProposalIdentified,
  title: string,
  body: string,
): {
  readonly title: string | undefined;
  readonly body: string | undefined;
} {
  return {
    title: githubChangeProposalsTextOf(
      identified,
      title,
      "proposal title",
      proposalTitleCharsMax,
    ),
    body: githubChangeProposalsTextOf(
      identified,
      body,
      "proposal body",
      proposalBodyCharsMax,
    ),
  };
}

function githubChangeProposalsEvidenceOf(
  request: GithubProposalOwner,
  address: GithubAddress,
  host: string,
  pull: GithubPullRequest,
  identified: GithubProposalIdentified,
): GithubProposalMatch {
  const answered = pull.body ?? "";
  if (identified === "ByMarker" && !answered.includes(request.marker))
    return { matched: "Unmarked" };
  const repository = githubChangeProposalsRepositoryOf(
    request,
    address,
    host,
    pull,
  );
  const remote = githubChangeProposalsBranded(
    pull.node_id,
    asProposalRemoteIdentity,
  );
  const number = githubChangeProposalsBranded(pull.number, asProposalNumber);
  const status = githubChangeProposalsStatusOf(pull);
  const merge = githubChangeProposalsMergeCommitOf(pull, status);
  const { title, body } = githubChangeProposalsWordsOf(
    identified,
    pull.title,
    answered,
  );
  const head = githubChangeProposalsRefOf(pull.head.ref);
  const base = githubChangeProposalsRefOf(pull.base.ref);
  const headCommit = githubChangeProposalsCommitOf(pull.head.sha);
  const baseCommit = githubChangeProposalsCommitOf(pull.base.sha);
  if (
    repository === undefined ||
    remote === undefined ||
    number === undefined ||
    title === undefined ||
    body === undefined ||
    head === undefined ||
    base === undefined ||
    headCommit === undefined ||
    baseCommit === undefined ||
    merge === undefined
  ) {
    return { matched: "Unholdable" };
  }
  return {
    matched: "Evidence",
    evidence: {
      identity: { forge: request.binding.forge, remote, number },
      repository,
      marker: request.marker,
      head: { ref: head, commit: headCommit },
      base: { ref: base, commit: baseCommit },
      title,
      body,
      status,
      ...githubChangeProposalsMergeabilityOf(pull),
      ...githubChangeProposalsMergeStateOf(pull),
      ...merge,
      ...githubChangeProposalsUrlOf(pull, host),
    },
  };
}

interface GithubProposalTarget {
  readonly address: GithubAddress;
  readonly head: string;
  readonly base: string;
}

function githubChangeProposalsTargetOf(
  own: GithubChangeProposalsState,
  request: ChangeProposalRequest,
): GithubProposalTarget | undefined {
  const address = githubAddressOf(request.repository, own.repositoryHost);
  const head = githubChangeProposalsBranchOf(request.head.ref);
  const base = githubChangeProposalsBranchOf(request.base.ref);
  if (address === undefined || head === undefined || base === undefined) {
    return undefined;
  }
  return request.body.includes(request.marker)
    ? { address, head, base }
    : undefined;
}

async function githubChangeProposalsCreate(
  own: GithubChangeProposalsState,
  request: ChangeProposalRequest,
): Promise<ChangeProposalReplied<ChangeProposalCreated>> {
  const target = githubChangeProposalsTargetOf(own, request);
  if (target === undefined) return { created: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused") {
    return { created: authorized.refusal };
  }
  const answer = await githubChangeProposalsSend(
    own,
    githubChangeProposalsPullsUrl(own, target.address),
    authorized.credential,
    {
      method: "POST",
      body: JSON.stringify({
        title: request.title,
        body: request.body,
        head: target.head,
        base: target.base,
      }),
    },
  );
  const { reply } = answer;
  if (answer.answer === "Denied") return { created: "Denied", reply };
  if (answer.answer === "Busy") return { created: "Unavailable", reply };
  if (answer.answer === "Unsettled") return { created: "Ambiguous", reply };
  const parsed = githubPullRequestSchema.safeParse(answer.body);
  if (!parsed.success) return { created: "Ambiguous", reply };
  const match = githubChangeProposalsEvidenceOf(
    request,
    target.address,
    own.repositoryHost,
    parsed.data,
    "ByMarker",
  );
  return match.matched === "Evidence"
    ? { created: "Created", evidence: match.evidence, reply }
    : { created: "Ambiguous", reply };
}

function githubChangeProposalsReadUrl(
  own: GithubChangeProposalsState,
  target: GithubProposalTarget,
): URL {
  const url = githubChangeProposalsPullsUrl(own, target.address);
  url.searchParams.set("state", "all");
  url.searchParams.set("head", `${target.address.owner}:${target.head}`);
  url.searchParams.set("per_page", String(own.proposalsPerReadMax));
  return url;
}

async function githubChangeProposalsRead(
  own: GithubChangeProposalsState,
  request: ChangeProposalRequest,
): Promise<ChangeProposalReplied<ChangeProposalRead>> {
  const target = githubChangeProposalsTargetOf(own, request);
  if (target === undefined) return { read: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused") return { read: authorized.refusal };
  const answer = await githubChangeProposalsSend(
    own,
    githubChangeProposalsReadUrl(own, target),
    authorized.credential,
    { method: "GET" },
  );
  return {
    ...githubChangeProposalsMarkedOf(own, request, target, answer),
    reply: answer.reply,
  };
}

function githubChangeProposalsMarkedOf(
  own: GithubChangeProposalsState,
  request: ChangeProposalRequest,
  target: GithubProposalTarget,
  answer: GithubAnswer,
): ChangeProposalRead {
  if (answer.answer === "Denied") return { read: "Denied" };
  if (answer.answer !== "Read") return { read: "Unavailable" };
  const parsed = z.array(githubPullRequestSchema).safeParse(answer.body);
  if (!parsed.success) return { read: "Unavailable" };
  for (const pull of parsed.data.slice(0, own.proposalsPerReadMax)) {
    const match = githubChangeProposalsEvidenceOf(
      request,
      target.address,
      own.repositoryHost,
      pull,
      "ByMarker",
    );
    if (match.matched === "Evidence")
      return { read: "Found", evidence: match.evidence };
    if (match.matched === "Unholdable") return { read: "Unavailable" };
  }
  return parsed.data.length < own.proposalsPerReadMax
    ? { read: "Absent" }
    : { read: "Unavailable" };
}

function githubChangeProposalsProposalUrl(
  own: GithubChangeProposalsState,
  address: GithubAddress,
  number: number,
): URL {
  const pulls = githubChangeProposalsPullsUrl(own, address);
  return new URL(
    `${pulls.pathname}/${encodeURIComponent(String(number))}`,
    pulls.origin,
  );
}

function githubChangeProposalsMergeUrl(
  own: GithubChangeProposalsState,
  address: GithubAddress,
  number: number,
): URL {
  const proposal = githubChangeProposalsProposalUrl(own, address, number);
  return new URL(`${proposal.pathname}/merge`, proposal.origin);
}

function githubChangeProposalsUpdateUrl(
  own: GithubChangeProposalsState,
  address: GithubAddress,
  number: number,
): URL {
  const proposal = githubChangeProposalsProposalUrl(own, address, number);
  return new URL(`${proposal.pathname}/update-branch`, proposal.origin);
}

function githubChangeProposalsNumberedAddress(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): GithubAddress | undefined {
  const address = githubAddressOf(request.repository, own.repositoryHost);
  return address === undefined ||
    request.proposal.forge !== request.binding.forge
    ? undefined
    : address;
}

async function githubChangeProposalsReadNumbered(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): Promise<ChangeProposalReplied<ChangeProposalRead>> {
  const address = githubChangeProposalsNumberedAddress(own, request);
  if (address === undefined) return { read: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused") return { read: authorized.refusal };
  const answer = await githubChangeProposalsSend(
    own,
    githubChangeProposalsProposalUrl(own, address, request.proposal.number),
    authorized.credential,
    { method: "GET" },
  );
  const { reply } = answer;
  if (answer.answer === "Denied") return { read: "Denied", reply };
  if (answer.answer !== "Read") return { read: "Unavailable", reply };
  const parsed = githubPullRequestSchema.safeParse(answer.body);
  if (!parsed.success) return { read: "Unavailable", reply };
  const match = githubChangeProposalsEvidenceOf(
    request,
    address,
    own.repositoryHost,
    parsed.data,
    "ByNumber",
  );
  if (match.matched !== "Evidence") return { read: "Unavailable", reply };
  if (!githubChangeProposalsBypassable(parsed.data))
    return { read: "Found", evidence: match.evidence, reply };
  const bypassed = await githubChangeProposalsBypassed(
    own,
    authorized.credential,
    address,
    request.proposal.number,
  );
  return {
    read: "Found",
    evidence: bypassed
      ? { ...match.evidence, mergeability: "Mergeable" }
      : match.evidence,
    reply,
  };
}

function githubChangeProposalsMergeRefusal(
  status: number | undefined,
): ChangeProposalMerged {
  if (status === githubUnmergeableStatus)
    return { merged: "NotMergeable", reason: "Unknown" };
  return status === githubStaleHeadStatus
    ? { merged: "HeadMoved" }
    : { merged: "Ambiguous" };
}

function githubChangeProposalsMergedOf(
  answer: GithubAnswer,
): ChangeProposalMerged {
  switch (answer.answer) {
    case "Denied":
      return { merged: "Denied" };
    case "Busy":
      return { merged: "Unavailable" };
    case "Unsettled":
      return githubChangeProposalsMergeRefusal(answer.status);
    case "Read": {
      const parsed = githubMergeSchema.safeParse(answer.body);
      if (!parsed.success || !parsed.data.merged)
        return { merged: "Ambiguous" };
      const commit = githubChangeProposalsCommitOf(parsed.data.sha);
      return commit === undefined
        ? { merged: "Ambiguous" }
        : { merged: "Merged", mergeCommit: commit };
    }
    default:
      return assertNever(answer);
  }
}

function githubChangeProposalsMergeReported(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
  credential: ForgeCredential,
  answer: GithubAnswer,
  merged: ChangeProposalMerged,
): void {
  if (merged.merged !== "NotMergeable" && merged.merged !== "Ambiguous") return;
  const said =
    answer.answer === "Read"
      ? {
          status: githubMergedStatus,
          message: githubChangeProposalsMessageOf(answer.body, credential),
        }
      : answer.answer === "Unsettled"
        ? { status: answer.status, message: answer.message }
        : { status: undefined, message: undefined };
  own.mergeRefused({
    repository: request.repository,
    number: request.proposal.number,
    ...said,
  });
}

async function githubChangeProposalsMerge(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): Promise<ChangeProposalReplied<ChangeProposalMerged>> {
  const address = githubChangeProposalsNumberedAddress(own, request);
  if (address === undefined) return { merged: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused") {
    return authorized.refusal === "Denied"
      ? { merged: "Denied" }
      : { merged: "Unavailable" };
  }
  const answer = await githubChangeProposalsSend(
    own,
    githubChangeProposalsMergeUrl(own, address, request.proposal.number),
    authorized.credential,
    {
      method: "PUT",
      body: JSON.stringify({
        sha: request.headCommit,
        merge_method: githubMergeMethod,
      }),
    },
  );
  const merged = githubChangeProposalsMergedOf(answer);
  githubChangeProposalsMergeReported(
    own,
    request,
    authorized.credential,
    answer,
    merged,
  );
  return { ...merged, reply: answer.reply };
}

async function githubChangeProposalsUpdate(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): Promise<ChangeProposalReplied<ChangeProposalUpdated>> {
  const address = githubChangeProposalsNumberedAddress(own, request);
  if (address === undefined) return { updated: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused")
    return { updated: authorized.refusal };
  const answer = await githubChangeProposalsSend(
    own,
    githubChangeProposalsUpdateUrl(own, address, request.proposal.number),
    authorized.credential,
    {
      method: "PUT",
      body: JSON.stringify({ expected_head_sha: request.headCommit }),
    },
  );
  return { ...githubChangeProposalsUpdatedOf(answer), reply: answer.reply };
}

function githubChangeProposalsUpdatedOf(
  answer: GithubAnswer,
): ChangeProposalUpdated {
  switch (answer.answer) {
    case "Read":
      return { updated: "Accepted" };
    case "Denied":
      return { updated: "Denied" };
    case "Busy":
      return { updated: "Unavailable" };
    case "Unsettled":
      return answer.status === githubUpdateRefusedStatus
        ? { updated: "Refused" }
        : { updated: "Ambiguous" };
    default:
      return assertNever(answer);
  }
}

const githubQueueEventsPerRead = 2;

const githubQueueStandingQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      state isMergeQueueEnabled isInMergeQueue headRefOid
      mergeQueueEntry { state }
      timelineItems(last: ${String(githubQueueEventsPerRead)}, itemTypes: [ADDED_TO_MERGE_QUEUE_EVENT, REMOVED_FROM_MERGE_QUEUE_EVENT]) {
        nodes {
          __typename
          ... on AddedToMergeQueueEvent { createdAt }
          ... on RemovedFromMergeQueueEvent { createdAt reason actor { login } beforeCommit { oid } }
        }
      }
    }
  }
}`;

const githubEnqueueMutation = `mutation($id: ID!, $head: GitObjectID!) {
  enqueuePullRequest(input: {pullRequestId: $id, expectedHeadOid: $head}) {
    mergeQueueEntry { state }
  }
}`;

const githubDequeueMutation = `mutation($id: ID!) {
  dequeuePullRequest(input: {id: $id}) { mergeQueueEntry { state } }
}`;

const githubOpenPullRequestState = "OPEN";

const githubQueueRemovedType = "RemovedFromMergeQueueEvent";

const githubQueueRemovalKinds: ReadonlyMap<
  string,
  ChangeProposalQueueRemovalKind
> = new Map([
  ["merged", "Merged"],
  ["failed_checks", "ChecksFailed"],
  ["checks_timed_out", "ChecksTimedOut"],
  ["merge_conflict", "Conflict"],
]);

const githubGraphqlDeniedTypes: readonly string[] = ["FORBIDDEN", "NOT_FOUND"];
const githubGraphqlRefusedType = "UNPROCESSABLE";
const githubGraphqlBusyType = "RATE_LIMITED";

const githubGraphqlAnswerSchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
});

type GithubGraphqlAnswer =
  | ({ readonly answer: "Data"; readonly data: unknown } & {
      readonly reply: ChangeProposalForgeReply;
    })
  | ({ readonly answer: "Refused" } & {
      readonly reply: ChangeProposalForgeReply;
    })
  | Exclude<GithubAnswer, { readonly answer: "Read" }>;

function githubChangeProposalsGraphqlRefusalOf(
  types: readonly (string | undefined)[],
  reply: ChangeProposalForgeReply,
): GithubGraphqlAnswer {
  if (
    types.some(
      (type) => type !== undefined && githubGraphqlDeniedTypes.includes(type),
    )
  )
    return { answer: "Denied", reply };
  if (types.includes(githubGraphqlBusyType)) return { answer: "Busy", reply };
  return types.length > 0 &&
    types.every((type) => type === githubGraphqlRefusedType)
    ? { answer: "Refused", reply }
    : { answer: "Unsettled", status: undefined, reply };
}

async function githubChangeProposalsGraphql(
  own: GithubChangeProposalsState,
  credential: ForgeCredential,
  query: string,
  variables: Readonly<Record<string, string | number>>,
): Promise<GithubGraphqlAnswer> {
  const answer = await githubChangeProposalsSend(
    own,
    new URL("/graphql", `https://${own.apiHost}`),
    credential,
    { method: "POST", body: JSON.stringify({ query, variables }) },
  );
  if (answer.answer !== "Read") return answer;
  const { reply } = answer;
  const parsed = githubGraphqlAnswerSchema.safeParse(answer.body);
  if (!parsed.success) return { answer: "Unsettled", status: undefined, reply };
  const errors = parsed.data.errors ?? [];
  return errors.length === 0
    ? { answer: "Data", data: parsed.data.data, reply }
    : githubChangeProposalsGraphqlRefusalOf(
        errors.map((error) => error.type),
        reply,
      );
}

const githubBypassQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { viewerCanMergeAsAdmin isMergeQueueEnabled }
  }
}`;

const githubBypassSchema = z.object({
  repository: z
    .object({
      pullRequest: z
        .object({
          viewerCanMergeAsAdmin: z.boolean(),
          isMergeQueueEnabled: z.boolean(),
        })
        .nullable(),
    })
    .nullable(),
});

function githubChangeProposalsBypassable(pull: GithubPullRequest): boolean {
  return (
    pull.state === "open" &&
    pull.draft !== true &&
    pull.mergeable === true &&
    pull.mergeable_state === githubRulesBlockedState
  );
}

async function githubChangeProposalsBypassed(
  own: GithubChangeProposalsState,
  credential: ForgeCredential,
  address: GithubAddress,
  number: number,
): Promise<boolean> {
  const answer = await githubChangeProposalsGraphql(
    own,
    credential,
    githubBypassQuery,
    { owner: address.owner, name: address.name, number },
  );
  if (answer.answer !== "Data") return false;
  const parsed = githubBypassSchema.safeParse(answer.data);
  const pull = parsed.success ? parsed.data.repository?.pullRequest : undefined;
  return (
    pull !== undefined &&
    pull !== null &&
    pull.viewerCanMergeAsAdmin &&
    !pull.isMergeQueueEnabled
  );
}

const githubQueueEventSchema = z
  .object({
    __typename: z.string(),
    createdAt: z.string(),
    reason: z.string().nullable().optional(),
    actor: z.object({ login: z.string() }).nullable().optional(),
    beforeCommit: z.object({ oid: z.string() }).nullable().optional(),
  })
  .nullable();

type GithubQueueEvent = NonNullable<z.infer<typeof githubQueueEventSchema>>;

const githubQueueStandingSchema = z.object({
  repository: z
    .object({
      pullRequest: z
        .object({
          state: z.string(),
          isMergeQueueEnabled: z.boolean(),
          isInMergeQueue: z.boolean(),
          headRefOid: z.string(),
          mergeQueueEntry: z.object({ state: z.string() }).nullable(),
          timelineItems: z.object({ nodes: z.array(githubQueueEventSchema) }),
        })
        .nullable(),
    })
    .nullable(),
});

function githubChangeProposalsNewestEvent(
  events: readonly GithubQueueEvent[],
  removed: boolean,
): GithubQueueEvent | undefined {
  let newest: GithubQueueEvent | undefined;
  for (const event of events) {
    if ((event.__typename === githubQueueRemovedType) !== removed) continue;
    if (
      newest === undefined ||
      Date.parse(event.createdAt) > Date.parse(newest.createdAt)
    )
      newest = event;
  }
  return newest;
}

function githubChangeProposalsInstantOf(
  createdAt: string,
): ProposalQueueInstant | undefined {
  return githubChangeProposalsBranded(
    Date.parse(createdAt),
    asProposalQueueInstant,
  );
}

function githubChangeProposalsRemovalOf(
  event: GithubQueueEvent,
): ChangeProposalQueueRemoval | undefined {
  const atMs = githubChangeProposalsInstantOf(event.createdAt);
  const built = event.beforeCommit?.oid;
  const groupCommit =
    built === undefined ? undefined : githubChangeProposalsCommitOf(built);
  const said = event.reason ?? undefined;
  const reason =
    said === undefined
      ? undefined
      : githubChangeProposalsBranded(said, asProposalQueueWord);
  const login = event.actor?.login;
  const actor =
    login === undefined
      ? undefined
      : githubChangeProposalsBranded(login, asProposalQueueWord);
  if (
    atMs === undefined ||
    reason === undefined ||
    (login !== undefined && actor === undefined) ||
    (built !== undefined && groupCommit === undefined)
  )
    return undefined;
  return {
    atMs,
    kind: githubQueueRemovalKinds.get(said ?? "") ?? "Dequeued",
    reason,
    ...(actor === undefined ? {} : { actor }),
    ...(groupCommit === undefined ? {} : { groupCommit }),
  };
}

function githubChangeProposalsStandingOf(
  data: unknown,
): ChangeProposalQueueStanding | undefined {
  const parsed = githubQueueStandingSchema.safeParse(data);
  const pull = parsed.success ? parsed.data.repository?.pullRequest : undefined;
  if (pull === undefined || pull === null) return undefined;
  const events = pull.timelineItems.nodes.filter((event) => event !== null);
  const added = githubChangeProposalsNewestEvent(events, false);
  const removed = githubChangeProposalsNewestEvent(events, true);
  const head = githubChangeProposalsCommitOf(pull.headRefOid);
  const entryState = pull.mergeQueueEntry?.state;
  const entry =
    entryState === undefined
      ? undefined
      : githubChangeProposalsBranded(entryState, asProposalQueueWord);
  const enqueuedAtMs =
    added === undefined
      ? undefined
      : githubChangeProposalsInstantOf(added.createdAt);
  const removal =
    removed === undefined ? undefined : githubChangeProposalsRemovalOf(removed);
  if (
    head === undefined ||
    (entryState !== undefined && entry === undefined) ||
    (added !== undefined && enqueuedAtMs === undefined) ||
    (removed !== undefined && removal === undefined)
  )
    return undefined;
  return {
    enabled: pull.isMergeQueueEnabled,
    open: pull.state === githubOpenPullRequestState,
    queued: pull.isInMergeQueue,
    head,
    ...(entry === undefined ? {} : { entry }),
    ...(enqueuedAtMs === undefined ? {} : { enqueuedAtMs }),
    ...(removal === undefined ? {} : { removal }),
  };
}

async function githubChangeProposalsReadQueue(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): Promise<ChangeProposalReplied<ChangeProposalQueueRead>> {
  const address = githubChangeProposalsNumberedAddress(own, request);
  if (address === undefined) return { read: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused") return { read: authorized.refusal };
  const answer = await githubChangeProposalsGraphql(
    own,
    authorized.credential,
    githubQueueStandingQuery,
    {
      owner: address.owner,
      name: address.name,
      number: request.proposal.number,
    },
  );
  const { reply } = answer;
  if (answer.answer === "Denied") return { read: "Denied", reply };
  if (answer.answer !== "Data") return { read: "Unavailable", reply };
  const standing = githubChangeProposalsStandingOf(answer.data);
  return standing === undefined
    ? { read: "Unavailable", reply }
    : { read: "Standing", standing, reply };
}

function githubChangeProposalsQueueEntryOf(
  data: unknown,
  field: "enqueuePullRequest" | "dequeuePullRequest",
): boolean {
  const parsed = z
    .object({
      [field]: z
        .object({ mergeQueueEntry: z.object({ state: z.string() }).nullable() })
        .nullable(),
    })
    .safeParse(data);
  const entry = parsed.success ? parsed.data[field]?.mergeQueueEntry : null;
  return entry !== null && entry !== undefined;
}

async function githubChangeProposalsEnqueue(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): Promise<ChangeProposalReplied<ChangeProposalEnqueued>> {
  const address = githubChangeProposalsNumberedAddress(own, request);
  if (address === undefined) return { enqueued: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused")
    return { enqueued: authorized.refusal };
  const answer = await githubChangeProposalsGraphql(
    own,
    authorized.credential,
    githubEnqueueMutation,
    { id: request.proposal.remote, head: request.headCommit },
  );
  return { ...githubChangeProposalsEnqueuedOf(answer), reply: answer.reply };
}

function githubChangeProposalsEnqueuedOf(
  answer: GithubGraphqlAnswer,
): ChangeProposalEnqueued {
  switch (answer.answer) {
    case "Data":
      return githubChangeProposalsQueueEntryOf(
        answer.data,
        "enqueuePullRequest",
      )
        ? { enqueued: "Queued" }
        : { enqueued: "Ambiguous" };
    case "Refused":
      return { enqueued: "Refused" };
    case "Denied":
      return { enqueued: "Denied" };
    case "Busy":
      return { enqueued: "Unavailable" };
    case "Unsettled":
      return { enqueued: "Ambiguous" };
    default:
      return assertNever(answer);
  }
}

async function githubChangeProposalsDequeue(
  own: GithubChangeProposalsState,
  request: ChangeProposalMergeRequest,
): Promise<ChangeProposalReplied<ChangeProposalDequeued>> {
  const address = githubChangeProposalsNumberedAddress(own, request);
  if (address === undefined) return { dequeued: "Denied" };
  const authorized = await githubChangeProposalsCredentialOf(own, request);
  if (authorized.authorized === "Refused")
    return { dequeued: authorized.refusal };
  const answer = await githubChangeProposalsGraphql(
    own,
    authorized.credential,
    githubDequeueMutation,
    { id: request.proposal.remote },
  );
  return { ...githubChangeProposalsDequeuedOf(answer), reply: answer.reply };
}

function githubChangeProposalsDequeuedOf(
  answer: GithubGraphqlAnswer,
): ChangeProposalDequeued {
  switch (answer.answer) {
    case "Data":
      return githubChangeProposalsQueueEntryOf(
        answer.data,
        "dequeuePullRequest",
      )
        ? { dequeued: "Dequeued" }
        : { dequeued: "Ambiguous" };
    case "Refused":
      return { dequeued: "Refused" };
    case "Denied":
      return { dequeued: "Denied" };
    case "Busy":
      return { dequeued: "Unavailable" };
    case "Unsettled":
      return { dequeued: "Ambiguous" };
    default:
      return assertNever(answer);
  }
}

export function githubChangeProposals(
  options: GithubChangeProposalsOptions,
): ChangeProposalPort {
  const own: GithubChangeProposalsState = {
    credentials: options.credentials,
    requestFetch: options.fetch,
    ...githubChangeProposalsHostsOf(options.hosts),
    requestTimeoutSecsMax: githubChangeProposalsBound(
      options.requestTimeoutSecsMax ??
        githubChangeProposalsDefaults.requestTimeoutSecsMax,
      "the request timeout",
    ),
    responseBytesMax: githubChangeProposalsBound(
      options.responseBytesMax ??
        githubChangeProposalsDefaults.responseBytesMax,
      "the response bound",
    ),
    proposalsPerReadMax: githubChangeProposalsBound(
      options.proposalsPerReadMax ??
        githubChangeProposalsDefaults.proposalsPerReadMax,
      "the proposals a read considers",
      githubChangeProposalsPerPageMax,
    ),
    mergeRefused: options.mergeRefused ?? githubMergeRefusedDefault,
  };
  return {
    create: (request) => githubChangeProposalsCreate(own, request),
    readByMarker: (request) => githubChangeProposalsRead(own, request),
    readByNumber: (request) => githubChangeProposalsReadNumbered(own, request),
    merge: (request) => githubChangeProposalsMerge(own, request),
    updateBranch: (request) => githubChangeProposalsUpdate(own, request),
    readQueue: (request) => githubChangeProposalsReadQueue(own, request),
    enqueue: (request) => githubChangeProposalsEnqueue(own, request),
    dequeue: (request) => githubChangeProposalsDequeue(own, request),
  };
}
