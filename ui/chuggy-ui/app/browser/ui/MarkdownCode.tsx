import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { CopyButton } from "./CopyButton.tsx";
import { useMarkdownHeld } from "./markdownHeld.ts";
import { markdownSyntaxLanguage } from "./markdownSyntax.ts";
import type {
  MarkdownSyntaxNode,
  MarkdownSyntaxReading,
  MarkdownSyntaxSeat,
} from "./markdownSyntax.ts";
import type { MarkdownNodeOf } from "./markdownTree.ts";

export const markdownCodeLanguageCharsMax = 24;

function MarkdownSyntaxRuns(props: {
  readonly nodes: readonly MarkdownSyntaxNode[];
}): ReactNode {
  return props.nodes.map((node, at) =>
    typeof node === "string" ? (
      node
    ) : (
      <span key={at} className={node.scope === "" ? undefined : node.scope}>
        <MarkdownSyntaxRuns nodes={node.children} />
      </span>
    ),
  );
}

function useMarkdownCodeReading(
  code: MarkdownNodeOf<"code">,
): MarkdownSyntaxReading | undefined {
  const desk = useMarkdownHeld().syntax;
  const language = markdownSyntaxLanguage(code.lang ?? "");
  const value = code.value;
  const [reading, setReading] = useState<MarkdownSyntaxReading>();
  const seat = useRef<MarkdownSyntaxSeat>(undefined);
  useEffect(() => {
    const taken = desk?.seat(setReading);
    seat.current = taken;
    return () => {
      seat.current = undefined;
      taken?.leave();
    };
  }, [desk]);
  useEffect(() => {
    if (language !== undefined) seat.current?.ask(value, language);
  }, [desk, language, value]);
  if (reading === undefined || reading.language !== language) return undefined;
  return value.startsWith(reading.code) ? reading : undefined;
}

export function MarkdownCode(props: {
  readonly code: MarkdownNodeOf<"code">;
  readonly className: string | undefined;
}): ReactNode {
  const text = useCopyText();
  const language = (props.code.lang ?? "").slice(
    0,
    markdownCodeLanguageCharsMax,
  );
  const reading = useMarkdownCodeReading(props.code);
  const runs = useMemo(
    () =>
      reading === undefined ? undefined : (
        <MarkdownSyntaxRuns nodes={reading.runs} />
      ),
    [reading],
  );
  return (
    <div className="run-report-code">
      <div className="run-report-code-bar">
        <span className="run-report-code-language">{language}</span>
        <CopyButton
          text={props.code.value}
          label={text({ id: "ui-copy-code" })}
          worded
        />
      </div>
      <pre>
        <code className={props.className}>
          {runs}
          {props.code.value.slice(reading?.code.length ?? 0)}
        </code>
      </pre>
    </div>
  );
}
