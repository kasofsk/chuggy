import { useCallback, useState } from "react";
import type { ReactNode } from "react";

import { copyLocale } from "../copy/catalog.ts";
import { CopyProvider } from "../copy/CopyProvider.tsx";
import { copyWordingsOf } from "../copy/copyWordings.ts";
import type { CopyVernaculars } from "../copy/copyWordings.ts";
import { copyVernaculars } from "../copy/generated/vernaculars.ts";
import type { KeyValuePort } from "../core/sessionHolder.ts";

export const wordingStoreKey = "chuggy-wording";

export function wordingRead(
  store: KeyValuePort,
  wordings: readonly string[],
): string {
  const held = store.read(wordingStoreKey);
  return wordings.find((candidate) => candidate === held) ?? copyLocale;
}

export function wordingWrite(store: KeyValuePort, wording: string): void {
  if (wording === copyLocale) store.remove(wordingStoreKey);
  else store.write(wordingStoreKey, wording);
}

export function wordingApply(root: HTMLElement, wording: string): void {
  root.setAttribute("lang", wording);
}

export function WordingProvider(props: {
  readonly children: ReactNode;
  readonly store: KeyValuePort;
  readonly root: HTMLElement;
  readonly vernaculars?: CopyVernaculars;
}): ReactNode {
  const { store, root } = props;
  const vernaculars = props.vernaculars ?? copyVernaculars;
  const [wording] = useState(() =>
    wordingRead(store, copyWordingsOf(vernaculars)),
  );
  const chosen = useCallback(
    (picked: string) => {
      wordingApply(root, picked);
      wordingWrite(store, picked);
    },
    [store, root],
  );
  return (
    <CopyProvider
      wording={wording}
      onWording={chosen}
      vernaculars={vernaculars}
    >
      {props.children}
    </CopyProvider>
  );
}
