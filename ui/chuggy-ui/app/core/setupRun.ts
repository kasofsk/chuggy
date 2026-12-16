import type { ApiFailure, ApiPorts } from "./apiRequest.ts";
import { base64urlFromBytes } from "./base64url.ts";
import { operationIdBytesCount } from "./operationFollow.ts";
import { setupAgentRead, setupMcpPackaged, setupServer } from "./setupAgent.ts";
import { setupAsked } from "./setupArguments.ts";
import type {
  SetupAnswers,
  SetupAsked,
  SetupCommand,
} from "./setupArguments.ts";
import {
  setupConfigurationChecked,
  setupConfigurationWritten,
  setupImportAsked,
  setupImportWrites,
} from "./setupConfiguration.ts";
import { setupBindAsked, setupBindWrites } from "./setupBind.ts";
import {
  setupHistoryRead,
  setupMergeAsked,
  setupMergeImportFailed,
  setupMergeWrites,
} from "./setupMerge.ts";
import {
  setupBindAwaited,
  setupBindDue,
  setupConfigurationDue,
  setupConnectDue,
  setupMcpDue,
  setupMergeAwaited,
  setupMergeDue,
  setupMergeUnseen,
  setupNext,
  setupRunnerDue,
  setupServeDue,
  setupTicketDue,
  setupUsageDue,
  setupWatchAwaited,
} from "./setupNext.ts";
import type { SetupMergeSeen, SetupUsageRead } from "./setupNext.ts";
import type { SetupPacing } from "./setupPacing.ts";
import {
  SetupMachineError,
  setupPlatformOf,
  setupPlatformServed,
} from "./setupPorts.ts";
import type { SetupPorts } from "./setupPorts.ts";
import { setupPlugin, setupPluginHad } from "./setupPlugin.ts";
import { readSetup, setupPartition, setupReadPorts } from "./setupReads.ts";
import type { SetupReads } from "./setupReads.ts";
import { setupProject } from "./setupProject.ts";
import type { SetupProjectAsked } from "./setupProject.ts";
import { setupRemoteRead } from "./setupRemote.ts";
import { setupServeAsked } from "./setupServe.ts";
import type { SetupFault, SetupReport } from "./setupReport.ts";
import {
  setupChatHost,
  setupRunner,
  setupServeWrites,
  setupWritePorts,
} from "./setupRunner.ts";
import type {
  SetupChatHostAsked,
  SetupRunnerAsked,
  SetupRunnerEntered,
} from "./setupRunner.ts";
import { setupRunnerHere } from "./setupRunnerMachine.ts";
import {
  setupLoginRead,
  setupSessionOpened,
  setupWorkspacesRead,
} from "./setupSession.ts";
import type {
  SetupSessionOpened,
  SetupWorkspacesAnswered,
} from "./setupSession.ts";
import {
  setupBrowserOpened,
  setupListened,
  setupSignInAwaited,
  setupSignInBegun,
  setupSignInSettled,
  setupSignInStoodSaid,
} from "./setupSignIn.ts";
import type { SetupSignInBegun } from "./setupSignIn.ts";
import { setupStanding } from "./setupStanding.ts";
import {
  setupTicketFiled,
  setupTicketOffersRead,
  setupTicketWrites,
} from "./setupTicket.ts";
import type { SetupStanding } from "./setupStanding.ts";
import {
  setupUsageRaise,
  setupUsageRead,
  setupUsageWrites,
} from "./setupUsage.ts";
import {
  setupLockHeldBy,
  setupLockReleased,
  setupLockTaken,
  setupLockWaitMs,
  setupSessionMoved,
  setupSessionSite,
  setupSessionSiteWritten,
  setupTokenRead,
  setupTokenRemoved,
} from "./setupStore.ts";

type SetupBegun =
  | { readonly begun: "Session"; readonly opened: SetupSessionOpened }
  | { readonly begun: "Reported"; readonly report: SetupReport };

async function setupBegun(
  ports: SetupPorts,
  given: string | undefined,
  asked: SetupCommand,
): Promise<SetupBegun> {
  setupSessionMoved(ports.files, ports.store);
  const remembered = setupSessionSite(ports.files);
  const site = given ?? remembered;
  if (site === undefined)
    return { begun: "Reported", report: { report: "SiteUnknown" } };
  const held = setupTokenRead(ports.store, site);
  const opened = setupSessionOpened(ports, site, held, undefined);
  opened.store.roomed();
  await opened.holder.load();
  const phase = opened.holder.snapshot().phase;
  if (phase !== "SignedIn" && phase !== "SignedOut")
    return {
      begun: "Reported",
      report: opened.configured()
        ? { report: "IssuerUnanswered", site, asked }
        : {
            report: "SiteUnusable",
            site,
            phase: phase === "Unreachable" ? "Unreachable" : "Unconfigured",
            asked,
          },
    };
  if (remembered !== site) setupSessionSiteWritten(ports.files, site);
  return { begun: "Session", opened };
}

type SetupSigned =
  | {
      readonly signed: "In";
      readonly opened: SetupSessionOpened;
      readonly bearer: string;
      readonly workspaces: SetupWorkspacesAnswered;
      readonly login: string | undefined;
    }
  | { readonly signed: "Out"; readonly report: SetupReport };

async function setupSigned(
  ports: SetupPorts,
  opened: SetupSessionOpened,
  asked: SetupCommand,
): Promise<SetupSigned> {
  const site = opened.site;
  const out = (report: SetupReport): SetupSigned => ({ signed: "Out", report });
  const signedOut: SetupReport = {
    report: "SignedOut",
    site,
    directory: ports.surroundings.directory,
    ended: undefined,
  };
  if (opened.holder.snapshot().phase !== "SignedIn") return out(signedOut);
  const renewed = await opened.holder.bearer();
  opened.store.kept();
  if (renewed === undefined)
    return out(
      opened.tokenAsked() === "Refused"
        ? signedOut
        : { report: "IssuerUnanswered", site, asked },
    );
  const workspaces = await setupWorkspacesRead(opened);
  opened.store.kept();
  if (workspaces.read === "Unread")
    return out({
      report: "WorkspacesUnread",
      site,
      outcome: workspaces.outcome,
      asked,
    });
  const bearer = (await opened.holder.bearer()) ?? renewed;
  opened.store.kept();
  return { signed: "In", opened, bearer, workspaces, login: undefined };
}

async function setupLocked<T>(
  ports: SetupPorts,
  body: () => Promise<T>,
): Promise<T | undefined> {
  if (!(await setupLockTaken(ports, setupLockWaitMs))) return undefined;
  const tried = await body().then(
    (value) => ({ threw: false, value }) as const,
    (failure: unknown) => ({ threw: true, failure }) as const,
  );
  try {
    setupLockReleased(ports);
  } catch (failure: unknown) {
    if (!tried.threw) throw failure;
  }
  if (tried.threw) throw tried.failure;
  return tried.value;
}

function setupBusy(
  ports: SetupPorts,
  asked: SetupCommand,
  site: string | undefined,
): SetupReport {
  return { report: "Busy", asked, site, pid: setupLockHeldBy(ports) };
}

class SetupUnagreed extends Error {
  readonly site: string;

  constructor(site: string) {
    super("the site waits on the person's agreement");
    this.name = "SetupUnagreed";
    this.site = site;
  }
}

function setupAgreed(opened: SetupSessionOpened): void {
  if (opened.agreement.asked) throw new SetupUnagreed(opened.site);
}

function setupReadsOf(
  signed: Extract<SetupSigned, { readonly signed: "In" }>,
): ApiPorts {
  return setupReadPorts(
    signed.opened.api,
    signed.bearer,
    signed.opened.agreement,
  );
}

function setupWritesOf(
  signed: Extract<SetupSigned, { readonly signed: "In" }>,
  writes: readonly string[],
): ApiPorts {
  return setupWritePorts(
    signed.opened.api,
    signed.bearer,
    signed.opened.agreement,
    writes,
  );
}

async function setupChecklist(
  ports: SetupPorts,
  signed: Extract<SetupSigned, { readonly signed: "In" }>,
  answers: SetupAnswers,
  pacing: SetupPacing,
  merged?: SetupMergeSeen,
): Promise<Extract<SetupReport, { readonly report: "Checklist" }>> {
  const standing = await setupStandingRead(ports, signed, answers, pacing);
  const due = setupRunnerDue(standing);
  const here =
    due === undefined ? undefined : await setupRunnerHere(ports, due);
  const packaged =
    setupMcpDue(standing) === undefined
      ? undefined
      : await setupMcpPackaged(ports);
  const filing = setupTicketDue(standing);
  const offers =
    filing === undefined
      ? undefined
      : await setupTicketOffersRead(setupReadsOf(signed), filing);
  const usage = await setupChecklistUsage(ports, signed, standing);
  setupAgreed(signed.opened);
  const merge =
    merged ??
    (setupMergeDue(standing) === undefined
      ? setupMergeUnseen
      : {
          seen: "Offered",
          history: await setupHistoryRead(ports.process, pacing.remoteWaitMs),
        });
  return {
    report: "Checklist",
    site: standing.site,
    login: signed.login,
    found: standing.found,
    steps: standing.steps.map(({ step, state, detail }) => ({
      step,
      state,
      detail,
    })),
    next: setupNext(
      standing,
      answers,
      setupPlatformOf(ports.surroundings),
      here,
      packaged,
      offers,
      merge,
      usage,
    ),
  };
}

async function setupChecklistUsage(
  ports: SetupPorts,
  signed: Extract<SetupSigned, { readonly signed: "In" }>,
  standing: SetupStanding,
): Promise<SetupUsageRead | undefined> {
  if (setupUsageDue(standing) === undefined) return undefined;
  const nowMs = ports.nowMs();
  const usage = await setupUsageRead(setupReadsOf(signed), nowMs);
  return usage === undefined ? undefined : { usage, nowMs };
}

async function setupStandingRead(
  ports: SetupPorts,
  signed: Extract<SetupSigned, { readonly signed: "In" }>,
  answers: SetupAnswers,
  pacing: SetupPacing,
): Promise<SetupStanding> {
  setupAgreed(signed.opened);
  const reads = await readSetup(setupReadsOf(signed), {
    site: signed.opened.site,
    answers,
    remote: await setupRemoteRead(ports.process, pacing.remoteWaitMs),
    workspaces: signed.workspaces,
  });
  setupAgreed(signed.opened);
  return setupStanding(
    reads,
    await setupChecklistNamed(ports, reads),
    await setupPluginHad(ports, answers),
  );
}

async function setupChecklistNamed(
  ports: SetupPorts,
  reads: SetupReads,
): Promise<boolean> {
  const partition = setupPartition(reads.choice, reads.inventory);
  if (partition === undefined) return false;
  const { tenant: workspace, project } = partition;
  return (await setupAgentRead(ports, { site: reads.site, workspace, project }))
    .named;
}

async function setupEntered(
  ports: SetupPorts,
  given: string | undefined,
  asked: SetupCommand,
): Promise<SetupSigned | undefined> {
  const held = await setupLocked(ports, async (): Promise<SetupSigned> => {
    const begun = await setupBegun(ports, given, asked);
    if (begun.begun === "Reported")
      return { signed: "Out", report: begun.report };
    const signed = await setupSigned(ports, begun.opened, asked);
    if (signed.signed === "In" || signed.report.report !== "SignedOut")
      return signed;
    const ended = setupSignInStoodSaid(ports, signed.report.site);
    return { signed: "Out", report: { ...signed.report, ended } };
  });
  return held?.signed === "In"
    ? { ...held, login: await setupLoginRead(held.opened) }
    : held;
}

function setupStatusUnbegun(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Status" }>,
): { readonly site: string | undefined } | undefined {
  if (asked.answers.start !== undefined) return undefined;
  const remembered = setupSessionSite(ports.files);
  const site = asked.site ?? remembered;
  if (site === undefined) return { site };
  return remembered === site || setupTokenRead(ports.store, site) !== undefined
    ? undefined
    : { site };
}

async function setupStatus(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Status" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const unbegun = setupStatusUnbegun(ports, asked);
  if (unbegun !== undefined)
    return {
      report: "Opening",
      site: unbegun.site,
      repository: (await setupRemoteRead(ports.process, pacing.remoteWaitMs))
        ?.said,
    };
  const held = await setupEntered(ports, asked.site, "Status");
  if (held === undefined) return setupBusy(ports, "Status", asked.site);
  return held.signed === "Out"
    ? held.report
    : setupChecklist(ports, held, asked.answers, pacing);
}

async function setupImport(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Import" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const held = await setupEntered(ports, asked.site, "Import");
  if (held === undefined) return setupBusy(ports, "Import", asked.site);
  if (held.signed === "Out") return held.report;
  const due = setupConfigurationDue(
    await setupStandingRead(ports, held, asked.answers, pacing),
  );
  const answered =
    due === undefined
      ? undefined
      : await setupImportAsked(
          setupWritesOf(held, setupImportWrites(due.partition)),
          due.partition,
          due.repository,
        );
  return {
    report: "Import",
    repository: due?.repository,
    answered,
    checklist: await setupChecklist(ports, held, asked.answers, pacing),
  };
}

async function setupBindConnectOpened(
  ports: SetupPorts,
  standing: SetupStanding,
): Promise<string | undefined> {
  const address = setupConnectDue(standing);
  if (address === undefined) return undefined;
  return (await setupBrowserOpened(ports, address)) ? address : undefined;
}

async function setupBound(
  ports: SetupPorts,
  held: Extract<SetupSigned, { readonly signed: "In" }>,
  due: NonNullable<ReturnType<typeof setupBindDue>>,
  checklist: () => Promise<
    Extract<SetupReport, { readonly report: "Checklist" }>
  >,
): Promise<
  Omit<
    Extract<SetupReport, { readonly report: "Bind" }>,
    "opened" | "openBefore"
  >
> {
  const answered = await setupBindAsked(
    setupWritesOf(held, setupBindWrites(due.partition)),
    due.partition,
    due.url,
    base64urlFromBytes(ports.drawBytes(operationIdBytesCount)),
  );
  return {
    report: "Bind",
    repository: due.repository,
    answered,
    checklist: await checklist(),
  };
}

function setupBindAgain(outcome: ApiFailure["outcome"]): boolean {
  switch (outcome) {
    case "Unreachable":
    case "Fault":
    case "Retryable":
      return true;
    case "Absent":
    case "Rejected":
    case "Conflict":
    case "Unauthenticated":
    case "Unreadable":
      return false;
  }
}

function setupBindAgainEntered(report: SetupReport): boolean {
  if (report.report === "IssuerUnanswered") return true;
  if (report.report === "SiteUnusable") return report.phase === "Unreachable";
  if (report.report === "WorkspacesUnread")
    return setupBindAgain(report.outcome);
  return false;
}

function setupBindAgainRead(standing: SetupStanding): boolean {
  const lack = standing.steps.find((step) => step.lacks !== undefined)?.lacks;
  return (
    lack?.lacks === "Read" &&
    lack.fate.fate === "Failed" &&
    setupBindAgain(lack.fate.outcome)
  );
}

async function setupBind(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Bind" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const endsAtMs = ports.nowMs() + asked.waitSecs * 1_000;
  let opened: string | undefined;
  for (let looked = false; ;) {
    const held = await setupEntered(ports, asked.site, "Bind");
    if (held === undefined) return setupBusy(ports, "Bind", asked.site);
    if (held.signed === "Out") {
      if (ports.nowMs() >= endsAtMs || !setupBindAgainEntered(held.report))
        return held.report;
      await ports.sleepMs(pacing.bindPollMs);
      continue;
    }
    const checklist = () => setupChecklist(ports, held, asked.answers, pacing);
    const standing = await setupStandingRead(
      ports,
      held,
      asked.answers,
      pacing,
    );
    const due = setupBindDue(standing);
    const open = { opened, openBefore: asked.opened };
    if (due !== undefined)
      return { ...(await setupBound(ports, held, due, checklist)), ...open };
    const failed = setupBindAgainRead(standing);
    if (!failed && !looked && !asked.opened)
      opened = await setupBindConnectOpened(ports, standing);
    looked ||= !failed;
    const waits = failed || setupBindAwaited(standing);
    if (!waits || ports.nowMs() >= endsAtMs)
      return {
        report: "Bind",
        opened,
        openBefore: asked.opened,
        repository: undefined,
        answered: undefined,
        checklist: await checklist(),
      };
    await ports.sleepMs(pacing.bindPollMs);
  }
}

type SetupMergeReport = Extract<SetupReport, { readonly report: "Merge" }>;

async function setupMergeFirst(
  held: Extract<SetupSigned, { readonly signed: "In" }>,
  standing: SetupStanding,
): Promise<
  Pick<SetupMergeReport, "url" | "answered"> & {
    readonly since: Extract<SetupMergeSeen, { readonly seen: "Merged" }>;
  }
> {
  const due = setupMergeDue(standing);
  const answered =
    due === undefined
      ? undefined
      : await setupMergeAsked(
          setupWritesOf(
            held,
            setupMergeWrites(due.partition, due.unmerged.ticket),
          ),
          due.partition,
          due.unmerged.ticket,
        );
  return {
    url: due?.unmerged.url,
    answered,
    since: {
      seen: "Merged",
      before: standing.bootstrap?.lastImport,
      mergeCommit:
        answered?.answered === "Merged"
          ? answered.mergeCommit
          : standing.bootstrap?.mergeCommit,
    },
  };
}

async function setupMergeRun(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Merge" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const endsAtMs = ports.nowMs() + asked.waitSecs * 1_000;
  const first = await setupEntered(ports, asked.site, "Merge");
  if (first === undefined) return setupBusy(ports, "Merge", asked.site);
  if (first.signed === "Out") return first.report;
  const standing = await setupStandingRead(ports, first, asked.answers, pacing);
  const { url, answered, since } = await setupMergeFirst(first, standing);
  const report = async (
    held: Extract<SetupSigned, { readonly signed: "In" }>,
    merged: SetupMergeSeen | undefined,
  ): Promise<SetupReport> => ({
    report: "Merge",
    url,
    answered,
    checklist: await setupChecklist(ports, held, asked.answers, pacing, merged),
  });
  if (answered?.answered === "Refused")
    return report(first, { seen: "Refused" });
  if (answered?.answered === "Failed") return report(first, undefined);
  if (answered === undefined && !setupMergeAwaited(standing))
    return report(first, undefined);
  for (let held = first, looked = standing; ;) {
    const imported =
      !setupMergeAwaited(looked) ||
      setupMergeImportFailed(since, looked.bootstrap?.lastImport);
    if (imported || ports.nowMs() >= endsAtMs) return report(held, since);
    await ports.sleepMs(pacing.mergePollMs);
    const again = await setupEntered(ports, asked.site, "Merge");
    if (again === undefined) return setupBusy(ports, "Merge", asked.site);
    if (again.signed === "Out") return again.report;
    held = again;
    looked = await setupStandingRead(ports, held, asked.answers, pacing);
  }
}

async function setupServe(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Serve" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const held = await setupEntered(ports, asked.site, "Serve");
  if (held === undefined) return setupBusy(ports, "Serve", asked.site);
  if (held.signed === "Out") return held.report;
  const due = setupServeDue(
    await setupStandingRead(ports, held, asked.answers, pacing),
  );
  const answered =
    due === undefined
      ? undefined
      : await setupServeAsked(setupWritesOf(held, setupServeWrites(due)), due);
  return {
    report: "Serve",
    project: due?.partition.project,
    answered,
    checklist: await setupChecklist(ports, held, asked.answers, pacing),
  };
}

async function setupTicket(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Ticket" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const held = await setupEntered(ports, asked.site, "Ticket");
  if (held === undefined) return setupBusy(ports, "Ticket", asked.site);
  if (held.signed === "Out") return held.report;
  const due = setupTicketDue(
    await setupStandingRead(ports, held, asked.answers, pacing),
  );
  const drawn = (): string =>
    base64urlFromBytes(ports.drawBytes(operationIdBytesCount));
  const answered =
    due === undefined
      ? undefined
      : await setupTicketFiled(
          setupWritesOf(held, setupTicketWrites(due)),
          due,
          asked,
          { release: drawn(), dispatch: drawn() },
          ports.text,
        );
  return {
    report: "Ticket",
    answered,
    checklist: await setupChecklist(ports, held, asked.answers, pacing),
  };
}

async function setupUsageRun(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Usage" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const held = await setupEntered(ports, asked.site, "Usage");
  if (held === undefined) return setupBusy(ports, "Usage", asked.site);
  if (held.signed === "Out") return held.report;
  const answered = await setupUsageRaise(
    setupWritesOf(held, setupUsageWrites()),
    asked.raised,
  );
  return {
    report: "Usage",
    answered,
    checklist: await setupChecklist(ports, held, asked.answers, pacing),
  };
}

async function setupWatch(
  ports: SetupPorts,
  asked: Extract<SetupAsked, { readonly asked: "Watch" }>,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const endsAtMs = ports.nowMs() + asked.waitSecs * 1_000;
  for (;;) {
    const held = await setupEntered(ports, asked.site, "Watch");
    if (held === undefined) return setupBusy(ports, "Watch", asked.site);
    if (held.signed === "Out") return held.report;
    const standing = await setupStandingRead(
      ports,
      held,
      asked.answers,
      pacing,
    );
    if (!setupWatchAwaited(standing) || ports.nowMs() >= endsAtMs)
      return setupChecklist(ports, held, asked.answers, pacing);
    await ports.sleepMs(pacing.watchPollMs);
  }
}

async function setupRunnerEntry(
  ports: SetupPorts,
  asked: SetupProjectAsked | SetupRunnerAsked | SetupChatHostAsked,
): Promise<SetupRunnerEntered> {
  try {
    const held = await setupEntered(ports, asked.site, asked.asked);
    if (held === undefined)
      return {
        entered: "Out",
        report: setupBusy(ports, asked.asked, asked.site),
      };
    if (held.signed === "Out") return { entered: "Out", report: held.report };
    const { site, api } = held.opened;
    return {
      entered: "In",
      session: {
        site,
        api,
        bearer: held.bearer,
        workspaces: held.workspaces.tenants,
        login: held.login,
        agreement: held.opened.agreement,
      },
    };
  } catch (failure: unknown) {
    return { entered: "Out", report: setupFaulted(asked, failure) };
  }
}

function setupRunnerRun(
  ports: SetupPorts,
  asked: SetupRunnerAsked | SetupChatHostAsked,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const enter = () => setupRunnerEntry(ports, asked);
  return asked.asked === "Runner"
    ? setupRunner(ports, asked, enter, pacing.livePollMs)
    : setupChatHost(ports, asked, enter, pacing.livePollMs);
}

type SetupSignInStep =
  | { readonly step: "Reported"; readonly report: SetupReport }
  | { readonly step: "SignedIn"; readonly opened: SetupSessionOpened }
  | {
      readonly step: "Waiting";
      readonly site: string;
      readonly waiting: Extract<
        SetupSignInBegun,
        { readonly begun: "Waiting" }
      >;
    };

async function setupSignInStep(
  ports: SetupPorts,
  given: string | undefined,
  pacing: SetupPacing,
): Promise<SetupSignInStep> {
  const begun = await setupBegun(ports, given, "SignIn");
  if (begun.begun === "Reported")
    return { step: "Reported", report: begun.report };
  const site = begun.opened.site;
  const signed = await setupSigned(ports, begun.opened, "SignIn");
  if (signed.signed === "In") {
    setupSignInSettled(ports);
    return { step: "SignedIn", opened: signed.opened };
  }
  if (signed.report.report !== "SignedOut")
    return { step: "Reported", report: signed.report };
  const page = await setupSignInBegun(ports, site, pacing.signInPollMs);
  return page.begun === "Reported"
    ? { step: "Reported", report: page.report }
    : { step: "Waiting", site, waiting: page };
}

async function setupSignIn(
  ports: SetupPorts,
  given: string | undefined,
  waitSecs: number,
  pacing: SetupPacing,
): Promise<SetupReport> {
  const step = await setupLocked(ports, () =>
    setupSignInStep(ports, given, pacing),
  );
  if (step === undefined) return setupBusy(ports, "SignIn", given);
  if (step.step === "Reported") return step.report;
  if (step.step === "SignedIn")
    return {
      report: "SignInEnded",
      site: step.opened.site,
      ended: "SignedIn",
      login: await setupLoginRead(step.opened),
    };
  return setupSignInAwaited(
    ports,
    step.site,
    step.waiting,
    waitSecs,
    pacing.signInPollMs,
  );
}

async function setupSignOut(
  ports: SetupPorts,
  given: string | undefined,
): Promise<SetupReport> {
  const report = await setupLocked(ports, (): Promise<SetupReport> => {
    setupSessionMoved(ports.files, ports.store);
    const site = given ?? setupSessionSite(ports.files);
    return Promise.resolve(
      site === undefined
        ? { report: "SiteUnknown" }
        : {
            report: "SignedOutHere",
            site,
            held: setupTokenRemoved(ports.store, site),
          },
    );
  });
  return report ?? setupBusy(ports, "SignOut", given);
}

function setupFaultOf(failure: unknown): SetupFault {
  return failure instanceof SetupMachineError
    ? failure.fault
    : { fault: "Unexpected" };
}

function setupAskedAs(
  asked: Exclude<SetupAsked, { readonly asked: "Wrongly" }>,
): SetupCommand {
  return asked.asked === "Listen" ? "SignIn" : asked.asked;
}

function setupFaulted(
  asked: Exclude<SetupAsked, { readonly asked: "Wrongly" }>,
  failure: unknown,
): SetupReport {
  return {
    report: "Faulted",
    asked: setupAskedAs(asked),
    site: asked.site,
    fault: setupFaultOf(failure),
  };
}

export async function setupRun(
  ports: SetupPorts,
  argv: readonly string[],
  pacing: SetupPacing,
): Promise<SetupReport> {
  const platform = ports.surroundings.platform;
  if (setupPlatformServed(platform) === undefined)
    return { report: "Unserved", platform };
  const asked = setupAsked(argv);
  if (asked.asked === "Wrongly")
    return { report: "AskedWrongly", fault: asked.fault };
  try {
    switch (asked.asked) {
      case "Status":
        return await setupStatus(ports, asked, pacing);
      case "SignIn":
        return await setupSignIn(ports, asked.site, asked.waitSecs, pacing);
      case "SignOut":
        return await setupSignOut(ports, asked.site);
      case "Project":
        return await setupProject(
          ports,
          asked,
          await setupRunnerEntry(ports, asked),
        );
      case "Mcp":
        return await setupServer(ports, asked);
      case "Plugin":
        return await setupPlugin(ports, asked);
      case "Runner":
      case "ChatHost":
        return await setupRunnerRun(ports, asked, pacing);
      case "Configuration":
        return {
          report: "Configuration",
          ended: await setupConfigurationWritten(ports, asked.test),
        };
      case "Check":
        return {
          report: "Check",
          ended: await setupConfigurationChecked(ports),
        };
      case "Import":
        return await setupImport(ports, asked, pacing);
      case "Bind":
        return await setupBind(ports, asked, pacing);
      case "Merge":
        return await setupMergeRun(ports, asked, pacing);
      case "Serve":
        return await setupServe(ports, asked, pacing);
      case "Ticket":
        return await setupTicket(ports, asked, pacing);
      case "Watch":
        return await setupWatch(ports, asked, pacing);
      case "Usage":
        return await setupUsageRun(ports, asked, pacing);
      case "Listen":
        return await setupListened(ports, asked.site, asked.lifeSecs);
    }
  } catch (failure: unknown) {
    return failure instanceof SetupUnagreed
      ? { report: "Unagreed", site: failure.site, asked: setupAskedAs(asked) }
      : setupFaulted(asked, failure);
  }
}
