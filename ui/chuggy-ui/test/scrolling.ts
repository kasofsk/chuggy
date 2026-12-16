export function elementScrollToStubbed(): void {
  (Element.prototype as unknown as { scrollTo: () => void }).scrollTo = () =>
    undefined;
}
