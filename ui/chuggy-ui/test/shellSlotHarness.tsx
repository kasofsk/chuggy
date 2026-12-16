import type { ReactNode } from "react";

import { ShellSlots, useShellSlotHolder } from "../app/browser/shell/slots.tsx";

export { styleless } from "./styleless.ts";

function ShellSlotSinks(): ReactNode {
  const holdTopBar = useShellSlotHolder("topBar");
  const holdDetails = useShellSlotHolder("details");
  return (
    <>
      <div ref={holdTopBar} />
      <div ref={holdDetails} />
    </>
  );
}

export function ShellSlotHarness(props: {
  readonly children: ReactNode;
}): ReactNode {
  return (
    <ShellSlots>
      <ShellSlotSinks />
      {props.children}
    </ShellSlots>
  );
}
