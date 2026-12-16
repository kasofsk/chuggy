import assert from "node:assert/strict";

import type { callerApp } from "./callerAppFixture.ts";

export async function ticketReadRefusesWhatTheTicketDoes(
  opened: (read: string[]) => ReturnType<typeof callerApp>,
  suffix: string,
): Promise<void> {
  const authorized = { authorization: "Bearer valid" };
  for (const named of ["seven", "0", "-1", "7.5"]) {
    const read: string[] = [];
    await using app = opened(read);
    const ticketUrl = `/api/v1/tenants/acme/projects/atlas/tickets/${named}`;
    const own = await app.inject({ url: ticketUrl, headers: authorized });
    const found = await app.inject({
      url: `${ticketUrl}/${suffix}`,
      headers: authorized,
    });
    assert.ok(found.statusCode >= 400 && found.statusCode < 500, named);
    assert.equal(found.statusCode, own.statusCode, named);
    assert.deepEqual(found.json(), own.json(), named);
    assert.deepEqual(read, [], named);
  }
}
