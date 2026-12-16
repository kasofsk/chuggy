import { expect } from "@playwright/test";

import { projectStreamLimitsDefault } from "../../src/interpreter/projectStream.ts";
import {
  briefIntent,
  createDraft,
  deleteDraft,
  drill,
  evidence,
  frameTimeoutMs,
  holdStreams,
  openTicket,
  readProjectStatus,
  reviseDraftIntent,
  streamConnectionsMax,
} from "./rig.ts";

const streamsHeld = 70;
const answerWaitMsMax = 15_000;

drill(
  "streams past the ordinary capacity leave reads and the console working",
  async ({ signedIn, context }) => {
    const cap = await streamConnectionsMax(
      projectStreamLimitsDefault.connectionsMax,
    );
    expect(streamsHeld).toBeLessThan(cap);

    const bearer = signedIn.bearer();
    const draft = await createDraft(bearer, "the capacity drill");
    const watcher = await context.newPage();
    await openTicket(watcher, draft);

    const streams = await holdStreams(bearer, streamsHeld, answerWaitMsMax);
    try {
      drill.info().annotations.push({
        type: "streams",
        description: `${String(streams.connected)} of ${String(streamsHeld)} streams answered, against a cap of ${String(cap)}`,
      });
      expect(streams.connected).toBe(streamsHeld);
      expect(await readProjectStatus(bearer)).toBe(200);

      const written = await reviseDraftIntent(
        bearer,
        draft,
        "drawn while the streams were held",
      );
      await expect(briefIntent(watcher)).toHaveText(written, {
        timeout: frameTimeoutMs,
      });
      await evidence(watcher, "drill5-console-under-load");
    } finally {
      streams.close();
    }

    expect(await readProjectStatus(bearer)).toBe(200);
    await deleteDraft(bearer, draft);
  },
);
