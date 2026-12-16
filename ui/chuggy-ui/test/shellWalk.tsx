import { cleanup, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import {
  chatPanePanels,
  chatPanePlacements,
  chatPaneShareText,
  chatPaneStoreKey,
  chatPaneTrailAxisEm,
  chatPaneTrailDrawn,
  chatPaneTrailHeld,
  chatPaneTrailMoved,
  chatPaneTrailOffered,
  chatPaneTrailStarted,
} from "../app/core/chatPane.ts";
import type {
  ChatPaneMove,
  ChatPaneOrientation,
  ChatPaneTrail,
  ChatPaneTrailFrame,
} from "../app/core/chatPane.ts";
import { chatPaneMenuChosen } from "./chatPaneMenu.tsx";
import { seededRandom } from "./seededRandom.ts";
import {
  chatDrawn,
  edgePulled,
  edgeShare,
  edgeText,
  frameDivided,
  frameTallEm,
  mounted,
  panePlaced,
  pressed,
  shellFrameEachCase,
  stripShare,
  styleless,
} from "./shellFrame.tsx";
import { atlas, shellRouteHeld } from "./shellRouter.tsx";
import { threadMineSession } from "./threadFixture.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import type { ViewportFrame } from "./viewport.ts";
import { viewportTwoColumnEm } from "../app/browser/shell/viewport.ts";

export const walkFrame: ChatPaneTrailFrame = {
  wideEm: viewportDeskEm,
  narrowEm: viewportTwoColumnEm - 10,
  heightEm: frameTallEm,
};

export const walkShares: Readonly<
  Record<ChatPaneOrientation, readonly number[]>
> = {
  horizontal: [30, 40, 50, 60, 70, 95, 0],
  vertical: [35, 40, 55, 60, 70, 80, 96, 0],
};

export const walkHeightLeastEm = 5;
export const walkHeightMostEm = 90;
export const walkHeightSteps = 48;

export const walkHeightsEm: readonly number[] = [
  ...new Set(
    Array.from({ length: walkHeightSteps + 1 }, (_, step) => {
      const ratio = walkHeightMostEm / walkHeightLeastEm;
      const heightEm = walkHeightLeastEm * ratio ** (step / walkHeightSteps);
      return Math.round(heightEm * 4) / 4;
    }),
  ),
].filter((heightEm) =>
  walkShares.vertical.every(
    (share) => Math.abs(stripShare(heightEm) - share) > 0.001,
  ),
);

export type WalkMounted = Awaited<ReturnType<typeof mounted>>;

export function walkViewport(
  trail: ChatPaneTrail,
): readonly [number, ViewportFrame] {
  return [
    chatPaneTrailAxisEm(trail, "horizontal"),
    { heightEm: chatPaneTrailAxisEm(trail, "vertical") },
  ];
}

export function walkMounted(trail: ChatPaneTrail): Promise<WalkMounted> {
  const [em, frame] = walkViewport(trail);
  return mounted(em, undefined, undefined, frame);
}

export function walkPicked<T>(among: readonly T[], random: () => number): T {
  const picked = among[Math.floor(random() * among.length)];
  if (picked === undefined) throw new Error("a walk picked among nothing");
  return picked;
}

export function walkMove(
  trail: ChatPaneTrail,
  random: () => number,
): ChatPaneMove {
  const drawn = chatPaneTrailDrawn(trail);
  const move = walkPicked(chatPaneTrailOffered(trail), random);
  if (move === "Placed") {
    const held = chatPaneTrailHeld(trail).placement;
    const others = chatPanePlacements.filter((placement) => placement !== held);
    return { move, placement: walkPicked(others, random) };
  }
  if (move === "Dragged") {
    const shares = walkShares[drawn.orientation].filter(
      (share) => share !== drawn.share,
    );
    return { move, share: walkPicked(shares, random) };
  }
  if (move === "Resized") {
    const heights = walkHeightsEm.filter(
      (heightEm) => heightEm !== trail.heightEm,
    );
    return { move, heightEm: walkPicked(heights, random) };
  }
  return { move };
}

export async function walkDragged(
  trail: ChatPaneTrail,
  share: number,
): Promise<void> {
  const drawn = chatPaneTrailDrawn(trail);
  const vertical = drawn.orientation === "vertical";
  const axisEm = chatPaneTrailAxisEm(trail, drawn.orientation);
  const toward = drawn.panels[0] === chatPanePanels.pages ? -1 : 1;
  const by = ((share - (drawn.share ?? 0)) / 100) * axisEm * 16;
  await edgePulled(by * toward, vertical);
}

export async function walkVisited(frame: WalkMounted): Promise<void> {
  shellRouteHeld.params = { ...atlas, session: threadMineSession };
  await frame.redrawn();
  shellRouteHeld.params = atlas;
  await frame.redrawn();
}

export async function walkResized(
  trail: ChatPaneTrail,
  frame: WalkMounted,
): Promise<WalkMounted> {
  viewportAtEm(...walkViewport(trail));
  await frame.redrawn();
  return frame;
}

export async function walkApplied(
  move: ChatPaneMove,
  trail: ChatPaneTrail,
  frame: WalkMounted,
): Promise<WalkMounted> {
  switch (move.move) {
    case "Placed":
      await panePlaced(move.placement);
      return frame;
    case "Collapsed":
      await pressed(trail.twoColumn ? "Collapse" : "Back");
      return frame;
    case "Expanded":
      await pressed("Expand chat");
      return frame;
    case "Filled":
      await chatPaneMenuChosen("Full screen");
      return frame;
    case "Restored":
      await chatPaneMenuChosen("Exit full screen");
      return frame;
    case "Narrowed":
    case "Widened":
    case "Resized":
      return walkResized(chatPaneTrailMoved(trail, move), frame);
    case "Visited":
      await walkVisited(frame);
      return frame;
    case "Reloaded":
      cleanup();
      return walkMounted(trail);
    case "Dragged":
      await walkDragged(trail, move.share);
      return frame;
  }
}

export function walkChecked(trail: ChatPaneTrail, where: string): void {
  const drawn = chatPaneTrailDrawn(trail);
  const axis = drawn.orientation === "vertical" ? "down" : "across";
  expect(frameDivided(), where).toBe(`${axis} ${drawn.panels.join(" | ")}`);
  const strip = drawn.state.presentation === "Collapsed";
  expect(chatDrawn() === null, where).toBe(strip);
  expect(
    screen.queryByRole("button", { name: "Expand chat" }) !== null,
    where,
  ).toBe(strip);
  expect(localStorage.getItem(chatPaneStoreKey), where).toBe(
    trail.hold.stored === undefined ? null : JSON.stringify(trail.hold.stored),
  );
  if (drawn.share === undefined) {
    expect(screen.queryByRole("separator"), where).toBeNull();
    return;
  }
  const before = edgeShare();
  const seen = drawn.panels[0] === chatPanePanels.pages ? 100 - before : before;
  expect(seen, where).toBeCloseTo(drawn.share, 2);
  expect(edgeText(), where).toBe(chatPaneShareText(drawn.share));
}

export async function walkReplayed(
  moves: readonly ChatPaneMove[],
  where: string,
): Promise<void> {
  let trail = chatPaneTrailStarted(walkFrame);
  let frame = await walkMounted(trail);
  walkChecked(trail, `${where}, at the start`);
  for (const [step, move] of moves.entries()) {
    frame = await walkApplied(move, trail, frame);
    trail = chatPaneTrailMoved(trail, move);
    walkChecked(
      trail,
      `${where}, step ${String(step)}: ${JSON.stringify(move)}`,
    );
  }
}

export const walkStepsMax = 300;
export const walkTimeoutMs = 120_000;

export function walkDrawn(seed: number): readonly ChatPaneMove[] {
  const random = seededRandom(seed);
  let trail = chatPaneTrailStarted(walkFrame);
  const moves: ChatPaneMove[] = [];
  for (let step = 0; step < walkStepsMax; step += 1) {
    const move = walkMove(trail, random);
    moves.push(move);
    trail = chatPaneTrailMoved(trail, move);
  }
  return moves;
}

export function walkSeeded(seed: number): void {
  shellFrameEachCase(() => {
    shellRouteHeld.params = atlas;
  });
  test.each([seed])(
    "the frame is drawn as the trail says after every move of a walk, seed %i",
    async (drawnSeed) => {
      await walkReplayed(walkDrawn(drawnSeed), `seed ${String(drawnSeed)}`);
      styleless();
    },
    walkTimeoutMs,
  );
}
