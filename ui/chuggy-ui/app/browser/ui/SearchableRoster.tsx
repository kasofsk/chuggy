import { useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { rosterSearchFilter } from "../../core/rosterSearch.ts";
import { EmptyState } from "./EmptyState.tsx";
import { Input } from "./Input.tsx";

export function SearchableRoster<Row>(props: {
  readonly label: string;
  readonly rows: readonly Row[];
  readonly textOf: (row: Row) => string;
  readonly keyOf: (row: Row) => string;
  readonly renderRow: (row: Row) => ReactNode;
}): ReactNode {
  const text = useCopyText();
  const [query, setQuery] = useState("");
  const kept = rosterSearchFilter(props.rows, query, props.textOf);
  return (
    <div className="grid min-h-0 shrink grid-rows-[auto_minmax(0,1fr)] gap-2">
      <Input
        label={props.label}
        placeholder={props.label}
        value={query}
        onChange={setQuery}
        autoFocus
      />
      {kept.length === 0 && props.rows.length > 0 ? (
        <EmptyState variant="inline" label={text({ id: "ui-no-match" })} />
      ) : (
        <ul className="-m-1 grid content-start gap-1 overflow-y-auto p-1">
          {kept.map((row) => (
            <li key={props.keyOf(row)}>{props.renderRow(row)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
