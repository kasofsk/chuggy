import { combineSlices, configureStore } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";

import { agreementGate } from "./agreementGate.ts";
import {
  consoleOutdated,
  consoleOutdatedHeardFrom,
} from "./consoleOutdated.ts";
import {
  consoleWriteUnseen,
  consoleWriteUnseenHeardFrom,
} from "./consoleWriteUnseen.ts";
import { creationDraftsHeld } from "./creationDraftsHeld.ts";
import { chatPanes } from "./shell/chatPanes.ts";
import { threadSendsCarriedMade } from "./storeExtra.ts";
import type { ConsoleExtra, ConsoleServices } from "./storeExtra.ts";
import { threadSends } from "./thread/threadSends.ts";
import { ticketAttempts } from "./ticketAttempts.ts";

const consoleReducer = combineSlices(
  ticketAttempts,
  creationDraftsHeld,
  chatPanes,
  threadSends,
  consoleWriteUnseen,
  consoleOutdated,
  agreementGate,
);

export type ConsoleState = ReturnType<typeof consoleReducer>;

export function consoleStore(services: ConsoleServices) {
  const extra: ConsoleExtra = {
    ...services,
    threadSends: threadSendsCarriedMade(),
  };
  const store = configureStore({
    reducer: consoleReducer,
    middleware: (defaults) => defaults({ thunk: { extraArgument: extra } }),
    devTools: import.meta.env.DEV,
  });
  consoleWriteUnseenHeardFrom(services.client, store.dispatch);
  consoleOutdatedHeardFrom(services.client, store.dispatch);
  return store;
}

export type ConsoleStore = ReturnType<typeof consoleStore>;

export type ConsoleDispatch = ConsoleStore["dispatch"];

export const useConsoleSelector = useSelector.withTypes<ConsoleState>();

export const useConsoleDispatch = useDispatch.withTypes<ConsoleDispatch>();
