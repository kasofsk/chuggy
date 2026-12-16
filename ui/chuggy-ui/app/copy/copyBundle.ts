import { FluentBundle, FluentResource } from "@fluent/bundle";

import type { Copy, CopyArgument, CopyText } from "../core/copy.ts";

export function copyBundleOf(
  locale: string,
  base: readonly string[],
  layer: readonly string[] = [],
): FluentBundle {
  return copyCatalogAdded(
    new FluentBundle(locale, { useIsolating: false }),
    base,
    layer,
  );
}

export function copyCatalogAdded(
  bundle: FluentBundle,
  base: readonly string[],
  layer: readonly string[] = [],
): FluentBundle {
  for (const source of base) copyResourceAdded(bundle, source, false);
  for (const source of layer) copyResourceAdded(bundle, source, true);
  return bundle;
}

function copyResourceAdded(
  bundle: FluentBundle,
  source: string,
  allowOverrides: boolean,
): void {
  const errors = bundle.addResource(new FluentResource(source), {
    allowOverrides,
  });
  if (errors.length > 0)
    throw new Error(
      `the copy catalog does not load: ${errors.map(String).join("; ")}`,
    );
}

export function copyArgumentsOf(
  copy: Copy,
  text: CopyText,
): Record<string, string | number> | null {
  if (!("args" in copy)) return null;
  const args: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(
    copy.args as Readonly<Record<string, CopyArgument>>,
  ))
    args[name] = typeof value === "object" ? text(value as Copy) : value;
  return args;
}

export function copyTextOf(bundle: FluentBundle): CopyText {
  const text = (copy: Copy): string => {
    const pattern = bundle.getMessage(copy.id)?.value;
    if (pattern === undefined || pattern === null)
      throw new Error(`the copy catalog has no message ${copy.id}`);
    const errors: Error[] = [];
    const formatted = bundle.formatPattern(
      pattern,
      copyArgumentsOf(copy, text),
      errors,
    );
    if (errors.length > 0)
      throw new Error(
        `the copy catalog cannot format ${copy.id}: ${errors.map(String).join("; ")}`,
      );
    return formatted;
  };
  return text;
}
