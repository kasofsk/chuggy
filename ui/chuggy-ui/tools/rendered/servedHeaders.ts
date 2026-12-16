import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const servedHeadersConfigurationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../images/chuggy-ui/nginx.conf",
);

export type ServedHeaderList = readonly (readonly [string, string])[];

export interface ServedHeaders {
  readonly server: ServedHeaderList;
  readonly locations: ReadonlyMap<string, ServedHeaderList>;
}

const addHeader = /^add_header\s+(\S+)\s+"([^"]*)"(?:\s+always)?$/u;
const exactLocation = /^location\s+=\s+(\S+)$/u;

function servedHeadersTokens(text: string): readonly string[] {
  const tokens: string[] = [];
  let statement = "";
  let quoted = false;
  let comment = false;
  for (const character of text) {
    if (comment) comment = character !== "\n";
    else if (quoted) {
      statement += character;
      quoted = character !== '"';
    } else if (character === "#") comment = true;
    else if (character === '"') {
      statement += character;
      quoted = true;
    } else if ("{};".includes(character)) {
      const said = statement.trim().replace(/\s+/gu, " ");
      if (said !== "") tokens.push(said);
      tokens.push(character);
      statement = "";
    } else statement += character;
  }
  return tokens;
}

export function servedHeadersParse(text: string): ServedHeaders {
  const server: (readonly [string, string])[] = [];
  const locations = new Map<string, (readonly [string, string])[]>();
  const opened: string[] = [];
  let pending = "";
  for (const token of servedHeadersTokens(text)) {
    if (token === "{") {
      opened.push(pending);
      pending = "";
    } else if (token === "}") {
      opened.pop();
    } else if (token === ";") {
      const header = addHeader.exec(pending);
      const block = opened.at(-1) ?? "";
      const location = exactLocation.exec(block)?.[1];
      if (header !== null && block === "server")
        server.push([header[1] ?? "", header[2] ?? ""]);
      else if (header !== null && location !== undefined)
        locations.set(location, [
          ...(locations.get(location) ?? []),
          [header[1] ?? "", header[2] ?? ""],
        ]);
      pending = "";
    } else pending = token;
  }
  if (!server.some(([name]) => name === "content-security-policy"))
    throw new Error(
      "the served configuration sends no content-security-policy",
    );
  return { server, locations };
}

export function servedHeadersRead(
  path: string = servedHeadersConfigurationPath,
): ServedHeaders {
  return servedHeadersParse(readFileSync(path, "utf8"));
}

export function servedHeadersAt(
  headers: ServedHeaders,
  pathname: string,
): ServedHeaderList {
  return headers.locations.get(pathname) ?? headers.server;
}
