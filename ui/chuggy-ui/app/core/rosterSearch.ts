function rosterSearchTerms(query: string): readonly string[] {
  const trimmed = query.trim().toLowerCase();
  return trimmed === "" ? [] : trimmed.split(/\s+/u);
}

export function rosterSearchMatches(query: string, text: string): boolean {
  const drawn = text.toLowerCase();
  return rosterSearchTerms(query).every((term) => drawn.includes(term));
}

export function rosterSearchFilter<Row>(
  rows: readonly Row[],
  query: string,
  textOf: (row: Row) => string,
): readonly Row[] {
  return rows.filter((row) => rosterSearchMatches(query, textOf(row)));
}
