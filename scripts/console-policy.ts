export const consolePolicyFetchingAttributes = [
  "src",
  "href",
  "srcset",
  "imagesrcset",
  "poster",
  "data",
  "action",
  "formaction",
] as const;

const inlineScript = /<script(?![^>]*\ssrc\s*=)[^>]*>/iu;
const inlineStyleElement = /<style[\s>]/iu;
const inlineStyleAttribute = /\sstyle\s*=/iu;

const attribute = new RegExp(
  `\\s(${consolePolicyFetchingAttributes.join("|")})\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
  "giu",
);

function consolePolicyUrls(name: string, value: string): readonly string[] {
  if (name !== "srcset" && name !== "imagesrcset") return [value];
  return value
    .split(",")
    .map((entry) => entry.trim().split(/\s+/u)[0] ?? "")
    .filter((url) => url !== "");
}

function consolePolicyIsSameOrigin(url: string): boolean {
  return url.startsWith("/") || url.startsWith("./") || url.startsWith("data:");
}

export function consolePolicyFindings(markup: string): readonly string[] {
  const findings: string[] = [];
  if (inlineScript.test(markup))
    findings.push("an inline <script>, which script-src 'self' refuses");
  if (inlineStyleElement.test(markup))
    findings.push("an inline <style>, which style-src 'self' refuses");
  if (inlineStyleAttribute.test(markup))
    findings.push("a style attribute, which style-src 'self' refuses");
  for (const found of markup.matchAll(attribute)) {
    const name = (found[1] ?? "").toLowerCase();
    const value = found[2] ?? found[3] ?? found[4] ?? "";
    for (const url of consolePolicyUrls(name, value))
      if (!consolePolicyIsSameOrigin(url))
        findings.push(`a ${name} of ${url}, which default-src 'none' refuses`);
  }
  return findings;
}

export const consoleCascadeLayers = [
  "properties",
  "tokens",
  "base",
  "ui",
  "page",
  "utilities",
] as const;

export type ConsoleCascadeLayer = (typeof consoleCascadeLayers)[number];

const layerStatement = /@layer\s+([^;{]+);/u;
const layerBlock = /@layer\s+([A-Za-z][\w-]*)\s*\{/gu;

function consoleCascadeOrders(name: string): name is ConsoleCascadeLayer {
  return (consoleCascadeLayers as readonly string[]).includes(name);
}

function consoleCascadeBlocks(stylesheet: string): readonly string[] {
  const seen: string[] = [];
  for (const found of stylesheet.matchAll(layerBlock)) {
    const name = found[1] ?? "";
    if (!seen.includes(name)) seen.push(name);
  }
  return seen;
}

function consoleCascadeStatement(stylesheet: string): readonly string[] {
  const stated = layerStatement.exec(stylesheet);
  if (stated === null) return [];
  return (stated[1] ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

export function consoleCascadeNames(stylesheet: string): readonly string[] {
  const stated = consoleCascadeStatement(stylesheet);
  const blocks = consoleCascadeBlocks(stylesheet);
  return [...stated, ...blocks.filter((name) => !stated.includes(name))];
}

export function consoleCascadeFindings(stylesheet: string): readonly string[] {
  const findings: string[] = [];
  const blocks = consoleCascadeBlocks(stylesheet);
  for (const name of blocks)
    if (!consoleCascadeOrders(name))
      findings.push(`a layer named ${name}, which the system does not order`);
  const stated = consoleCascadeStatement(stylesheet);
  if (stated.length > 0) {
    if (stated.join(", ") !== consoleCascadeLayers.join(", "))
      findings.push(
        `a layer statement of ${stated.join(", ")}, not ${consoleCascadeLayers.join(", ")}`,
      );
    const opened = stylesheet.search(layerBlock);
    const at = layerStatement.exec(stylesheet)?.index ?? 0;
    if (opened !== -1 && opened < at)
      findings.push("a layer opened above the statement that orders them");
    return findings;
  }
  const drawn = blocks.filter(consoleCascadeOrders);
  if (drawn.join(", ") !== consoleCascadeLayers.join(", "))
    findings.push(
      `layers emitted as ${drawn.join(", ")}, not ${consoleCascadeLayers.join(", ")}`,
    );
  return findings;
}

export function consolePolicyStylesheetHrefs(
  markup: string,
): readonly string[] {
  const hrefs: string[] = [];
  for (const found of markup.matchAll(/<link\b[^>]*>/giu)) {
    const tag = found[0];
    if (!/\srel\s*=\s*(?:"stylesheet"|'stylesheet'|stylesheet)/iu.test(tag))
      continue;
    const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/iu.exec(tag);
    const value = href?.[1] ?? href?.[2] ?? href?.[3] ?? "";
    if (value !== "") hrefs.push(value);
  }
  return hrefs;
}

export const consoleRawColourNames = [
  "aliceblue",
  "antiquewhite",
  "aqua",
  "aquamarine",
  "azure",
  "beige",
  "bisque",
  "black",
  "blanchedalmond",
  "blue",
  "blueviolet",
  "brown",
  "burlywood",
  "cadetblue",
  "chartreuse",
  "chocolate",
  "coral",
  "cornflowerblue",
  "cornsilk",
  "crimson",
  "cyan",
  "darkblue",
  "darkcyan",
  "darkgoldenrod",
  "darkgray",
  "darkgreen",
  "darkgrey",
  "darkkhaki",
  "darkmagenta",
  "darkolivegreen",
  "darkorange",
  "darkorchid",
  "darkred",
  "darksalmon",
  "darkseagreen",
  "darkslateblue",
  "darkslategray",
  "darkslategrey",
  "darkturquoise",
  "darkviolet",
  "deeppink",
  "deepskyblue",
  "dimgray",
  "dimgrey",
  "dodgerblue",
  "firebrick",
  "floralwhite",
  "forestgreen",
  "fuchsia",
  "gainsboro",
  "ghostwhite",
  "gold",
  "goldenrod",
  "gray",
  "green",
  "greenyellow",
  "grey",
  "honeydew",
  "hotpink",
  "indianred",
  "indigo",
  "ivory",
  "khaki",
  "lavender",
  "lavenderblush",
  "lawngreen",
  "lemonchiffon",
  "lightblue",
  "lightcoral",
  "lightcyan",
  "lightgoldenrodyellow",
  "lightgray",
  "lightgreen",
  "lightgrey",
  "lightpink",
  "lightsalmon",
  "lightseagreen",
  "lightskyblue",
  "lightslategray",
  "lightslategrey",
  "lightsteelblue",
  "lightyellow",
  "lime",
  "limegreen",
  "linen",
  "magenta",
  "maroon",
  "mediumaquamarine",
  "mediumblue",
  "mediumorchid",
  "mediumpurple",
  "mediumseagreen",
  "mediumslateblue",
  "mediumspringgreen",
  "mediumturquoise",
  "mediumvioletred",
  "midnightblue",
  "mintcream",
  "mistyrose",
  "moccasin",
  "navajowhite",
  "navy",
  "oldlace",
  "olive",
  "olivedrab",
  "orange",
  "orangered",
  "orchid",
  "palegoldenrod",
  "palegreen",
  "paleturquoise",
  "palevioletred",
  "papayawhip",
  "peachpuff",
  "peru",
  "pink",
  "plum",
  "powderblue",
  "purple",
  "rebeccapurple",
  "red",
  "rosybrown",
  "royalblue",
  "saddlebrown",
  "salmon",
  "sandybrown",
  "seagreen",
  "seashell",
  "sienna",
  "silver",
  "skyblue",
  "slateblue",
  "slategray",
  "slategrey",
  "snow",
  "springgreen",
  "steelblue",
  "tan",
  "teal",
  "thistle",
  "tomato",
  "turquoise",
  "violet",
  "wheat",
  "white",
  "whitesmoke",
  "yellow",
  "yellowgreen",
] as const;

interface ConsoleLayerBlock {
  readonly name: string;
  readonly body: string;
}

const anyLayerOpens = /@layer\s+([A-Za-z][\w-]*)\s*\{/gu;

function consoleLayerBlocksQuoted(stylesheet: string, opened: number): number {
  const quote = stylesheet[opened];
  let read = opened + 1;
  while (read < stylesheet.length) {
    if (stylesheet[read] === "\\") read += 2;
    else if (stylesheet[read] === quote) return read;
    else read += 1;
  }
  return stylesheet.length;
}

function consoleLayerBlocks(stylesheet: string): readonly ConsoleLayerBlock[] {
  const blocks: ConsoleLayerBlock[] = [];
  anyLayerOpens.lastIndex = 0;
  for (let at = anyLayerOpens.exec(stylesheet); at !== null;) {
    let depth = 1;
    let read = at.index + at[0].length;
    const from = read;
    while (read < stylesheet.length && depth > 0) {
      const here = stylesheet[read];
      if (here === '"' || here === "'")
        read = consoleLayerBlocksQuoted(stylesheet, read);
      else if (here === "{") depth += 1;
      else if (here === "}") depth -= 1;
      read += 1;
    }
    blocks.push({
      name: at[1] ?? "",
      body: stylesheet.slice(from, depth === 0 ? read - 1 : read),
    });
    anyLayerOpens.lastIndex = read;
    at = anyLayerOpens.exec(stylesheet);
  }
  return blocks;
}

const hex = /#[0-9a-f]+/giu;
const colourFunction =
  /(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/giu;
const length =
  /(?<![\w.\\])-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(px|rem)(?![\w-])/giu;
const word = /[a-z-]+/giu;

function consoleUtilitiesBlocks(stylesheet: string): readonly string[] {
  return consoleLayerBlocks(stylesheet)
    .filter((block) => block.name === "utilities")
    .map((block) => block.body);
}

function consoleUtilitiesStatesLength(written: string): boolean {
  if (written === "1px") return false;
  return Number(written.replace(/(px|rem)$/u, "")) !== 0;
}

function consoleUtilitiesBlockFindings(block: string): readonly string[] {
  const findings: string[] = [];
  const said = (raw: string, what: string): void => {
    findings.push(
      `${raw} in the utilities layer, a raw ${what} the tokens state`,
    );
  };
  for (const [found] of block.matchAll(hex))
    if ([4, 5, 7, 9].includes(found.length)) said(found, "colour");
  for (const [, name] of block.matchAll(colourFunction))
    said(`${(name ?? "").toLowerCase()}()`, "colour");
  for (const found of block.matchAll(word)) {
    const name = found[0].toLowerCase();
    if (block[found.index + name.length] === "(") continue;
    if ((consoleRawColourNames as readonly string[]).includes(name))
      said(name, "colour");
  }
  for (const [found] of block.matchAll(length))
    if (consoleUtilitiesStatesLength(found)) said(found, "length");
  return findings;
}

export function consoleUtilitiesFindings(
  stylesheet: string,
): readonly string[] {
  return consoleUtilitiesBlocks(stylesheet).flatMap(
    consoleUtilitiesBlockFindings,
  );
}

const classSelector = /\.((?:[A-Za-z_]|-(?![0-9])|\\.)(?:[\w-]|\\.)*)/gu;

function consoleLayerClassNames(body: string): ReadonlySet<string> {
  const names = new Set<string>();
  for (const found of body.matchAll(classSelector)) {
    const name = found[1] ?? "";
    if (!name.includes("\\")) names.add(name);
  }
  return names;
}

export function consoleCollisionFindings(
  stylesheet: string,
): readonly string[] {
  const utilities = new Set<string>();
  const layered = new Set<string>();
  for (const block of consoleLayerBlocks(stylesheet)) {
    const names = consoleLayerClassNames(block.body);
    const into = block.name === "utilities" ? utilities : layered;
    for (const name of names) into.add(name);
  }
  const findings: string[] = [];
  for (const name of utilities)
    if (layered.has(name))
      findings.push(
        `a class \`.${name}\` the utilities layer emits and a layered sheet selects`,
      );
  return findings;
}
