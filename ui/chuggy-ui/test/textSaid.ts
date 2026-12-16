export function textSaid(element: Element): string {
  const said = element.cloneNode(true) as Element;
  for (const hidden of said.querySelectorAll('[aria-hidden="true"]'))
    hidden.remove();
  return said.textContent;
}
