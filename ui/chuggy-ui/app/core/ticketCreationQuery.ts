export interface TicketCreationQuery {
  readonly from?: number;
  readonly draft?: number;
  readonly epic?: number;
}

function ticketCreationNumberOf(value: unknown): number | undefined {
  const read =
    typeof value === "string" && /^[0-9]+$/u.test(value)
      ? Number(value)
      : value;
  return typeof read === "number" && Number.isSafeInteger(read) && read > 0
    ? read
    : undefined;
}

export function ticketCreationQueryOf(
  search: Readonly<Record<string, unknown>>,
): TicketCreationQuery {
  const draft = ticketCreationNumberOf(search["draft"]);
  if (draft !== undefined) return { draft };
  const from = ticketCreationNumberOf(search["from"]);
  if (from !== undefined) return { from };
  const epic = ticketCreationNumberOf(search["epic"]);
  return epic === undefined ? {} : { epic };
}
