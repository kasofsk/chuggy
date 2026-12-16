export function themeColorFollow(
  document: Document,
  scheme: MediaQueryList,
): () => void {
  const view = document.defaultView;
  if (view === null)
    throw new Error("the document has no window to read its style in");
  const follow = (): void => {
    const page = view.getComputedStyle(document.body).backgroundColor;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
      meta.setAttribute("content", page);
  };
  follow();
  scheme.addEventListener("change", follow);
  const observer = new view.MutationObserver(follow);
  observer.observe(document.documentElement, { attributes: true });
  return () => {
    scheme.removeEventListener("change", follow);
    observer.disconnect();
  };
}
