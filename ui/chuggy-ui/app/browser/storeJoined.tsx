import type { ReactNode } from "react";
import { Provider } from "react-redux";

import {
  AgreementRequiredHeard,
  agreementRequiredHeard,
} from "./agreementGate.ts";
import { consoleStore } from "./store.ts";
import type { ConsoleStore } from "./store.ts";
import type { ConsoleServices } from "./storeExtra.ts";

export interface ConsoleStoreJoined {
  readonly store: ConsoleStore;
  readonly agreementRequired: () => void;
}

export function consoleStoreJoined(
  services: ConsoleServices,
): ConsoleStoreJoined {
  const agreementRequired = (): void => {
    void store.dispatch(agreementRequiredHeard());
  };
  const store: ConsoleStore = consoleStore({
    ...services,
    ports: { ...services.ports, agreementRequired },
  });
  return { store, agreementRequired };
}

export function ConsoleStoreJoinedProvider(props: {
  readonly joined: ConsoleStoreJoined;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Provider store={props.joined.store}>
      <AgreementRequiredHeard.Provider value={props.joined.agreementRequired}>
        {props.children}
      </AgreementRequiredHeard.Provider>
    </Provider>
  );
}
