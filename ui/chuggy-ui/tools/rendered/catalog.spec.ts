import {
  expect,
  renderedNoOverflow,
  renderedNoViolations,
  renderedOpen,
  renderedTokenPixels,
  renderedTouchTargets,
  test,
} from "./driver.ts";
import type { Page } from "@playwright/test";

import type { RenderedViewport } from "./driver.ts";
import { stubApiProject, stubApiTenant } from "./stubApi.ts";

const zodProbeViolation = { directive: "script-src", blocked: "eval" };

const catalogViewports: readonly RenderedViewport[] = ["phone", "desk"];

const catalogPath = `/${stubApiTenant}/${stubApiProject}/settings/catalog`;

const catalogWorkload = "build-and-test-everything-the-repository-declares";

for (const viewport of catalogViewports)
  test(`a repository's catalog and its search do not scroll sideways on the ${viewport}, and nothing else is refused`, async ({
    browser,
    served,
  }) => {
    const rendered = await renderedOpen(browser, served.origin, {
      route: catalogPath,
      viewport,
      signedIn: true,
      ready: (page) =>
        page.getByRole("heading", { level: 4, name: catalogWorkload }),
    });
    const page = rendered.page;
    const column = page.locator("header.page-header").locator("..");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Catalog");
    await renderedNoOverflow(page);
    if (viewport === "phone") await renderedTouchTargets(page, column);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "Search the catalog" }).click();
    await page
      .getByRole("textbox", { name: "Search the catalog" })
      .fill("nothing-is-named-this");
    await expect(
      page.getByText("Nothing in the catalog matches"),
    ).toBeVisible();
    await renderedNoOverflow(page);
    if (viewport === "phone") await renderedTouchTargets(page, column);
    renderedNoViolations(rendered, [zodProbeViolation]);
    expect(served.unanswered).toEqual([]);
  });

for (const viewport of catalogViewports)
  test(`a configuration with an entry chosen does not scroll sideways on the ${viewport}, and nothing else is refused`, async ({
    browser,
    served,
  }) => {
    const entry = `workloads/${catalogWorkload}`;
    const rendered = await renderedOpen(browser, served.origin, {
      route: `${catalogPath}?${new URLSearchParams({ configuration: "revision-coding", entry }).toString()}`,
      viewport,
      signedIn: true,
      ready: (page) => page.getByRole("article", { name: catalogWorkload }),
    });
    const page = rendered.page;
    const column = page.locator("header.page-header").locator("..");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "coding #3",
    );
    await expect(
      page
        .getByRole("heading", { level: 3, name: catalogWorkload })
        .getByRole("link"),
    ).toHaveAttribute("aria-current", "page");
    await renderedNoOverflow(page);
    if (viewport === "phone") await renderedTouchTargets(page, column);
    renderedNoViolations(rendered, [zodProbeViolation]);
    expect(served.unanswered).toEqual([]);
  });

for (const viewport of catalogViewports)
  test(`the head with a used entry chosen does not scroll sideways on the ${viewport}, and its links are a finger's size`, async ({
    browser,
    served,
  }) => {
    const rendered = await renderedOpen(browser, served.origin, {
      route: `${catalogPath}?${new URLSearchParams({ configuration: "revision-coding", source: "head", entry: "workloads/checks" }).toString()}`,
      viewport,
      signedIn: true,
      ready: (page) => page.getByRole("article", { name: "checks" }),
    });
    const page = rendered.page;
    const column = page.locator("header.page-header").locator("..");
    await expect(
      page.getByRole("region", { name: "Used by" }).getByRole("link"),
    ).toHaveText("checked");
    await expect(
      page.getByRole("link", { name: "Show the import" }),
    ).toBeVisible();
    await renderedNoOverflow(page);
    if (viewport === "phone") await renderedTouchTargets(page, column);
    renderedNoViolations(rendered, [zodProbeViolation]);
    expect(served.unanswered).toEqual([]);
  });

for (const viewport of catalogViewports)
  test(`on the ${viewport} a configuration's entry is a row of one line, its name and what it is side by side`, async ({
    browser,
    served,
  }) => {
    const rendered = await renderedOpen(browser, served.origin, {
      route: `${catalogPath}?${new URLSearchParams({ configuration: "revision-coding" }).toString()}`,
      viewport,
      signedIn: true,
      ready: (page) =>
        page.getByRole("heading", { level: 3, name: "build", exact: true }),
    });
    const page = rendered.page;
    const touch = await renderedTokenPixels(page, "--height-touch");
    const hairline = await renderedTokenPixels(page, "--hairline");
    const row = page.locator(".record-row", {
      has: page.getByRole("heading", { level: 3, name: "build", exact: true }),
    });
    const title = await row.locator(".record-row-title").boundingBox();
    const said = await row
      .getByText("Opus · .chug/prompts/work.md")
      .boundingBox();
    const drawn = await row.boundingBox();
    expect(title !== null && said !== null && drawn !== null).toBe(true);
    if (title === null || said === null || drawn === null) return;
    expect(said.x).toBeGreaterThan(title.x + title.width);
    expect(
      Math.abs(said.y + said.height / 2 - (title.y + title.height / 2)),
    ).toBeLessThan(title.height / 2);
    expect(drawn.height).toBeLessThan(2 * touch);
    if (viewport === "desk")
      expect(drawn.height).toBeCloseTo(touch + 2 * hairline, 0);
    renderedNoViolations(rendered, [zodProbeViolation]);
    expect(served.unanswered).toEqual([]);
  });

async function catalogScrolled(page: Page, by: number): Promise<void> {
  const scrollTop = (delta: number) =>
    page.locator(".list-controls").evaluate((bar, moved) => {
      let scroller = bar.parentElement;
      while (
        scroller !== null &&
        !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)
      )
        scroller = scroller.parentElement;
      const scrolled = scroller ?? document.documentElement;
      scrolled.scrollTop += moved;
      return scrolled.scrollTop;
    }, delta);
  const from = await scrollTop(0);
  await scrollTop(by);
  await expect.poll(() => scrollTop(0)).toBe(from + by);
}

const catalogScrollDown = 600;

const catalogScrollUp = 100;

for (const viewport of catalogViewports)
  test(`scrolled past its head and back on the ${viewport}, the catalog's bar stands at the top with no bar over it`, async ({
    browser,
    served,
  }) => {
    const rendered = await renderedOpen(browser, served.origin, {
      route: `${catalogPath}?${new URLSearchParams({ configuration: "revision-coding", entry: `workloads/${catalogWorkload}` }).toString()}`,
      viewport,
      signedIn: true,
      ready: (page) => page.getByRole("article", { name: catalogWorkload }),
    });
    const page = rendered.page;
    const bar = page.locator(".list-controls");
    const head = page.locator("header.page-header");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const resting = await bar.boundingBox();
    await catalogScrolled(page, catalogScrollDown);
    await expect(bar).toHaveAttribute("data-hidden");
    await catalogScrolled(page, -catalogScrollUp);
    await expect(bar).not.toHaveAttribute("data-hidden");
    const stuck = await bar.boundingBox();
    const headed = await head.boundingBox();
    expect(stuck?.y).toBeLessThan(resting?.y ?? 0);
    expect(headed === null ? 0 : headed.y + headed.height).toBeLessThan(
      stuck?.y ?? 0,
    );
    await expect(
      page.getByRole("button", { name: "Search the catalog" }),
    ).toBeInViewport();
    await expect(page.locator(".page-header-sticky")).toHaveCount(0);
    expect(served.unanswered).toEqual([]);
  });
