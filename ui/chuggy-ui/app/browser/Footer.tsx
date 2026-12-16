import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";

export function Footer(): ReactNode {
  const text = useCopyText();
  return (
    <footer className="text-xs text-ink-3">
      {text({ id: "shell-footer" })}
    </footer>
  );
}
