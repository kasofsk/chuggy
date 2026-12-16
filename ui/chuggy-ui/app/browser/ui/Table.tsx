import { Fragment } from "react";
import type { ReactNode } from "react";

import { useScrollSides } from "./useScrollSides.ts";

import "./ScrollSides.css";
import "./Table.css";

export interface TableColumn<Key extends string> {
  readonly key: Key;
  readonly label: string;
  readonly numeric?: boolean;
  readonly rowHeader?: boolean;
  readonly labelHidden?: boolean;
  readonly actions?: boolean;
  readonly wide?: boolean;
  readonly inline?: boolean;
  readonly headClassName?: string;
}

export interface TableRow<Key extends string> {
  readonly key: string;
  readonly cells: Readonly<Record<Key, ReactNode>>;
  readonly empty?: readonly Key[];
  readonly below?: ReactNode;
}

type TableProps<Key extends string> =
  | { readonly caption?: string; readonly children: ReactNode }
  | {
      readonly caption?: string;
      readonly stacked: {
        readonly columns: readonly TableColumn<Key>[];
        readonly rows: readonly TableRow<Key>[];
        readonly framed?: boolean;
      };
    };

function tableColumnsOrdered<Key extends string>(
  columns: readonly TableColumn<Key>[],
): readonly TableColumn<Key>[] {
  const rank = (column: TableColumn<Key>): number =>
    column.rowHeader === true ? 0 : column.actions === true ? 2 : 1;
  return [...columns].sort((one, other) => rank(one) - rank(other));
}

export function Table<Key extends string>(props: TableProps<Key>): ReactNode {
  const { scroller, more } = useScrollSides<HTMLDivElement>();
  const stacked = "stacked" in props ? props.stacked : undefined;
  const scrolls = more.start || more.end;
  return (
    <div
      ref={scroller}
      className={
        "tabular-scroll scroll-sides max-w-full overflow-x-auto" +
        (stacked === undefined ? "" : " tabular-stacking")
      }
      data-more-start={more.start ? "" : undefined}
      data-more-end={more.end ? "" : undefined}
      tabIndex={scrolls ? 0 : undefined}
      role={scrolls && props.caption !== undefined ? "region" : undefined}
      aria-label={scrolls ? props.caption : undefined}
    >
      <table
        className={
          stacked === undefined
            ? "tabular"
            : stacked.framed === true
              ? "tabular tabular-stacked tabular-framed"
              : "tabular tabular-stacked"
        }
        role={stacked === undefined ? undefined : "table"}
      >
        {props.caption === undefined ? null : (
          <caption className="visually-hidden">{props.caption}</caption>
        )}
        {"children" in props ? (
          props.children
        ) : (
          <TableStackedBody
            columns={tableColumnsOrdered(props.stacked.columns)}
            rows={props.stacked.rows}
          />
        )}
      </table>
    </div>
  );
}

function TableStackedBody<Key extends string>(props: {
  readonly columns: readonly TableColumn<Key>[];
  readonly rows: readonly TableRow<Key>[];
}): ReactNode {
  return (
    <>
      <thead role="rowgroup">
        <tr role="row">
          {props.columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              role="columnheader"
              className={tableCellClassName(column, column.headClassName)}
            >
              {tableLabelHidden(column) ? (
                <span className="visually-hidden">{column.label}</span>
              ) : (
                column.label
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {props.rows.map((row) => (
          <Fragment key={row.key}>
            <tr role="row">
              {props.columns.map((column) => (
                <TableStackedCell
                  key={column.key}
                  column={column}
                  empty={row.empty?.includes(column.key) === true}
                >
                  {row.cells[column.key]}
                </TableStackedCell>
              ))}
            </tr>
            {row.below === undefined || row.below === null ? null : (
              <tr role="row" className="tabular-below">
                <td role="cell" colSpan={props.columns.length}>
                  {row.below}
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </>
  );
}

function tableLabelHidden<Key extends string>(
  column: TableColumn<Key>,
): boolean {
  return column.labelHidden === true || column.actions === true;
}

function tableCellClassName<Key extends string>(
  column: TableColumn<Key>,
  own?: string,
): string | undefined {
  const named = [
    column.numeric === true ? "num" : undefined,
    column.actions === true ? "tabular-actions" : undefined,
    column.wide === true ? "tabular-wide" : undefined,
    column.inline === true ? "tabular-inline" : undefined,
    own,
  ].filter((name) => name !== undefined);
  return named.length === 0 ? undefined : named.join(" ");
}

function TableStackedCell<Key extends string>(props: {
  readonly column: TableColumn<Key>;
  readonly empty: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const className = tableCellClassName(props.column);
  const empty = props.empty ? "" : undefined;
  const content = (
    <>
      {tableLabelHidden(props.column) ||
      props.column.rowHeader === true ? null : (
        <span className="tabular-label" aria-hidden="true">
          {props.column.label}
        </span>
      )}
      <span className="tabular-value">{props.children}</span>
    </>
  );
  return props.column.rowHeader === true ? (
    <th scope="row" role="rowheader" className={className} data-empty={empty}>
      {content}
    </th>
  ) : (
    <td role="cell" className={className} data-empty={empty}>
      {content}
    </td>
  );
}
