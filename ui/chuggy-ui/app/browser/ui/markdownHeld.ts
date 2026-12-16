import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
} from "react";
import type { ReactNode } from "react";

import type { MarkdownClock } from "./markdownReading.ts";
import { markdownSyntaxDesk } from "./markdownSyntax.ts";
import type {
  MarkdownSyntaxDesk,
  MarkdownSyntaxOpen,
} from "./markdownSyntax.ts";

export interface MarkdownHeld {
  readonly clock: MarkdownClock | undefined;
  readonly syntax: MarkdownSyntaxDesk | undefined;
}

const markdownHeldNothing: MarkdownHeld = {
  clock: undefined,
  syntax: undefined,
};

const markdownContext = createContext<MarkdownHeld>(markdownHeldNothing);

export function MarkdownProvider(props: {
  readonly clock: MarkdownClock;
  readonly syntax: MarkdownSyntaxOpen;
  readonly children: ReactNode;
}): ReactNode {
  const [held] = useState<MarkdownHeld>(() => ({
    clock: props.clock,
    syntax: markdownSyntaxDesk(props.syntax, props.clock),
  }));
  const desk = held.syntax;
  useEffect(
    () => () => {
      desk?.end();
    },
    [desk],
  );
  return createElement(
    markdownContext.Provider,
    { value: held },
    props.children,
  );
}

export function useMarkdownHeld(): MarkdownHeld {
  return useContext(markdownContext);
}
