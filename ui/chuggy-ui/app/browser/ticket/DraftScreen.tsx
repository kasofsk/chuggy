import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { PanelUnready } from "../DataPanel.tsx";
import { useProjectAbilityRead, ViewOnlyNotice } from "../projectAbilities.tsx";
import { ScreenTitle, TopBarSlot } from "../shell/slots.tsx";
import { Panel } from "../ui/Panel.tsx";

export function DraftScreen(props: {
  readonly partition: PartitionIdentity;
  readonly heading: ReactNode;
  readonly named?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const read = useProjectAbilityRead(props.partition, "mutate");
  const text = useCopyText();
  return (
    <>
      {props.named === true ? (
        <ScreenTitle>{props.heading}</ScreenTitle>
      ) : (
        <TopBarSlot>
          <h1 className="text-md font-strong text-ink-1 truncate">
            {props.heading}
          </h1>
        </TopBarSlot>
      )}
      {read === "Asked" ? (
        props.children
      ) : (
        <Panel title={text({ id: "ticket-authoring-draft" })}>
          {read === "Refused" ? (
            <ViewOnlyNotice />
          ) : (
            <PanelUnready state={{ state: "Pending" }} />
          )}
        </Panel>
      )}
    </>
  );
}
