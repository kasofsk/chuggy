import { expect } from "@playwright/test";

import {
  createTicket,
  deploymentReady,
  drill,
  evidence,
  frameTimeoutMs,
  inboxCount,
  openProject,
  openTicket,
  panel,
  rigActorDeployment,
} from "./rig.ts";

drill(
  "a revoked dependency strands its dependent, and the row says so live",
  async ({ signedIn, context }) => {
    drill.skip(
      !(await deploymentReady(rigActorDeployment)),
      "the installation has no journalled actor up, so no release can settle",
    );
    const watcher = await context.newPage();
    await openProject(watcher);
    const held = await inboxCount(watcher);

    const at = new Date().toISOString();
    const dependency = await createTicket(
      signedIn.page,
      `the dependency at ${at}`,
    );
    const dependent = await createTicket(
      signedIn.page,
      `the dependent at ${at}`,
      dependency,
    );
    drill.info().annotations.push({
      type: "tickets",
      description: `${String(dependent)} depends on ${String(dependency)}`,
    });

    await openTicket(watcher, dependent);
    await openTicket(signedIn.page, dependency);
    await signedIn.page.getByRole("button", { name: "revoke" }).click();

    const blocked = watcher.getByText(/blocked by revoked dependenc/iu);
    await expect(blocked).toBeVisible({ timeout: frameTimeoutMs });
    await evidence(watcher, "drill2-stranded-page-live");
    await openProject(watcher);
    expect(await inboxCount(watcher)).toBe(held);
    const stranded = panel(watcher, "up next")
      .getByRole("row")
      .filter({
        has: watcher.getByRole("link", {
          name: String(dependent),
          exact: true,
        }),
      });
    await expect(stranded).toHaveCount(1);

    await openTicket(signedIn.page, dependent);
    await signedIn.page.getByRole("button", { name: "revoke" }).click();
    await expect(stranded).toHaveCount(0, { timeout: frameTimeoutMs });
    await evidence(watcher, "drill2-revoked-out");
  },
);
