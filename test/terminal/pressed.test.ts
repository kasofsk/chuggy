import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { copyTextEn } from "../../ui/chuggy-ui/app/copy/catalog.ts";
import { ticketActionLabel } from "../../ui/chuggy-ui/app/core/codeLabels.ts";
import type { CopyId } from "../../ui/chuggy-ui/app/core/copy.ts";
import { setupPressed } from "../../ui/chuggy-ui/app/core/setupNext.ts";

type SetupPressed = keyof typeof setupPressed;

type SetupPressedCatalogued = "ticket" | "runner";

const myRunnerPage = "ui/chuggy-ui/app/browser/settings/MyRunnerPage.tsx";

const drawnIn: Readonly<
  Record<Exclude<SetupPressed, SetupPressedCatalogued>, string>
> = {
  dispatch: "ui/chuggy-ui/app/core/ticketActions.ts",
};

const drawnFromCatalog: Readonly<
  Record<SetupPressedCatalogued, { readonly page: string; readonly id: CopyId }>
> = {
  ticket: {
    page: "ui/chuggy-ui/app/browser/TicketCreation.tsx",
    id: "ticket-authoring-create-ticket",
  },
  runner: { page: myRunnerPage, id: "runners-register" },
};

const ticketPage = "ui/chuggy-ui/app/browser/TicketActions.tsx";

function draws(source: string, name: string): boolean {
  assert.match(name, /^[A-Za-z]+(?: [A-Za-z]+)*$/u);
  return new RegExp(`(?:^\\s*|[>"])${name}(?:\\s*$|[<"])`, "mu").test(source);
}

for (const [key, page] of Object.entries(drawnIn))
  test(`the page ${page} draws what the program says is pressed there (${key})`, () => {
    const name = copyTextEn(setupPressed[key as SetupPressed]);
    const source = readFileSync(page, "utf8");
    assert.ok(draws(source, name), `${page} draws no "${name}"`);
  });

for (const [key, drawn] of Object.entries(drawnFromCatalog))
  test(`the page ${drawn.page} draws, from the catalog, what the program says is pressed there (${key})`, () => {
    const source = readFileSync(drawn.page, "utf8");
    assert.ok(
      source.includes(`{ id: "${drawn.id}" }`),
      `${drawn.page} draws no ${drawn.id}`,
    );
    assert.deepEqual(setupPressed[key as SetupPressed], { id: drawn.id });
  });

test("a ticket's page draws the action it leads with as a button under the action's label, Dispatch's being the program's word, and has a line of its own for a project with no runner", () => {
  const source = readFileSync(ticketPage, "utf8");
  assert.match(
    source,
    /<OfferedAction\s+action=\{text\(ticketActionLabel\(action\.action\)\)\}/u,
  );
  assert.equal(
    copyTextEn(ticketActionLabel("Dispatch")),
    copyTextEn(setupPressed.dispatch),
  );
  assert.match(source, /props\.noRunner \? <NoRunnerLine /u);
});

test("a name is found only where a page draws all of it and no more", () => {
  const source = '<Button aria-label="Add runner">\n  Add runner\n</Button>';
  assert.ok(draws(source, "Add runner"));
  assert.ok(!draws(source, "Add"));
  assert.ok(!draws(source, "runner"));
  assert.ok(draws("<h1>New project</h1>", "New project"));
  assert.ok(!draws("// the New project page", "New project"));
});
