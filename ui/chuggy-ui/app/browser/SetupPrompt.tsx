import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";
import {
  claudeCodeLine,
  claudeCodeLineAbout,
  claudeCodeLineCopy,
} from "../core/claudeCodeLine.ts";
import { currentOrigin } from "./ports.ts";
import { CopyBox } from "./ui/CopyBox.tsx";

export function SetupPrompt(props: { readonly folded: boolean }): ReactNode {
  const text = useCopyText();
  return (
    <CopyBox
      about={text(claudeCodeLineAbout)}
      text={claudeCodeLine(currentOrigin())}
      copyLabel={text(claudeCodeLineCopy)}
      breaks="words"
      folded={props.folded}
      labelled
    />
  );
}
