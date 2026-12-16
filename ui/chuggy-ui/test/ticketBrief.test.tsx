import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  ticketResponseSchema,
  type TicketResponse,
} from "../../../src/contract/responses.ts";
import { TicketBriefImages } from "../app/browser/TicketProvenance.tsx";
import { SessionProvider } from "../app/browser/session.tsx";
import { answer, holderDouble, turned } from "./screenHarness.tsx";
import { styleless } from "./styleless.ts";
import { renderCopied as drawn } from "./copied.tsx";
import { ticketInstants } from "./ticketInstants.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(answer({ error: "NotFound" }, 404)),
  );
});

function render(node: ReactNode): ReturnType<typeof drawn> {
  return drawn(
    <SessionProvider holder={holderDouble()}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        {node}
      </QueryClientProvider>
    </SessionProvider>,
  );
}

const briefPartition = { tenant: "acme", project: "atlas" };

function released(brief?: TicketResponse["brief"]): TicketResponse["brief"] {
  return ticketResponseSchema.parse({
    ticket: 7,
    phase: "Pending",
    sequence: 1,
    ...ticketInstants,
    configurationRevision: "r1",
    ...(brief === undefined ? {} : { brief }),
  }).brief;
}

test("a brief's images are drawn as images, from the project's read of each", async () => {
  const read: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    read.push(url);
    return Promise.resolve(
      answer({ content: "AQID", mediaType: "image/png", encoding: "base64" }),
    );
  });
  render(
    <SessionProvider holder={holderDouble()}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <TicketBriefImages
          partition={briefPartition}
          brief={released({
            intent: "an intent",
            links: [],
            images: ["artifact-1", "artifact-2"],
          })}
        />
      </QueryClientProvider>
    </SessionProvider>,
  );
  await waitFor(() => {
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });
  expect(
    screen.getAllByRole("img").map((image) => image.getAttribute("src")),
  ).toStrictEqual(["data:image/png;base64,AQID", "data:image/png;base64,AQID"]);
  expect(
    read
      .map((url) => url.split("/").at(-1))
      .filter((last) => last?.startsWith("artifact")),
  ).toStrictEqual(["artifact-1", "artifact-2"]);
});

test("a brief's image opens under its alt as the same image, without another read, and Escape closes it back to the image", async () => {
  const read: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    read.push(url);
    return Promise.resolve(
      answer({ content: "AQID", mediaType: "image/png", encoding: "base64" }),
    );
  });
  render(
    <TicketBriefImages
      partition={briefPartition}
      brief={released({
        intent: "an intent",
        links: [],
        images: ["artifact-1"],
      })}
    />,
  );
  const thumbnail = await screen.findByRole("button", {
    name: "Brief image 1",
  });
  const readsBefore = read.length;
  await turned(() => {
    fireEvent.click(thumbnail);
  });
  const dialog = screen.getByRole("dialog", { name: "Brief image 1" });
  const opened = within(dialog).getByRole("img", { name: "Brief image 1" });
  expect(opened.getAttribute("src")).toBe("data:image/png;base64,AQID");
  expect(read).toHaveLength(readsBefore);
  await turned(() => {
    fireEvent.keyDown(dialog, { key: "Escape" });
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(thumbnail);
  styleless();
});

test("a ticket with no brief, or a brief with no images, draws nothing", () => {
  const { container } = render(
    <TicketBriefImages partition={briefPartition} brief={released()} />,
  );
  expect(container.textContent).toBe("");
  cleanup();
  const none = render(
    <TicketBriefImages
      partition={briefPartition}
      brief={released({ intent: "an intent", links: [] })}
    />,
  );
  expect(none.container.querySelector("img, ul")).toBeNull();
});
