import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";

import { useApiPorts } from "../app/browser/api.ts";
import { consoleWriteUnseenHeardFrom } from "../app/browser/consoleWriteUnseen.ts";
import { consoleStore } from "../app/browser/store.ts";
import type { ConsoleStore } from "../app/browser/store.ts";

export function ConsoleStoreProvided(props: {
  readonly store?: ConsoleStore | undefined;
  readonly children: ReactNode;
}): ReactNode {
  const ports = useApiPorts();
  const client = useQueryClient();
  const [store] = useState(
    () => props.store ?? consoleStore({ ports, client }),
  );
  useEffect(() => {
    consoleWriteUnseenHeardFrom(client, store.dispatch);
  }, [client, store]);
  return <Provider store={store}>{props.children}</Provider>;
}
