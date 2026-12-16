/**
 * A console query's key carries the type of what is held under it, and the
 * cache's own reads and writes take their type from it: a key read or written
 * at another type does not compile. The typecheck over this file is what
 * asserts it: each misuse is a type refused beside a use that is accepted, so
 * a check that refused everything would fail rather than pass.
 */

import { QueryClient } from "@tanstack/react-query";
import { expect, expectTypeOf, test } from "vitest";

import type { PartitionIdentity } from "../../../src/contract/http.ts";
import type { TicketResponse } from "../../../src/contract/responses.ts";
import { consoleListQuery } from "../app/core/consoleQuery.ts";
import type { InboxRows } from "../app/core/inboxList.ts";
import { projectAbilitiesQuery } from "../app/core/projectQueries.ts";
import { inboxQuery, ticketQuery } from "../app/core/ticketQueries.ts";

const atlas = { tenant: "acme", project: "atlas" };

test("a resource's key is read and written at its own type and no other", () => {
  const client = new QueryClient();
  const key = ticketQuery(atlas, 3).queryKey;
  const held = client.getQueryData(key);
  expectTypeOf(held).toEqualTypeOf<TicketResponse | undefined>();
  expectTypeOf(held).not.toExtend<string | undefined>();
  type Written = Parameters<typeof client.setQueryData<unknown, typeof key>>[1];
  expectTypeOf<TicketResponse>().toExtend<Written>();
  expectTypeOf<"not a ticket">().not.toExtend<Written>();
});

test("a list's key is read and written at its entry's type and no other", () => {
  const client = new QueryClient();
  const key = inboxQuery(atlas).queryKey;
  expectTypeOf(client.getQueryData(key)).toEqualTypeOf<InboxRows | undefined>();
  type Written = Parameters<typeof client.setQueryData<unknown, typeof key>>[1];
  expectTypeOf<InboxRows>().toExtend<Written>();
  expectTypeOf<number>().not.toExtend<Written>();
});

test("a list read is made only from a list carrying its refresh", () => {
  const list = inboxQuery(atlas).list;
  const read = () => Promise.resolve({ outcome: "Absent" as const });
  expect(consoleListQuery(list, read).queryKey).toBe(list.key);
  type Listed = Parameters<typeof consoleListQuery<InboxRows>>[0];
  expectTypeOf(list).toExtend<Listed>();
  expectTypeOf<Omit<typeof list, "refresh">>().not.toExtend<Listed>();
});

test("a read no frame names cannot be asked to be kept", () => {
  expectTypeOf(projectAbilitiesQuery).parameters.toEqualTypeOf<
    [PartitionIdentity]
  >();
  expect(projectAbilitiesQuery(atlas).kept).toBe("Read");
});
