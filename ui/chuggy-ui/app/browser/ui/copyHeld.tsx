import { createContext, useContext } from "react";
import type { ReactNode } from "react";

export type CopyWrite = (text: string) => Promise<boolean>;

const copyContext = createContext<CopyWrite | undefined>(undefined);

export function CopyProvider(props: {
  readonly write: CopyWrite;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <copyContext.Provider value={props.write}>
      {props.children}
    </copyContext.Provider>
  );
}

export function useCopyHeld(): CopyWrite | undefined {
  return useContext(copyContext);
}
