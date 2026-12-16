export const ticketReferenceDigitsMax = 16;

const ticketReferenceSource = `\\[\\[\\s*ticket\\s*:\\s*([1-9]\\d{0,${String(ticketReferenceDigitsMax - 1)}})\\s*\\]\\]`;

function ticketReferenceMatcher(): RegExp {
  return new RegExp(ticketReferenceSource, "giu");
}

export type TicketReferenceSegment =
  | { readonly kind: "Text"; readonly text: string }
  | { readonly kind: "Ticket"; readonly ticket: number };

export function ticketReferenceSerialize(ticket: number): string {
  return `[[ticket:${String(ticket)}]]`;
}

export function ticketReferenceNames(text: string): boolean {
  for (const match of text.matchAll(ticketReferenceMatcher()))
    if (ticketReferenceNumbered(match[1]) !== undefined) return true;
  return false;
}

function ticketReferenceNumbered(
  digits: string | undefined,
): number | undefined {
  if (digits === undefined) return undefined;
  const ticket = Number(digits);
  return Number.isSafeInteger(ticket) ? ticket : undefined;
}

export function ticketReferenceSplit(
  text: string,
): readonly TicketReferenceSegment[] {
  const segments: TicketReferenceSegment[] = [];
  let consumed = 0;
  for (const match of text.matchAll(ticketReferenceMatcher())) {
    const ticket = ticketReferenceNumbered(match[1]);
    if (ticket === undefined) continue;
    if (match.index > consumed)
      segments.push({ kind: "Text", text: text.slice(consumed, match.index) });
    segments.push({ kind: "Ticket", ticket });
    consumed = match.index + match[0].length;
  }
  if (consumed < text.length)
    segments.push({ kind: "Text", text: text.slice(consumed) });
  return segments;
}

export const ticketReferenceInstruction = `Name a ticket as ${ticketReferenceSerialize(15)} — the double brackets, the word ticket, and the number — wherever you mean ticket 15, including in a sentence and in a list. The console draws that as the ticket's number, title and phase, and as a link its reader can follow; a bare number or a "#15" draws as the characters you typed. Name a ticket you have not filed or read this way too: a reference to a ticket that has since gone draws as the number alone, which is what your owner should see.`;
