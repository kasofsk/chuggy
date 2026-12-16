import { projectAbilitiesResponseSchema } from "../../../../src/contract/responses.ts";

import {
  expect,
  renderedNoOverflow,
  renderedNoViolations,
  renderedOpen,
  renderedTouchTargets,
  test,
} from "./driver.ts";
import type { RenderedViewport } from "./driver.ts";
import { servedOpen } from "./served.ts";
import type { Served } from "./served.ts";
import { renderedDist } from "./driver.ts";
import {
  stubApiProject,
  stubApiRead,
  stubApiRepositoryLong,
  stubApiTenant,
} from "./stubApi.ts";

const zodProbeViolation = { directive: "script-src", blocked: "eval" };

const repositoriesViewports: readonly RenderedViewport[] = ["phone", "desk"];

const repositoriesPath = `/${stubApiTenant}/${stubApiProject}/settings/repositories`;

async function repositoriesServed(): Promise<Served> {
  return servedOpen({
    root: renderedDist,
    reads: [
      stubApiRead(
        `/api/v1/tenants/${stubApiTenant}/projects/${stubApiProject}/abilities`,
        projectAbilitiesResponseSchema,
        {
          principal: "issuer member",
          mutate: true,
          dispatch: true,
          manageSelector: false,
          overrideTicketConfig: false,
          skipPlannedEvaluations: false,
          mergeProposals: true,
          makeAccessTokens: true,
          administer: true,
          writeEpic: true,
        },
      ),
    ],
  });
}

for (const viewport of repositoriesViewports)
  test(`the repositories list and its disconnect question do not scroll sideways on the ${viewport}, and nothing else is refused`, async ({
    browser,
  }) => {
    const served = await repositoriesServed();
    try {
      const rendered = await renderedOpen(browser, served.origin, {
        route: repositoriesPath,
        viewport,
        signedIn: true,
        ready: (page) =>
          page.getByRole("heading", {
            level: 2,
            name: "kasofsk/chuggy",
            exact: true,
          }),
      });
      const page = rendered.page;
      const column = page.locator("header.page-header").locator("..");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Repositories",
      );
      await expect(
        page.getByRole("link", { name: "Review on GitHub" }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
      await renderedNoOverflow(page);
      if (viewport === "phone") await renderedTouchTargets(page, column);
      await page.getByRole("button", { name: "Disconnect" }).first().click();
      await expect(
        page.getByRole("group", { name: /^Disconnect / }),
      ).toBeVisible();
      await renderedNoOverflow(page);
      if (viewport === "phone") await renderedTouchTargets(page, column);
      renderedNoViolations(rendered, [zodProbeViolation]);
      expect(served.unanswered).toEqual([]);
    } finally {
      await served.close();
    }
  });

for (const viewport of repositoriesViewports)
  test(`a repository's page does not scroll sideways on the ${viewport}, and nothing else is refused`, async ({
    browser,
  }) => {
    const served = await repositoriesServed();
    try {
      const rendered = await renderedOpen(browser, served.origin, {
        route: `${repositoriesPath}/${encodeURIComponent(stubApiRepositoryLong)}`,
        viewport,
        signedIn: true,
        ready: (page) => page.getByRole("heading", { name: "Configurations" }),
      });
      const page = rendered.page;
      const column = page.locator("header.page-header").locator("..");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "kasofsk/chuggy-a-repository-whose-name-runs-past-a-phone",
      );
      await expect(page.locator(".page-header-description")).toHaveText(
        stubApiRepositoryLong,
      );
      const cardLabel = page.locator("tbody .tabular-label").first();
      if (viewport === "phone") await expect(cardLabel).toBeVisible();
      else await expect(cardLabel).toBeHidden();
      await renderedNoOverflow(page);
      if (viewport === "phone") await renderedTouchTargets(page, column);
      renderedNoViolations(rendered, [zodProbeViolation]);
      expect(served.unanswered).toEqual([]);
    } finally {
      await served.close();
    }
  });
