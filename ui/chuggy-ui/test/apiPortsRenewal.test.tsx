import { renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ReactNode } from "react";

import { useApiPorts } from "../app/browser/api.ts";
import { SessionProvider } from "../app/browser/session.tsx";
import {
  FetchJsonError,
  createSessionHolder,
  sessionEndedReason,
  sessionRefreshTokenKey,
} from "../app/core/sessionHolder.ts";
import type { SessionHolder } from "../app/core/sessionHolder.ts";
import { sessionHarness } from "./sessionHolderHarness.ts";
import type { SessionHarness } from "./sessionHolderHarness.ts";

async function signedIn(
  renews: boolean,
  failure: Error = new Error("the issuer answered nothing usable"),
): Promise<SessionHolder> {
  const held: SessionHarness = sessionHarness();
  held.persistent.held.set(sessionRefreshTokenKey, "renew");
  const holder = createSessionHolder(held.ports);
  await holder.load();
  if (!renews)
    held.answer = () => {
      throw failure;
    };
  return holder;
}

function portsOf(holder: SessionHolder) {
  const wrapper = (props: { readonly children: ReactNode }): ReactNode => (
    <SessionProvider holder={holder}>{props.children}</SessionProvider>
  );
  return renderHook(() => useApiPorts(), { wrapper }).result.current;
}

test("a token the issuer replaces renews, and the session is left standing", async () => {
  const holder = await signedIn(true);

  expect(await portsOf(holder).renew?.()).toBe(true);
  expect(holder.snapshot().phase).toBe("SignedIn");
  expect(holder.snapshot().reason).toBeUndefined();
});

test("a session no fresh token could be had for is signed out and said to be", async () => {
  const holder = await signedIn(false);

  expect(await portsOf(holder).renew?.()).toBe(false);
  expect(holder.snapshot().phase).toBe("SignedOut");
  expect(holder.snapshot().reason).toEqual({ id: "session-refused" });
});

test("a session the issuer refuses to renew is ended in the holder's words, not the API's", async () => {
  const holder = await signedIn(
    false,
    new FetchJsonError({ fault: "Status", status: 400 }, "answered 400"),
  );

  expect(await portsOf(holder).renew?.()).toBe(false);
  expect(holder.snapshot()).toMatchObject({
    phase: "SignedOut",
    reason: sessionEndedReason,
  });
});

test("a fresh token the API refuses too ends the session", async () => {
  const holder = await signedIn(true);

  await portsOf(holder).refused?.();

  expect(holder.snapshot().phase).toBe("SignedOut");
  expect(holder.snapshot().reason).toEqual({ id: "session-refused" });
});
