import { createSlice } from "@reduxjs/toolkit";
import type { Dispatch } from "@reduxjs/toolkit";
import type { QueryClient } from "@tanstack/react-query";

import { consoleOutdatedRead } from "../core/consoleOutdated.ts";

export const consoleOutdated = createSlice({
  name: "consoleOutdated",
  initialState: false,
  reducers: {
    consoleOutdatedHeard: () => true,
  },
  selectors: {
    consoleOutdatedOf: (outdated) => outdated,
  },
});

export const { consoleOutdatedHeard } = consoleOutdated.actions;

export const { consoleOutdatedOf } = consoleOutdated.selectors;

export function consoleOutdatedHeardFrom(
  client: QueryClient,
  dispatch: Dispatch,
): void {
  client.getQueryCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      event.action.type === "error" &&
      consoleOutdatedRead(event.action.error)
    )
      dispatch(consoleOutdatedHeard());
  });
}
