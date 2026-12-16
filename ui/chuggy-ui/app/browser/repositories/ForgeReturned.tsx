import { useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  forgeReturnStatusLabel,
  forgeReturnTake,
} from "../../core/forgeReturn.ts";
import type {
  ForgeReturnStanding,
  ForgeReturnWord,
} from "../../core/forgeReturn.ts";
import { transientStore } from "../ports.ts";
import { Notice } from "../ui/Notice.tsx";
import type { NoticeTone } from "../ui/Notice.tsx";

function forgeReturnedTone(standing: ForgeReturnStanding): NoticeTone {
  switch (standing) {
    case "Failed":
      return "danger";
    case "Unfinished":
    case "Uninstalled":
      return "parked";
  }
}

export function useForgeReturned(tenant: string): ForgeReturnWord | undefined {
  const [returned] = useState(() => forgeReturnTake(transientStore, tenant));
  return returned;
}

export function ForgeReturned(props: {
  readonly word: ForgeReturnWord | undefined;
}): ReactNode {
  const text = useCopyText();
  const word = props.word;
  if (word === undefined) return null;
  return (
    <Notice
      tone={forgeReturnedTone(word.standing)}
      inline
      detail={text(forgeReturnStatusLabel(word.status))}
    />
  );
}
