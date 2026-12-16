import { textCodePointsCount, textWellFormed } from "./http.ts";

export interface RepositoryDeclarationFile {
  readonly path: string;
  readonly kind: "File" | "Symlink";
  readonly content: string;
}

export const repositoryDeclarationRoot = ".chug/";

export interface RepositoryDeclarationEntry {
  readonly path: string;
  readonly directory: boolean;
}

export type RepositoryDeclarationListing =
  | {
      readonly listed: "Entries";
      readonly entries: readonly RepositoryDeclarationEntry[];
    }
  | { readonly listed: "Overflowed" }
  | { readonly listed: "Unlisted" };

export const repositoryDeclarationsMax = 100;
export const repositoryDeclarationPathCharsMax = 256;
export const repositoryDeclarationFileCharsMax = 65_536;

export function isRepositoryDeclarationPath(
  root: string,
  path: string,
): boolean {
  const file = path.slice(root.length);
  return (
    path.startsWith(root) &&
    textCodePointsCount(path) <= repositoryDeclarationPathCharsMax &&
    textWellFormed(path) &&
    !path.includes("\\") &&
    !path.includes("\0") &&
    file.endsWith(".json") &&
    file.length > ".json".length &&
    !file.includes("/")
  );
}

export type RepositoryDeclarationContentFault =
  "SymlinkRefused" | "ContentTooLarge" | "DocumentUnreadable";

export type RepositoryDeclarationContent =
  | { readonly content: "Document"; readonly document: unknown }
  | {
      readonly content: "Refused";
      readonly fault: RepositoryDeclarationContentFault;
    };

export function repositoryDeclarationContent(
  file: RepositoryDeclarationFile,
): RepositoryDeclarationContent {
  if (file.kind === "Symlink")
    return { content: "Refused", fault: "SymlinkRefused" };
  if (textCodePointsCount(file.content) > repositoryDeclarationFileCharsMax)
    return { content: "Refused", fault: "ContentTooLarge" };
  try {
    return { content: "Document", document: JSON.parse(file.content) };
  } catch {
    return { content: "Refused", fault: "DocumentUnreadable" };
  }
}
