import {
  expect,
  renderedNoOverflow,
  renderedNoViolations,
  renderedOpen,
  renderedTouchTargets,
  test,
} from "./driver.ts";
import type { RenderedViewport } from "./driver.ts";
import { stubApiProject, stubApiTenant } from "./stubApi.ts";

const zodProbeViolation = { directive: "script-src", blocked: "eval" };

const runnersViewports: readonly RenderedViewport[] = ["phone", "desk"];

for (const viewport of runnersViewports)
  test(`a member's own runners page and its removal question do not scroll sideways on the ${viewport}, and nothing else is refused`, async ({
    browser,
    served,
  }) => {
    const rendered = await renderedOpen(browser, served.origin, {
      route: `/${stubApiTenant}/${stubApiProject}/settings/workspace/runner`,
      viewport,
      signedIn: true,
      ready: (page) => page.getByRole("rowheader", { name: /^3f2a9c1e/u }),
    });
    const page = rendered.page;
    const column = page.locator("header.page-header").locator("..");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Personal runners",
    );
    const cardLabel = page.locator("tbody .tabular-label").first();
    if (viewport === "phone") {
      await expect(cardLabel).toBeVisible();
      const host = page
        .getByRole("table", { name: "Chat host" })
        .getByRole("rowheader");
      await expect(host.getByText("5b7d2e90")).toHaveCSS("font-weight", "600");
      await expect(host.getByText(/^Chats here/u)).toHaveCSS(
        "font-weight",
        "400",
      );
    } else {
      await expect(cardLabel).toBeHidden();
      const projects = page.getByRole("table", { name: "Projects" });
      await expect(projects).toHaveCSS("table-layout", "fixed");
      const row = projects.locator("tbody tr").first();
      const resting = await row.evaluate(
        (tr) => getComputedStyle(tr).backgroundColor,
      );
      await row.hover();
      await expect(row).toHaveCSS("background-color", resting);
    }
    await renderedNoOverflow(page);
    if (viewport === "phone") await renderedTouchTargets(page, column);
    await page.getByRole("button", { name: "Remove runner a81c04d2" }).click();
    await expect(
      page.getByRole("group", { name: "Remove runner a81c04d2?" }),
    ).toBeVisible();
    await renderedNoOverflow(page);
    if (viewport === "phone") await renderedTouchTargets(page, column);
    renderedNoViolations(rendered, [zodProbeViolation]);
    expect(served.unanswered).toEqual([]);
  });
