import { expect } from "@playwright/test";

import {
  apiRevision,
  awaitLive,
  briefIntent,
  createDraft,
  deleteDraft,
  drill,
  evidence,
  notLiveBanner,
  onRig,
  openTicket,
  recoveryTimeoutMs,
  reviseDraftIntent,
  rigApiDeployment,
  rigDeploymentKind,
  rigNamespace,
  throughRestart,
} from "./rig.ts";

drill(
  "a restarted API is reconnected to and misses nothing retained",
  async ({ signedIn, context }) => {
    const bearer = signedIn.bearer();
    const draft = await createDraft(bearer, "the restart drill");
    const watcher = await context.newPage();
    await openTicket(watcher, draft);
    const before = await apiRevision();

    const dropped = notLiveBanner(watcher).waitFor({
      state: "visible",
      timeout: recoveryTimeoutMs,
    });
    await onRig([
      "kubectl",
      "-n",
      rigNamespace,
      "rollout",
      "restart",
      rigDeploymentKind,
      rigApiDeployment,
    ]);
    await dropped;
    await evidence(watcher, "drill4-stream-dropped");

    const written = await throughRestart(() =>
      reviseDraftIntent(bearer, draft, "written while disconnected"),
    );
    await onRig([
      "kubectl",
      "-n",
      rigNamespace,
      "rollout",
      "status",
      rigDeploymentKind,
      rigApiDeployment,
      "--timeout=180s",
    ]);

    await expect(briefIntent(watcher)).toHaveText(written, {
      timeout: recoveryTimeoutMs,
    });
    await awaitLive(watcher);
    const after = await apiRevision();
    expect(after).not.toBe(before);
    drill.info().annotations.push({
      type: "restart",
      description: `generation ${before} became ${after} while draft ${String(draft)} was rewritten`,
    });
    await evidence(watcher, "drill4-reconnected");
    await throughRestart(() => deleteDraft(bearer, draft));
  },
);
