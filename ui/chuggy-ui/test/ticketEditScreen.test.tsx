import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { expect, test, vi } from "vitest";

import type { DraftResponse } from "../../../src/contract/responses.ts";
import { ConsoleWriteToasts } from "../app/browser/consoleWrite.tsx";
import { TicketEdit } from "../app/browser/TicketEdit.tsx";
import { operationStateSentence } from "../app/core/codeSentences.ts";
import { configurationsPartialLabel } from "../app/core/repositoryConfigurations.ts";
import { creationFaultSentence } from "../app/core/ticketCreation.ts";
import {
  answer,
  openedStream,
  press,
  ScreenHarness,
  scriptedFetch,
  settled,
  turned,
} from "./screenHarness.tsx";
import type { SentRequest } from "./screenHarness.tsx";
import {
  editReadAnswered,
  creationDeclared,
  creationDraft,
  creationGatedOffer,
  creationInitialization,
  creationPartition,
} from "./ticketCreationFixture.ts";
import { ticketInstants } from "./ticketInstants.ts";
import {
  abilitiesEvery,
  abilitiesOver,
  draftPanelText,
} from "./projectAbilitiesFixture.ts";
import { readFailedLines } from "./readFailedLines.ts";
import { copyTextEn } from "../app/copy/catalog.ts";
import { formHeld } from "./ticketFormDoubled.tsx";
import { formEachCase } from "./ticketFormEachCase.ts";
import { disclosed } from "./creationMore.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./ticketFormDoubled.tsx")).formPortsHeld(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./ticketFormDoubled.tsx")).formRouterStubbed(() => ({
    ...creationPartition,
    ticket: "12",
  })),
);

formEachCase();

const chuggy = "https://forge.test/kasofsk/chuggy";
const older = "0b5c1d0e9a7f4c3b2a1908f7e6d5c4b3a2f1e0d9";

const listing = {
  configurations: [
    creationDeclared("n-sonnet", chuggy, "development-sonnet"),
    creationDeclared("n-development", chuggy, "development"),
    creationDeclared("o-opus", chuggy, "development-opus", "Ready", older),
    creationDeclared("o-development", chuggy, "development", "Ready", older),
  ],
};

const ticket = {
  ticket: 12,
  phase: "Pending",
  sequence: 42,
  ...ticketInstants,
  revision: 2,
};

function pinned(name: string, revision: string): DraftResponse {
  return {
    ...creationDraft,
    state: "Released",
    releasedAuthoringVersion: creationDraft.authoringVersion,
    configurationRevision: revision,
    configurationVersion: { name, number: 3 },
    brief: {
      title: "Ship it",
      intent: "ship the thing",
      links: [],
      repository: chuggy,
      finalization: { kind: "GitMerge", mode: "Push", policy: "Direct" },
    },
  };
}

function initialization(url: string): Response {
  const revision = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
  return answer({
    ...creationInitialization,
    configuration: { ...creationInitialization.configuration, revision },
  });
}

interface Drawing {
  readonly draft: DraftResponse;
  readonly unread?: (url: string) => Response | Promise<Response> | undefined;
  readonly settles?: string;
  readonly over?: (served: typeof fetch) => typeof fetch;
}

function revisedDraft(draft: DraftResponse, body: unknown): DraftResponse {
  const revision = (body as { readonly configurationRevision: string })
    .configurationRevision;
  const provenance = listing.configurations.find(
    (listed) => listed.revision === revision,
  )?.provenance;
  return {
    ...draft,
    authoringVersion: draft.authoringVersion + 1,
    configurationRevision: revision,
    ...(provenance?.source === "Repository"
      ? { configurationVersion: { name: provenance.name, number: 3 } }
      : {}),
  };
}

function routed(
  drawing: Drawing,
): (request: SentRequest) => Response | Promise<Response> {
  let draft = drawing.draft;
  return (request) => {
    const url = request.url;
    if (request.method === "PUT") {
      draft = revisedDraft(draft, request.body);
      return answer(draft);
    }
    if (request.method === "POST")
      return answer({ operation: "op", state: "Pending" }, 202);
    if (url.includes("/operations/"))
      return answer({
        operation: "op",
        acceptedAt: "2026-08-26T00:00:00Z",
        state: drawing.settles ?? "Succeeded",
        ...(drawing.settles === undefined ? { decidedSequence: 43 } : {}),
      });
    if (url.includes("/draft-initializations/"))
      return drawing.unread?.(url) ?? initialization(url);
    if (url.includes("/configurations")) return answer(listing);
    return editReadAnswered(url, { repository: chuggy, draft, ticket });
  };
}

async function drawEdit(drawing: Drawing): Promise<readonly SentRequest[]> {
  const scripted = scriptedFetch(routed(drawing));
  vi.stubGlobal(
    "fetch",
    (drawing.over ?? ((served) => served))(scripted.fetch),
  );
  renderCopied(
    <ScreenHarness
      partition={creationPartition}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={openedStream().ports.fetch}
    >
      <TicketEdit />
      <ConsoleWriteToasts />
    </ScreenHarness>,
  );
  await settled();
  return scripted.sent;
}

async function chooseConfiguration(name: string): Promise<void> {
  await turned(() => {
    fireEvent.keyDown(screen.getByRole("button", { name: /^Configuration/u }), {
      key: "ArrowDown",
    });
  });
  await turned(() => {
    fireEvent.click(
      within(screen.getByRole("menu")).getByRole("menuitemradio", { name }),
    );
  });
}

function configurationChosen(): string | null {
  return screen.getByRole("button", { name: /^Configuration/u }).textContent;
}

function initializationsRead(sent: readonly SentRequest[]): readonly string[] {
  return sent
    .filter((one) => one.url.includes("/draft-initializations/"))
    .map((one) => one.url.slice(one.url.lastIndexOf("/") + 1))
    .sort();
}

function revised(sent: readonly SentRequest[]): unknown {
  return sent.find((one) => one.method === "PUT")?.body;
}

async function retitleAndSubmit(): Promise<void> {
  fireEvent.change(
    disclosed(() => screen.getByPlaceholderText("what this ticket is called")),
    {
      target: { value: "Renamed" },
    },
  );
  formHeld.waiting = false;
  await press("revise and release");
}

test("an edit opens on the name its draft holds, and a retitle pins that name's newest revision", async () => {
  const sent = await drawEdit({
    draft: pinned("development", "o-development"),
  });
  expect(configurationChosen()).toContain("development");
  expect(configurationChosen()).not.toContain("sonnet");
  expect(initializationsRead(sent)).toStrictEqual([
    "n-development",
    "n-sonnet",
  ]);
  await retitleAndSubmit();
  expect(revised(sent)).toMatchObject({
    configurationRevision: "n-development",
    brief: { title: "Renamed" },
  });
  expect(formHeld.left).toStrictEqual(["/$tenant/$project/tickets/$ticket"]);
});

test("a draft whose name is no longer offered keeps the revision it holds", async () => {
  const sent = await drawEdit({
    draft: pinned("development-opus", "o-opus"),
  });
  expect(configurationChosen()).toContain("development-opus");
  expect(initializationsRead(sent)).toStrictEqual([
    "n-development",
    "n-sonnet",
    "o-opus",
  ]);
  await retitleAndSubmit();
  expect(revised(sent)).toMatchObject({ configurationRevision: "o-opus" });
});

test("a held revision that cannot be read is said, and the reader is asked rather than moved", async () => {
  const sent = await drawEdit({
    draft: pinned("development-opus", "o-opus"),
    unread: (url) =>
      url.endsWith("/o-opus")
        ? answer({ error: { code: "ConfigurationNotFound" } }, 404)
        : undefined,
  });
  expect(readFailedLines()).toStrictEqual(["Not found"]);
  expect(configurationChosen()).toContain("Choose");
  await retitleAndSubmit();
  expect(
    screen.getByText(copyTextEn(creationFaultSentence("configuration"))),
  ).toBeTruthy();
  expect(revised(sent)).toBe(undefined);
});

test("the form waits for the read of a revision no longer offered, and then opens on it", async () => {
  const own: { arrived: (answered: Response) => void } = {
    arrived: () => undefined,
  };
  await drawEdit({
    draft: pinned("development-opus", "o-opus"),
    unread: (url) =>
      url.endsWith("/o-opus")
        ? new Promise<Response>((resolve) => {
            own.arrived = resolve;
          })
        : undefined,
  });
  expect(
    screen.queryByPlaceholderText("what this ticket is called"),
  ).toBeNull();
  await turned(() => {
    own.arrived(initialization("/o-opus"));
  });
  await settled();
  expect(
    disclosed(() =>
      screen.getByPlaceholderText<HTMLInputElement>(
        "what this ticket is called",
      ),
    ).value,
  ).toBe("Ship it");
  expect(configurationChosen()).toContain("development-opus");
});

test("a ticket moved off a name no longer offered leaves the screen once its update lands", async () => {
  const sent = await drawEdit({
    draft: pinned("development-opus", "o-opus"),
  });
  await chooseConfiguration("development");
  await retitleAndSubmit();
  expect(revised(sent)).toMatchObject({
    configurationRevision: "n-development",
  });
  expect(formHeld.left).toStrictEqual(["/$tenant/$project/tickets/$ticket"]);
});

test("an update that lands says so in a success toast, since the screen it was sent from is left", async () => {
  await drawEdit({ draft: pinned("development-opus", "o-opus") });
  await chooseConfiguration("development");
  await retitleAndSubmit();
  const toast = document.querySelector(".toast");
  expect(toast?.getAttribute("data-tone")).toBe("Success");
  expect(toast?.querySelector(".toast-line")?.textContent).toBe(
    "Ticket 12 saved",
  );
});

test("a refused update of a ticket moved off such a name is said over what was typed", async () => {
  await drawEdit({
    draft: pinned("development-opus", "o-opus"),
    settles: "Cancelled",
  });
  await chooseConfiguration("development");
  await retitleAndSubmit();
  expect(document.querySelector(".panel-failed")?.textContent).toBe(
    `${copyTextEn(operationStateSentence("Cancelled"))} · Draft version ${String(creationDraft.authoringVersion + 1)} not released`,
  );
  expect(configurationChosen()).toContain("development");
  expect(configurationChosen()).not.toContain("opus");
  expect(formHeld.left).toStrictEqual([]);
});

const unreadable = (): Response =>
  answer({ error: { code: "InternalError" } }, 500);

test("an offer that could not be read is left out of an edit, and said", async () => {
  await drawEdit({
    draft: pinned("development", "o-development"),
    unread: (url) => (url.endsWith("/n-sonnet") ? unreadable() : undefined),
  });
  expect(screen.getByText(copyTextEn(configurationsPartialLabel))).toBeTruthy();
  expect(screen.getByText(/^Configuration · /u).textContent).toContain(
    "development",
  );
});

test("a reader who may not mutate, arriving at an edit by address, is told View only and nothing of the ticket is read", async () => {
  const sent = await drawEdit({
    draft: pinned("development", "o-development"),
    over: abilitiesOver({ ...abilitiesEvery, mutate: false }),
  });
  expect(draftPanelText()).toBe("DraftView only");
  expect(sent).toStrictEqual([]);
});

test("a reader the abilities read says may mutate is drawn the edit's form", async () => {
  await drawEdit({
    draft: pinned("development", "o-development"),
    over: abilitiesOver(abilitiesEvery),
  });
  expect(configurationChosen()).not.toBeNull();
});

function shortDrawing(abilities: typeof abilitiesEvery): Drawing {
  const { initialization } = creationGatedOffer();
  return {
    draft: {
      ...pinned("development", "n-development"),
      authoring: {
        dependencies: [],
        program: [{ key: 1, evaluators: [{ key: 1 }, { key: 2 }] }],
      },
    },
    unread: (url) =>
      answer({
        ...initialization,
        configuration: {
          ...initialization.configuration,
          revision: decodeURIComponent(url.slice(url.lastIndexOf("/") + 1)),
        },
      }),
    over: abilitiesOver(abilities),
  };
}

test("a draft already running less than its plan is not revised by a reader the abilities read says may not skip planned evaluations, and is by one who may", async () => {
  const refused = await drawEdit(
    shortDrawing({ ...abilitiesEvery, skipPlannedEvaluations: false }),
  );
  await retitleAndSubmit();
  expect(screen.getByText(/may not leave out part of the plan/u)).toBeDefined();
  expect(revised(refused)).toBeUndefined();
  cleanup();

  const held = await drawEdit(shortDrawing(abilitiesEvery));
  await retitleAndSubmit();
  expect(revised(held)).toMatchObject({
    authoring: {
      program: [{ key: 1, evaluators: [{ key: 1 }, { key: 2 }] }],
    },
  });
});
