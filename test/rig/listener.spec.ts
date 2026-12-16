import { expect } from "@playwright/test";

import { fallbackIntervalMs } from "../../ui/chuggy-ui/app/core/projectFallback.ts";
import {
  awaitLive,
  briefIntent,
  createDraft,
  deleteDraft,
  drill,
  evidence,
  frameTimeoutMs,
  isStreamRequest,
  notLiveBanner,
  openTicket,
  openTicketPage,
  readProjectStatus,
  recoveryTimeoutMs,
  reviseDraftIntent,
  terminateListener,
} from "./rig.ts";

const outageMs = 45_000;
const outageIntervalMs = 2_000;

const fallbackReadTimeoutMs = fallbackIntervalMs * 3;

drill(
  "repeated listener loss degrades the console and it converges",
  async ({ signedIn, context }) => {
    const bearer = signedIn.bearer();
    const draft = await createDraft(bearer, "the listener drill");
    const watcher = await context.newPage();
    await openTicket(watcher, draft);

    const endsAtMs = Date.now() + outageMs;
    const outage = (async () => {
      let ended = 0;
      while (Date.now() < endsAtMs) {
        ended += await terminateListener();
        await new Promise((resolve) => setTimeout(resolve, outageIntervalMs));
      }
      return ended;
    })();

    await expect(notLiveBanner(watcher)).toBeVisible({
      timeout: recoveryTimeoutMs,
    });
    await expect(notLiveBanner(watcher)).toContainText("not live");
    await evidence(watcher, "drill3-not-live");
    expect(await readProjectStatus(bearer)).toBe(200);

    drill.info().annotations.push({
      type: "listener",
      description: `terminated ${String(await outage)} listening backend(s)`,
    });
    await awaitLive(watcher);

    const live = await reviseDraftIntent(bearer, draft, "drawn live again");
    await expect(briefIntent(watcher)).toHaveText(live, {
      timeout: frameTimeoutMs,
    });
    await evidence(watcher, "drill3-live-again");
    await deleteDraft(bearer, draft);
  },
);

drill(
  "a console with no stream reads on its bounded fallback",
  async ({ signedIn, context }) => {
    const bearer = signedIn.bearer();
    const draft = await createDraft(bearer, "the fallback drill");
    const watcher = await context.newPage();
    await watcher.route(isStreamRequest, (route) => route.abort());
    try {
      await openTicketPage(watcher, draft);
      await expect(briefIntent(watcher)).toContainText("the fallback drill");
      await expect(notLiveBanner(watcher)).toBeVisible({
        timeout: frameTimeoutMs,
      });
      await evidence(watcher, "drill3-no-stream");
      const written = await reviseDraftIntent(
        bearer,
        draft,
        "read on fallback",
      );
      await expect(briefIntent(watcher)).toHaveText(written, {
        timeout: fallbackReadTimeoutMs,
      });
      await expect(notLiveBanner(watcher)).toBeVisible();
      await evidence(watcher, "drill3-fallback-read");
    } finally {
      await watcher.unroute(isStreamRequest);
      await deleteDraft(bearer, draft);
    }
  },
);
