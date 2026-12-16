import { expect, test } from "vitest";

import {
  apiBearerUnrenewedReason,
  apiPortsOver,
} from "../app/core/apiPorts.ts";
import { apiSend } from "../app/core/apiRequest.ts";
import type { ApiPorts } from "../app/core/apiRequest.ts";
import type { SessionPhase } from "../app/core/sessionHolder.ts";

const installation = { method: "GET", path: "/api/v1/installation" } as const;
const refused = "refuse: session-refused";

interface Held {
  readonly ports: ApiPorts;
  readonly asked: string[];
  readonly sent: (string | undefined)[];
  readonly waits: { ms: number; signal: AbortSignal | undefined }[];
}

function answer(status: number, headers: Record<string, string> = {}) {
  return new Response("{}", { status, headers });
}

interface Session {
  readonly phase?: SessionPhase;
  readonly bearer?: string | undefined;
  readonly phaseUnrenewed?: SessionPhase;
}

function held(
  renews: boolean,
  answers: readonly Response[],
  session: Session = {},
): Held {
  const asked: string[] = [];
  const sent: Held["sent"] = [];
  const waits: Held["waits"] = [];
  let bearer = "bearer" in session ? session.bearer : "first";
  let phase = session.phase ?? "SignedIn";
  const ports = apiPortsOver(
    {
      bearer: () => {
        asked.push("bearer");
        if (bearer === undefined) phase = session.phaseUnrenewed ?? phase;
        return Promise.resolve(bearer);
      },
      refresh: () => {
        asked.push("refresh");
        if (renews) bearer = "second";
        else phase = session.phaseUnrenewed ?? phase;
        return Promise.resolve(renews);
      },
      snapshot: () => ({ phase, reason: undefined, configuration: undefined }),
      signOut: async (scope) => {
        asked.push(`signOut: ${scope ?? "Issuer"}`);
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });
        asked.push("signedOut");
      },
      refuse: (reason) => {
        asked.push(
          `refuse: ${typeof reason === "string" ? reason : reason.id}`,
        );
      },
    },
    (_url, init) => {
      sent.push(init.headers["authorization"]);
      return Promise.resolve(answers[sent.length - 1] ?? answer(500));
    },
    (ms, signal) => {
      waits.push({ ms, signal });
      return Promise.resolve();
    },
  );
  return { ports, asked, sent, waits };
}

test("a request carries the bearer the holder gives, and nothing more is asked of it", async () => {
  const over = held(true, [answer(200)]);

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Ok");
  expect(over.sent).toEqual(["Bearer first"]);
  expect(over.asked).toEqual(["bearer"]);
});

test("a refused bearer is renewed and the request sent again under the new one", async () => {
  const over = held(true, [answer(401), answer(200)]);

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Ok");
  expect(over.sent).toEqual(["Bearer first", "Bearer second"]);
  expect(over.asked).toEqual(["bearer", "refresh", "bearer"]);
});

test("a session the issuer will not renew is forgotten, then said to be, and is not sent again", async () => {
  const over = held(false, [answer(401), answer(200)]);

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Unauthenticated");
  expect(over.sent).toEqual(["Bearer first"]);
  expect(over.asked).toEqual([
    "bearer",
    "refresh",
    "signOut: Console",
    "signedOut",
    refused,
  ]);
});

test("a session its holder ended while renewing is not signed out or spoken for again", async () => {
  const over = held(false, [answer(401), answer(200)], {
    phaseUnrenewed: "SignedOut",
  });

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Unauthenticated");
  expect(over.sent).toEqual(["Bearer first"]);
  expect(over.asked).toEqual(["bearer", "refresh"]);
});

test("a request under a session with no bearer to send is not sent", async () => {
  const over = held(true, [answer(200)], { bearer: undefined });

  const result = await apiSend(over.ports, installation);

  expect(result).toEqual({
    outcome: "Unreachable",
    reason: apiBearerUnrenewedReason,
  });
  expect(over.sent).toEqual([]);
  expect(over.asked).toEqual(["bearer"]);
});

test("a request whose session ended while its bearer was asked for is not sent", async () => {
  const over = held(true, [answer(200)], {
    bearer: undefined,
    phaseUnrenewed: "SignedOut",
  });

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Unreachable");
  expect(over.sent).toEqual([]);
  expect(over.asked).toEqual(["bearer"]);
});

test("a request with no session goes out with no bearer", async () => {
  const over = held(true, [answer(200)], {
    phase: "SignedOut",
    bearer: undefined,
  });

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Ok");
  expect(over.sent).toEqual([undefined]);
});

test("a fresh bearer the API refuses too ends the session the same way", async () => {
  const over = held(true, [answer(401), answer(401)]);

  const result = await apiSend(over.ports, installation);

  expect(result.outcome).toBe("Unauthenticated");
  expect(over.sent).toEqual(["Bearer first", "Bearer second"]);
  expect(over.asked).toEqual([
    "bearer",
    "refresh",
    "bearer",
    "signOut: Console",
    "signedOut",
    refused,
  ]);
});

test("a wait the API names is the timer handed in, under the caller's signal", async () => {
  const caller = new AbortController();
  const over = held(true, [answer(503, { "retry-after": "2" }), answer(200)]);

  const result = await apiSend(over.ports, {
    ...installation,
    signal: caller.signal,
  });

  expect(result.outcome).toBe("Ok");
  expect(over.waits).toHaveLength(1);
  expect(over.waits[0]?.ms).toBe(2_000);
  expect(over.waits[0]?.signal).toBe(caller.signal);
});
