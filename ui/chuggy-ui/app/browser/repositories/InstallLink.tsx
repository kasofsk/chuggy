import { useState } from "react";
import type { ReactNode } from "react";

import type { ForgeAppName } from "../../../../../src/contract/rosters.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";
import {
  forgeInstallBegin,
  forgeInstallLabel,
  forgeInstallOffered,
  forgeInstallState,
  forgeInstallUrl,
} from "../../core/forgeInstallation.ts";
import { forgeAppsQuery } from "../../core/tenantQueries.ts";
import { usePanelState } from "../api.ts";
import { drawBytes, transientStore } from "../ports.ts";
import { buttonLookClassName } from "../ui/Button.tsx";
import type { ButtonVariant } from "../ui/Button.tsx";

export function InstallLink(props: {
  readonly tenant: string;
  readonly returnPath: string;
  readonly app: ForgeAppName;
  readonly label?: Copy;
  readonly variant?: ButtonVariant;
}): ReactNode {
  const text = useCopyText();
  const tenant = props.tenant;
  const state = usePanelState(forgeAppsQuery(tenant));
  const [installState] = useState(() => forgeInstallState(drawBytes));
  const held =
    state.state === "Ready"
      ? forgeInstallOffered(state.value, props.app)
      : undefined;
  if (held === undefined) return null;
  return (
    <a
      href={forgeInstallUrl(held.installUrl, installState)}
      className={buttonLookClassName({ size: "sm", variant: props.variant })}
      onClick={() => {
        forgeInstallBegin(transientStore, {
          state: installState,
          tenant,
          returnPath: props.returnPath,
          installs: [props.app],
        });
      }}
    >
      {text(props.label ?? forgeInstallLabel(props.app))}
    </a>
  );
}
