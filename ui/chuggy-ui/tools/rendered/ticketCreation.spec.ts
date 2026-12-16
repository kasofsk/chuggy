import { epicListResponseSchema } from "../../../../src/contract/responses.ts";
import { phaseRoster } from "../../../../src/contract/rosters.ts";

import {
  expect,
  renderedDist,
  renderedNoOverflow,
  renderedNoViolations,
  renderedOpen,
  renderedTouchTargets,
  renderedTypedUnzoomed,
  test,
} from "./driver.ts";
import type { Browser, Locator } from "@playwright/test";

import { servedOpen } from "./served.ts";
import type { Served } from "./served.ts";
import { stubApiProject, stubApiRead, stubApiTenant } from "./stubApi.ts";

const zodProbeViolation = { directive: "script-src", blocked: "eval" };

const creationPath = `/${stubApiTenant}/${stubApiProject}/tickets/new`;

const creationEpics = stubApiRead(
  `/api/v1/tenants/${stubApiTenant}/projects/${stubApiProject}/epics`,
  epicListResponseSchema,
  {
    epics: [
      {
        number: 1,
        revision: 1,
        title: "The rendered epic",
        visibility: "Active",
        progress: {
          byPhase: Object.fromEntries(phaseRoster.map((phase) => [phase, 0])),
          drafts: 0,
          done: 0,
          total: 0,
        },
        status: "empty",
        waitingOnOutside: [],
      },
    ],
  },
);

function creationTyped(form: Locator): Locator {
  return form.locator("input:not([type=file]), textarea");
}

test("the new-ticket form fits a phone, each control a finger's height, and focusing a box zooms nothing, closed and open", async ({
  browser,
}) => {
  const served = await servedOpen({
    root: renderedDist,
    reads: [creationEpics],
  });
  try {
    await creationOnPhone(browser, served);
  } finally {
    await served.close();
  }
});

async function creationOnPhone(
  browser: Browser,
  served: Served,
): Promise<void> {
  const rendered = await renderedOpen(browser, served.origin, {
    route: creationPath,
    viewport: "phone",
    signedIn: true,
    touch: true,
    ready: (page) => page.getByRole("textbox", { name: "Intent" }),
  });
  const page = rendered.page;
  const form = page.locator(".creation");
  const more = page.getByRole("button", { name: /^More options/u });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await renderedNoOverflow(page);
  await renderedTouchTargets(page, form);
  await renderedTypedUnzoomed(page, creationTyped(form));

  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("textbox", { name: "Title" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Check 1" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add check" }).click();
  await page.getByRole("button", { name: "Add link" }).click();
  await expect(page.getByRole("checkbox", { name: "Ticket 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Epic/u })).toBeVisible();
  await renderedNoOverflow(page);
  await renderedTouchTargets(page, form);
  await renderedTypedUnzoomed(page, creationTyped(form));
  renderedNoViolations(rendered, [zodProbeViolation]);
  expect(served.unanswered).toEqual([]);
}
