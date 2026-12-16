import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";

import { TicketCreation } from "../app/browser/TicketCreation.tsx";
import { copyTextEn } from "../app/copy/catalog.ts";
import { configurationsPartialLabel } from "../app/core/repositoryConfigurations.ts";
import {
  creationProjectNotActiveSentence,
  creationStaleSentence,
  creationStaleUnreadSentence,
} from "../app/core/ticketCreationRun.ts";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import {
  abilitiesEvery,
  abilitiesOver,
  draftPanelText,
  unanswered,
} from "./projectAbilitiesFixture.ts";
import {
  answer,
  heldAnswer,
  openedStream,
  ScreenHarness,
  scriptedFetch,
  settled,
  turned,
} from "./screenHarness.tsx";
import type { SentRequest } from "./screenHarness.tsx";
import {
  creationBinding,
  creationDeclared,
  creationDraft,
  creationGatedOffer,
  creationInitialization,
  creationListed,
  creationPartition,
} from "./ticketCreationFixture.ts";
import { workRunnerOver, workRunnerUnreadable } from "./workRunnerReads.ts";
import type { WorkRunnerReads } from "./workRunnerReads.ts";
import { creationMoreOpened } from "./creationMore.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsHeld(importOriginal),
);

vi.mock("@tanstack/react-router", () => ({
  createLink: (component: unknown) => component,
  Link: (props: { readonly children?: ReactNode }) => (
    <a href="/">{props.children}</a>
  ),
  useBlocker: () => undefined,
  useNavigate: () => () => Promise.resolve(),
  useParams: () => ({ ...creationPartition }),
}));

beforeEach(() => {
  resizeObserverStubbed();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const chuggy = "https://forge.test/kasofsk/chuggy";

const listing = {
  configurations: [
    creationDeclared("n-sonnet", chuggy, "development-sonnet"),
    creationDeclared("n-development", chuggy, "development"),
  ],
};

function routed(
  answered: (request: SentRequest) => Response | undefined,
): (request: SentRequest) => Response {
  return (request) => {
    const url = request.url;
    const own = answered(request);
    if (own !== undefined) return own;
    if (url.endsWith("/repositories?reach=false"))
      return answer({
        repositories: [creationListed(creationBinding(chuggy), "Imported")],
      });
    if (url.includes("/configurations")) return answer(listing);
    if (!url.includes("/draft-initializations/"))
      return answer({
        partition: creationPartition,
        sequence: 42,
        tickets: [],
      });
    const revision = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
    return answer({
      ...creationInitialization,
      configuration: { ...creationInitialization.configuration, revision },
    });
  };
}

async function drawCreation(
  answered: (request: SentRequest) => Response | undefined,
  over: (served: typeof fetch) => typeof fetch = (served) => served,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
): Promise<readonly SentRequest[]> {
  const scripted = scriptedFetch(routed(answered));
  vi.stubGlobal("fetch", over(scripted.fetch));
  renderCopied(
    <ScreenHarness
      partition={creationPartition}
      client={client}
      transport={openedStream().ports.fetch}
    >
      <TicketCreation />
    </ScreenHarness>,
  );
  await settled();
  return scripted.sent;
}

const unreadable = (): Response =>
  answer({ error: { code: "InternalError" } }, 500);

function configurationPicker(): HTMLElement {
  return screen.getByRole("button", { name: /^Configuration/u });
}

async function offeredNames(): Promise<readonly (string | null)[]> {
  await turned(() => {
    fireEvent.keyDown(configurationPicker(), { key: "ArrowDown" });
  });
  return within(screen.getByRole("menu"))
    .getAllByRole("menuitemradio")
    .map((item) => item.textContent);
}

test("an offer that could not be read is left out, said, and the one left is asked about", async () => {
  await drawCreation(({ url }) =>
    url.endsWith("/n-sonnet") ? unreadable() : undefined,
  );
  expect(screen.getByText(copyTextEn(configurationsPartialLabel))).toBeTruthy();
  expect(configurationPicker().textContent).toContain("Choose");
  expect(await offeredNames()).toStrictEqual(["development"]);
});

test("a submit the project moved under, whose re-read fails, keeps the form and says it was not updated", async () => {
  const failing = { on: false };
  const sent = await drawCreation(({ method, url }) => {
    if (method === "POST" && url.endsWith("/drafts"))
      return answer({ error: { code: "DraftInitializationStale" } }, 409);
    return failing.on && url.endsWith("/repositories?reach=false")
      ? unreadable()
      : undefined;
  });
  await offeredNames();
  await turned(() => {
    fireEvent.click(screen.getByRole("menuitemradio", { name: "development" }));
  });
  fireEvent.change(screen.getByPlaceholderText("what this ticket is for"), {
    target: { value: "ship it" },
  });
  failing.on = true;
  await turned(() => {
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
  });
  await settled();
  expect(sent.filter((one) => one.method === "POST").length).toBe(1);
  expect(screen.getByText("Not updated")).toBeTruthy();
  expect(
    screen.getByPlaceholderText<HTMLTextAreaElement>("what this ticket is for")
      .value,
  ).toBe("ship it");
  expect(screen.queryByText(/^Failed to load · /u)).toBeNull();
  expect(screen.queryByText(copyTextEn(creationStaleSentence))).toBeNull();
  expect(
    screen.getByText(copyTextEn(creationStaleUnreadSentence)),
  ).toBeTruthy();
});

async function rereadFailing(
  failing: { on: boolean },
  client: QueryClient,
): Promise<void> {
  failing.on = true;
  await turned(() => void client.invalidateQueries());
  await settled();
}

function purposeBox(): HTMLTextAreaElement {
  return screen.getByPlaceholderText<HTMLTextAreaElement>(
    "what this ticket is for",
  );
}

test("text typed into the form survives a read of the project that fails behind it", async () => {
  const failing = { on: false };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const sent = await drawCreation(
    ({ url }) =>
      failing.on && url.endsWith("/repositories?reach=false")
        ? unreadable()
        : undefined,
    undefined,
    client,
  );
  fireEvent.change(purposeBox(), { target: { value: "ship it" } });
  const before = sent.length;
  await rereadFailing(failing, client);
  expect(sent.length).toBeGreaterThan(before);
  expect(purposeBox().value).toBe("ship it");
});

test("a submit in flight keeps its outcome through a read of the project that fails", async () => {
  const failing = { on: false };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const drafted = heldAnswer();
  let drafts = 0;
  await drawCreation(
    ({ url }) =>
      failing.on && url.endsWith("/repositories?reach=false")
        ? unreadable()
        : undefined,
    (served) =>
      ((url: string, init?: { readonly method?: string }) => {
        if (init?.method !== "POST" || !url.endsWith("/drafts"))
          return served(url, init);
        drafts += 1;
        return drafted.answered;
      }) as typeof fetch,
    client,
  );
  await offeredNames();
  await turned(() => {
    fireEvent.click(screen.getByRole("menuitemradio", { name: "development" }));
  });
  fireEvent.change(purposeBox(), { target: { value: "ship it" } });
  await turned(() => {
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
  });
  await rereadFailing(failing, client);
  drafted.release(answer({ error: { code: "ProjectNotActive" } }, 409));
  await settled();
  expect(
    screen.getByText(copyTextEn(creationProjectNotActiveSentence)),
  ).toBeTruthy();
  expect(purposeBox().value).toBe("ship it");
  expect(drafts).toBe(1);
});

test("Create ticket is busy from its press until the submit is answered", async () => {
  const drafted = heldAnswer();
  await drawCreation(
    () => undefined,
    (served) =>
      ((url: string, init?: { readonly method?: string }) =>
        init?.method === "POST" && url.endsWith("/drafts")
          ? drafted.answered
          : served(url, init)) as typeof fetch,
  );
  await offeredNames();
  await turned(() => {
    fireEvent.click(screen.getByRole("menuitemradio", { name: "development" }));
  });
  fireEvent.change(purposeBox(), { target: { value: "ship it" } });
  const submit = screen.getByRole("button", { name: "Create ticket" });
  expect(submit.getAttribute("aria-busy")).not.toBe("true");
  await turned(() => {
    fireEvent.click(submit);
  });
  expect(submit.getAttribute("aria-busy")).toBe("true");
  drafted.release(answer({ error: { code: "ProjectNotActive" } }, 409));
  await settled();
  expect(submit.getAttribute("aria-busy")).not.toBe("true");
});

test("a submit that finds its ticket already made draws the way to it in the note", async () => {
  const draft = { released: false };
  await drawCreation(({ method, url }) => {
    if (method === "POST" && url.endsWith("/operations"))
      return answer({ error: { code: "MutationNotAdmitted" } }, 409);
    if (method === "POST" && url.endsWith("/drafts"))
      return answer(creationDraft, 201);
    return url.endsWith("/drafts/12")
      ? answer({
          ...creationDraft,
          ...(draft.released
            ? { state: "Released", releasedAuthoringVersion: 3 }
            : {}),
        })
      : undefined;
  });
  await offeredNames();
  await turned(() => {
    fireEvent.click(screen.getByRole("menuitemradio", { name: "development" }));
  });
  for (const intent of ["ship it", "ship that"]) {
    fireEvent.change(screen.getByPlaceholderText("what this ticket is for"), {
      target: { value: intent },
    });
    await turned(() => {
      fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    });
    await settled();
    draft.released = true;
  }
  const told = screen.getByText(/already exists/u);
  expect(told.textContent).toBe(
    "#12 already exists · Changes since are not in it — Ticket 12",
  );
  expect(within(told).getByRole("link", { name: "Ticket 12" })).toBeTruthy();
});

test("a reader who may not mutate, arriving by address, is told View only and none of the form's reads is sent", async () => {
  const sent = await drawCreation(
    () => undefined,
    abilitiesOver({ ...abilitiesEvery, mutate: false }),
  );
  expect(draftPanelText()).toBe("DraftView only");
  expect(sent).toStrictEqual([]);
});

test("the form's reads wait for the abilities read, and are sent once it says the reader may mutate", async () => {
  const held = heldAnswer();
  const sent = await drawCreation(
    () => undefined,
    abilitiesOver(held.answered),
  );
  expect(draftPanelText()).toBe("DraftLoading…");
  expect(sent).toStrictEqual([]);

  await turned(() => {
    held.release(answer(abilitiesEvery));
  });
  await settled();
  expect(configurationPicker()).toBeDefined();
  expect(
    sent.filter((one) => one.url.includes("/draft-initializations/")),
  ).not.toStrictEqual([]);
});

test.each([
  ["it says may dispatch", abilitiesEvery, "Starts work"],
  [
    "it says may not dispatch",
    { ...abilitiesEvery, dispatch: false },
    "Released for a dispatcher to start",
  ],
  ["it failed for", Promise.resolve(unreadable()), "Starts work"],
])(
  "the abilities read tells a reader %s what Create ticket does",
  async (_reader, abilities, effect) => {
    await drawCreation(() => undefined, abilitiesOver(abilities));
    expect(
      screen.getByRole("button", {
        name: "Create ticket",
        description: effect,
      }),
    ).toBeDefined();
  },
);

function dispatcherOver(
  reads: WorkRunnerReads,
): (served: typeof fetch) => typeof fetch {
  return (served) =>
    abilitiesOver(abilitiesEvery)(workRunnerOver(reads)(served));
}

function effectDrawn(): readonly [string | null, boolean] {
  const described = screen
    .getByRole("button", { name: "Create ticket" })
    .getAttribute("aria-describedby");
  return [
    document.getElementById(described ?? "")?.textContent ?? null,
    screen.queryByRole("link", { name: "Add runner" }) !== null,
  ];
}

const starting = ["Starts work", false] as const;
const waiting = ["Released for a dispatcher to start", false] as const;

const runnerReads: readonly (readonly [
  string,
  WorkRunnerReads,
  readonly [string, boolean],
])[] = [
  ["where the reader holds no runner", {}, ["No runner", true]],
  [
    "where the reader holds a personal runner they gave only another project",
    { personal: { live: true, project: "elsewhere" } },
    ["No runner", true],
  ],
  [
    "where the reader's own runner serves it, offline",
    { personal: { live: false, project: creationPartition.project } },
    starting,
  ],
  [
    "where the reader's own runner serves it, live",
    { personal: { live: true, project: creationPartition.project } },
    starting,
  ],
  ["whose work is hosted, with no runner", { work: "InCluster" }, starting],
  [
    "whose reader's runners read failed",
    { personal: workRunnerUnreadable },
    starting,
  ],
  ["whose route read failed", { work: workRunnerUnreadable }, starting],
  [
    "whose reader's runners read has not come back",
    { personal: unanswered },
    waiting,
  ],
  ["whose route read has not come back", { work: unanswered }, waiting],
];

test.each(runnerReads)(
  "a project %s tells a reader who may dispatch what Create ticket does",
  async (_project, reads, drawn) => {
    await drawCreation(() => undefined, dispatcherOver(reads));
    expect(effectDrawn()).toStrictEqual(drawn);
  },
);

test("the line a read was out for is the one its answer earns, once it is back", async () => {
  const held = heldAnswer();
  await drawCreation(
    () => undefined,
    dispatcherOver({ personal: () => held.answered }),
  );
  expect(effectDrawn()).toStrictEqual(waiting);
  await turned(() => {
    held.release(answer({ error: { code: "NotFound" } }, 404));
  });
  await settled();
  expect(effectDrawn()).toStrictEqual(["No runner", true]);
});

test("a reader who may not dispatch reads the same line with no runner as with one", async () => {
  await drawCreation(
    () => undefined,
    (served) =>
      abilitiesOver({ ...abilitiesEvery, dispatch: false })(
        workRunnerOver({})(served),
      ),
  );
  expect(effectDrawn()).toStrictEqual(waiting);
});

function gatedInitialization({ url }: SentRequest): Response | undefined {
  if (!url.includes("/draft-initializations/")) return undefined;
  const revision = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
  const { initialization } = creationGatedOffer();
  return answer({
    ...initialization,
    configuration: { ...initialization.configuration, revision },
  });
}

test.each([
  ["may", abilitiesEvery, 2],
  ["may not", { ...abilitiesEvery, skipPlannedEvaluations: false }, 0],
] as const)(
  "a reader the abilities read says %s skip planned evaluations is offered a Remove on each stage the plan runs, or none",
  async (_said, abilities, removes) => {
    await drawCreation(gatedInitialization, abilitiesOver(abilities));
    await offeredNames();
    await turned(() => {
      fireEvent.click(
        screen.getByRole("menuitemradio", { name: "development" }),
      );
    });
    creationMoreOpened();
    expect(screen.queryAllByRole("button", { name: "Remove" })).toHaveLength(
      removes,
    );
  },
);
