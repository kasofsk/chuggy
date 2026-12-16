import type { ConsoleConfiguration } from "../app/core/configuration.ts";
import { createInviteHolder } from "../app/core/inviteHolder.ts";
import type { InviteHolder } from "../app/core/inviteHolder.ts";
import type { SessionHolder, SessionPhase } from "../app/core/sessionHolder.ts";
import { sessionHarnessConfiguration } from "./sessionHolderHarness.ts";

export interface InviteBrowser {
  pathname: string;
  search: string;
  anchor: string;
  cookies: string;
  readonly written: string[];
  readonly replaced: string[];
  readonly left: string[];
  reloads: number;
  readonly anchored: (anchor: string) => void;
}

export function inviteBrowser(
  at: Partial<
    Pick<InviteBrowser, "pathname" | "search" | "anchor" | "cookies">
  >,
): { readonly browser: InviteBrowser; readonly holder: InviteHolder } {
  const listening: (() => void)[] = [];
  const browser: InviteBrowser = {
    pathname: "/invite",
    search: "",
    anchor: "",
    cookies: "",
    ...at,
    written: [],
    replaced: [],
    left: [],
    reloads: 0,
    anchored: (anchor) => {
      browser.anchor = anchor;
      for (const heard of listening) heard();
    },
  };
  const holder = createInviteHolder({
    location: () => ({ pathname: browser.pathname, search: browser.search }),
    anchor: () => browser.anchor,
    anchorHeard: (heard) => {
      listening.push(heard);
    },
    replacePath: (path) => {
      browser.replaced.push(path);
      browser.anchor = "";
    },
    replaceLocation: (path) => {
      browser.left.push(path);
    },
    cookies: () => browser.cookies,
    cookieWrite: (line) => {
      browser.written.push(line);
    },
    reload: () => {
      browser.reloads += 1;
    },
  });
  return { browser, holder };
}

export function inviteConfiguration(
  inviteCookieDomain?: string,
): ConsoleConfiguration {
  return {
    ...sessionHarnessConfiguration,
    ...(inviteCookieDomain === undefined ? {} : { inviteCookieDomain }),
  };
}

export function inviteSession(
  phase: SessionPhase,
  configuration: ConsoleConfiguration = inviteConfiguration(),
): {
  readonly session: SessionHolder;
  readonly signIns: (string | undefined)[];
} {
  const snapshot = { phase, reason: undefined, configuration };
  const signIns: (string | undefined)[] = [];
  return {
    signIns,
    session: {
      load: () => Promise.resolve(),
      completeCallback: () => Promise.resolve({ result: "None" as const }),
      signIn: (returnPath) => {
        signIns.push(returnPath);
        return Promise.resolve();
      },
      signOut: () => Promise.resolve(),
      bearer: () => Promise.resolve("token"),
      refresh: () => Promise.resolve(true),
      refuse: () => undefined,
      refreshDueAtMs: () => undefined,
      generation: () => 1,
      snapshot: () => snapshot,
      subscribe: () => () => undefined,
    },
  };
}
