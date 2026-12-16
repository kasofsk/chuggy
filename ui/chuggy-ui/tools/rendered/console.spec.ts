import {
  renderedNoOverflow,
  renderedNoViolations,
  renderedOpen,
  renderedTouchTargets,
  test,
} from "./driver.ts";
import type { RenderedOpening } from "./driver.ts";
import { stubApiProject, stubApiTenant } from "./stubApi.ts";

const signedOut: RenderedOpening = {
  route: "/",
  viewport: "phone",
  signedIn: false,
  ready: (page) => page.getByRole("button", { name: "Sign in" }),
};

const ticketsList: RenderedOpening = {
  route: `/${stubApiTenant}/${stubApiProject}/`,
  viewport: "phone",
  signedIn: true,
  ready: (page) => page.getByText("#1", { exact: true }),
};

const zodProbe = "zod's Function(\"\") probe is refused by script-src 'self'";
const zodProbeViolation = { directive: "script-src", blocked: "eval" };

test("the signed-out card loads with no policy violation", async ({
  browser,
  served,
}) => {
  test.fail(true, zodProbe);
  renderedNoViolations(await renderedOpen(browser, served.origin, signedOut));
});

test("the signed-out card does not scroll sideways on a phone, and nothing else is refused", async ({
  browser,
  served,
}) => {
  const rendered = await renderedOpen(browser, served.origin, signedOut);
  await renderedNoOverflow(rendered.page);
  renderedNoViolations(rendered, [zodProbeViolation]);
});

test("the tickets list loads with no policy violation", async ({
  browser,
  served,
}) => {
  test.fail(true, zodProbe);
  renderedNoViolations(await renderedOpen(browser, served.origin, ticketsList));
});

test("the tickets list does not scroll sideways on a phone, its bar's controls are the touch height, and nothing else is refused", async ({
  browser,
  served,
}) => {
  const rendered = await renderedOpen(browser, served.origin, ticketsList);
  await renderedNoOverflow(rendered.page);
  await renderedTouchTargets(
    rendered.page,
    rendered.page.locator(".list-controls"),
  );
  renderedNoViolations(rendered, [zodProbeViolation]);
  test.expect(served.unanswered).toEqual([]);
});
