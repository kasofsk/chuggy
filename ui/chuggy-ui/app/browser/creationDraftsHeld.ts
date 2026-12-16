import { createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";

import {
  creationDraftHeldOf,
  creationDraftsHeldWith,
} from "../core/ticketCreationRun.ts";
import type {
  CreationDraftHeld,
  CreationDraftsHeld,
} from "../core/ticketCreationRun.ts";

const creationDraftsHeldEmpty: CreationDraftsHeld = {};

export const creationDraftsHeld = createSlice({
  name: "creationDraftsHeld",
  initialState: creationDraftsHeldEmpty,
  reducers: {
    creationDraftKeptAt: (
      helds,
      action: PayloadAction<{
        readonly storeKey: string;
        readonly held: CreationDraftHeld | undefined;
      }>,
    ) =>
      creationDraftsHeldWith(
        helds,
        action.payload.storeKey,
        action.payload.held,
      ),
  },
  selectors: {
    creationDraftHeldAt: (helds, storeKey: string) =>
      creationDraftHeldOf(helds, storeKey),
  },
});

export const { creationDraftKeptAt } = creationDraftsHeld.actions;

export const { creationDraftHeldAt } = creationDraftsHeld.selectors;
