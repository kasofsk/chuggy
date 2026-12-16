import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { FluentParser } from "@fluent/syntax";
import type { Entry, Message, Term } from "@fluent/syntax";

const consoleDir = join(dirname(fileURLToPath(import.meta.url)), "..");

const copyBase = "en";

const copyLayerPattern = /^en-x-[a-z0-9]{1,8}$/u;

const copyPseudo = "en-x-pseudo";

const copyVernacularsModule = "vernaculars.ts";

const copySourcesDir = "generated";

const copyFormatterWidth = 80;

const copyTermsFile = "terms.ftl";

const copySpellingsFile = "copySpellings.json";

interface CopySpellings {
  readonly path: string;
  readonly rejects: ReadonlyMap<string, readonly string[]>;
  readonly spells: ReadonlyMap<string, readonly string[]>;
}

interface CopyFile {
  readonly path: string;
  readonly source: string;
  readonly section: string;
  readonly entries: readonly (Message | Term)[];
}

interface CopyLayer {
  readonly name: string;
  readonly files: readonly CopyFile[];
}

class CopyUnreadable extends Error {}

function copyArguments(argv: readonly string[]): {
  readonly check: boolean;
  readonly catalog: string;
  readonly generated: string;
} {
  let check = false;
  let catalog = join(consoleDir, "app/copy");
  let generated = join(consoleDir, "app/core/generated");
  for (const given of argv) {
    if (given === "--check") check = true;
    else if (given.startsWith("--catalog=")) catalog = given.slice(10);
    else if (given.startsWith("--generated=")) generated = given.slice(12);
    else throw new CopyUnreadable(`${given} is not an argument`);
  }
  return { check, catalog, generated };
}

function copyShown(path: string): string {
  return relative(process.cwd(), path) || path;
}

function copyFileRead(path: string, findings: string[]): CopyFile {
  const source = readFileSync(path, "utf8");
  const resource = new FluentParser({ withSpans: true }).parse(source);
  const entries: (Message | Term)[] = [];
  for (const entry of resource.body) {
    if (entry.type === "Junk") {
      const line = source.slice(0, entry.span?.start ?? 0).split("\n").length;
      const why = entry.annotations.map((note) => note.message).join("; ");
      findings.push(
        `${copyShown(path)}:${String(line)}: does not parse: ${why}`,
      );
    } else if (entry.type === "Message" || entry.type === "Term") {
      entries.push(entry);
    }
  }
  return { path, source, section: basename(path, ".ftl"), entries };
}

function copyDirectoryRead(dir: string, findings: string[]): CopyFile[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".ftl"))
    .sort()
    .map((name) => copyFileRead(join(dir, name), findings));
}

function copyNodes(node: unknown, found: unknown[] = []): unknown[] {
  if (Array.isArray(node)) {
    for (const item of node) copyNodes(item, found);
  } else if (typeof node === "object" && node !== null) {
    found.push(node);
    for (const [key, value] of Object.entries(node))
      if (key !== "span") copyNodes(value, found);
  }
  return found;
}

function copyOfType<T>(entry: Entry, type: string): T[] {
  return copyNodes(entry).filter(
    (node): node is T => (node as { readonly type?: unknown }).type === type,
  );
}

type CopyMessages = ReadonlyMap<string, Message>;

function copyMessagesOf(files: readonly CopyFile[]): CopyMessages {
  return new Map(
    files
      .flatMap((file) => file.entries)
      .filter((entry): entry is Message => entry.type === "Message")
      .map((message) => [message.id.name, message]),
  );
}

function copyVariables(
  entry: Message | Term,
  messages: CopyMessages,
  seen: Set<string> = new Set(),
): readonly string[] {
  const names: string[] = [];
  for (const node of copyNodes(entry)) {
    const reference = node as {
      readonly type?: unknown;
      readonly id?: { readonly name: string };
    };
    if (reference.id === undefined) continue;
    if (reference.type === "VariableReference") names.push(reference.id.name);
    if (reference.type !== "MessageReference" || seen.has(reference.id.name))
      continue;
    seen.add(reference.id.name);
    const referenced = messages.get(reference.id.name);
    if (referenced !== undefined)
      names.push(...copyVariables(referenced, messages, seen));
  }
  return [...new Set(names)];
}

function copyTermWords(term: Term): readonly string[] {
  const words = copyOfType<{ readonly value: string }>(term, "TextElement")
    .map((text) => text.value.trim())
    .filter((text) => /\p{L}/u.test(text));
  return [...new Set(words)];
}

function copyMessageText(message: Message): string {
  return copyOfType<{ readonly value: string }>(message, "TextElement")
    .map((text) => text.value)
    .join(" ");
}

function copySpelled(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(text);
}

function copySpellingsList(
  value: unknown,
  key: string,
  path: string,
): ReadonlyMap<string, readonly string[]> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new CopyUnreadable(`${path}: "${key}" is not an object`);
  const lists = new Map<string, readonly string[]>();
  for (const [id, words] of Object.entries(value)) {
    if (
      !Array.isArray(words) ||
      words.length === 0 ||
      !words.every((word) => typeof word === "string" && word.trim() !== "")
    )
      throw new CopyUnreadable(
        `${path}: "${key}"."${id}" is not a list of words`,
      );
    lists.set(id, words as string[]);
  }
  return lists;
}

function copySpellingsRead(catalog: string): CopySpellings {
  const path = join(catalog, copySpellingsFile);
  const shown = copyShown(path);
  if (!existsSync(path)) throw new CopyUnreadable(`${shown} is not there`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new CopyUnreadable(
      `${shown} does not parse: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    throw new CopyUnreadable(`${shown} is not an object`);
  const keys = Object.keys(parsed).sort().join(", ");
  if (keys !== "rejects, spells")
    throw new CopyUnreadable(
      `${shown} holds { ${keys} } where it holds { rejects, spells }`,
    );
  const { rejects, spells } = parsed as Record<string, unknown>;
  return {
    path,
    rejects: copySpellingsList(rejects, "rejects", shown),
    spells: copySpellingsList(spells, "spells", shown),
  };
}

function copySpellingsDefined(
  files: readonly CopyFile[],
  spellings: CopySpellings,
  findings: string[],
): void {
  const entries = files.flatMap((file) => file.entries);
  const terms = new Set(
    entries.filter((entry) => entry.type === "Term").map(copyEntryKey),
  );
  const messages = new Set(
    entries.filter((entry) => entry.type === "Message").map(copyEntryKey),
  );
  const at = copyShown(spellings.path);
  for (const term of spellings.rejects.keys())
    if (!terms.has(term))
      findings.push(`${at}: rejects for ${term}, which is no term`);
  for (const id of spellings.spells.keys())
    if (!messages.has(id))
      findings.push(`${at}: spells for ${id}, which is no message`);
}

function copyTermsSpelled(
  files: readonly CopyFile[],
  spellings: CopySpellings,
  findings: string[],
): void {
  const terms = new Map(
    files
      .flatMap((file) => file.entries)
      .filter((entry): entry is Term => entry.type === "Term")
      .map((term) => [
        `-${term.id.name}`,
        {
          words: copyTermWords(term),
          rejected: spellings.rejects.get(`-${term.id.name}`) ?? [],
        },
      ]),
  );
  const rejectedAll = new Set(
    [...terms.values()].flatMap(({ rejected }) =>
      rejected.map((word) => word.toLowerCase()),
    ),
  );
  for (const file of files)
    for (const entry of file.entries) {
      if (entry.type !== "Message") continue;
      const text = copyMessageText(entry);
      const exempt = spellings.spells.get(entry.id.name) ?? [];
      const exemptWords = new Set(
        exempt
          .filter((named) => !named.startsWith("-"))
          .map((word) => word.toLowerCase()),
      );
      const at = `${copyShown(file.path)}: ${entry.id.name}`;
      for (const [term, { words, rejected }] of terms) {
        const spelled = words.some((word) => copySpelled(text, word));
        const excused = exempt.includes(term);
        if (spelled && !excused)
          findings.push(`${at}: spells ${term} instead of referencing it`);
        if (!spelled && excused)
          findings.push(
            `${at}: is exempt for ${term}, which it does not spell`,
          );
        for (const word of rejected)
          if (copySpelled(text, word) && !exemptWords.has(word.toLowerCase()))
            findings.push(`${at}: says "${word}", which ${term} replaces`);
      }
      for (const named of exempt) {
        if (named.startsWith("-")) {
          if (!terms.has(named))
            findings.push(`${at}: is exempt for ${named}, which is no term`);
        } else if (!rejectedAll.has(named.toLowerCase()))
          findings.push(
            `${at}: is exempt for "${named}", which no term rejects`,
          );
        else if (!copySpelled(text, named))
          findings.push(
            `${at}: is exempt for "${named}", which it does not say`,
          );
      }
    }
}

function copyReferencesResolved(
  files: readonly CopyFile[],
  defined: ReadonlySet<string>,
  findings: string[],
): void {
  for (const file of files)
    for (const entry of file.entries) {
      const terms = copyOfType<{ readonly id: { readonly name: string } }>(
        entry,
        "TermReference",
      ).map((reference) => `-${reference.id.name}`);
      const messages = copyOfType<{ readonly id: { readonly name: string } }>(
        entry,
        "MessageReference",
      ).map((reference) => reference.id.name);
      for (const id of new Set([...terms, ...messages]))
        if (!defined.has(id))
          findings.push(
            `${copyShown(file.path)}: ${copyEntryKey(entry)}: references ${id}, which nothing defines`,
          );
    }
}

function copyEntryKey(entry: Message | Term): string {
  return `${entry.type === "Term" ? "-" : ""}${entry.id.name}`;
}

function copyIdsPlaced(files: readonly CopyFile[], findings: string[]): void {
  const seen = new Set<string>();
  for (const file of files)
    for (const entry of file.entries) {
      const id = copyEntryKey(entry);
      const at = `${copyShown(file.path)}: ${id}`;
      if (seen.has(id)) findings.push(`${at}: is defined twice`);
      seen.add(id);
      const inTerms = basename(file.path) === copyTermsFile;
      if (entry.type === "Term" && !inTerms)
        findings.push(`${at}: a term belongs in ${copyTermsFile}`);
      if (entry.type === "Message" && inTerms)
        findings.push(`${at}: ${copyTermsFile} holds terms and no message`);
      if (
        entry.type === "Message" &&
        !new RegExp(`^${file.section}(-[a-z0-9]+)+$`, "u").test(id)
      )
        findings.push(`${at}: is not kebab-case under ${file.section}-`);
    }
}

function copyLayerHeld(
  base: readonly CopyFile[],
  layer: CopyLayer,
  findings: string[],
): void {
  const defined = new Map(
    base
      .flatMap((file) => file.entries)
      .map((entry) => [copyEntryKey(entry), entry]),
  );
  const messages = copyMessagesOf(base);
  for (const file of layer.files)
    for (const entry of file.entries) {
      const at = `${copyShown(file.path)}: ${copyEntryKey(entry)}`;
      const over = defined.get(copyEntryKey(entry));
      if (over === undefined) {
        findings.push(`${at}: is not defined by ${copyBase}`);
        continue;
      }
      const mine = [...copyVariables(entry, messages)].sort().join(", ");
      const theirs = [...copyVariables(over, messages)].sort().join(", ");
      if (mine !== theirs)
        findings.push(
          `${at}: takes { ${mine} } where ${copyBase} takes { ${theirs} }`,
        );
    }
}

function copyCamel(section: string): string {
  return section.replace(/-([a-z0-9])/gu, (_, letter: string) =>
    letter.toUpperCase(),
  );
}

function copyModuleName(section: string): string {
  return `${copyCamel(section)}Copy.ts`;
}

function copyKey(name: string): string {
  return /^[A-Za-z_$][\w$]*$/u.test(name) ? name : JSON.stringify(name);
}

function copyModule(
  file: CopyFile,
  messagesAll: CopyMessages,
  catalogShown: string,
): string {
  const name = copyCamel(file.section);
  const typeName = `${name.charAt(0).toUpperCase()}${name.slice(1)}Copy`;
  const messages = file.entries.filter(
    (entry): entry is Message => entry.type === "Message",
  );
  const lines = [
    `/** Generated by ui/chuggy-ui/tools/copyCatalog.ts from ${catalogShown}/${copyBase}/${file.section}.ftl.`,
    " * Do not edit by hand; run `node ui/chuggy-ui/tools/copyCatalog.ts`. */",
    "",
  ];
  if (messages.length === 0)
    return [
      ...lines,
      `export type ${typeName} = Record<never, never>;`,
      "",
    ].join("\n");
  lines.push(
    "/** Each message's variables, by name. */",
    `export interface ${typeName} {`,
  );
  for (const entry of messages) {
    const variables = copyVariables(entry, messagesAll);
    const id = JSON.stringify(entry.id.name);
    if (variables.length === 0) {
      const line = `  readonly ${id}: Record<never, never>;`;
      lines.push(
        ...(line.length <= copyFormatterWidth
          ? [line]
          : [`  readonly ${id}: Record<`, "    never,", "    never", "  >;"]),
      );
      continue;
    }
    lines.push(`  readonly ${id}: {`);
    for (const variable of variables)
      lines.push(`    readonly ${copyKey(variable)}: unknown;`);
    lines.push("  };");
  }
  lines.push("}", "");
  return lines.join("\n");
}

function copyLayersRead(catalog: string, findings: string[]): CopyLayer[] {
  return readdirSync(catalog)
    .filter((name) => statSync(join(catalog, name)).isDirectory())
    .filter((name) => name !== copyBase && name !== copySourcesDir)
    .sort()
    .flatMap((name) => {
      if (name === copyPseudo) {
        findings.push(
          `${copyShown(join(catalog, name))}: ${copyPseudo} is drawn from ${copyBase}, not from files`,
        );
        return [];
      }
      if (copyLayerPattern.test(name))
        return [
          { name, files: copyDirectoryRead(join(catalog, name), findings) },
        ];
      findings.push(
        `${copyShown(join(catalog, name))}: a vernacular is named ${copyBase}-x-<name>`,
      );
      return [];
    });
}

function copyTemplate(source: string): string {
  return `\`${source.replace(/[\\`]|\$\{/gu, (found) => `\\${found}`)}\``;
}

function copySourceModule(file: CopyFile, catalogShown: string): string {
  return [
    `/** Generated by ui/chuggy-ui/tools/copyCatalog.ts from ${catalogShown}/${copyBase}/${file.section}.ftl.`,
    " * Do not edit by hand; run `node ui/chuggy-ui/tools/copyCatalog.ts`. */",
    "",
    `export const ${copyCamel(file.section)}Ftl = ${copyTemplate(file.source)};`,
    "",
  ].join("\n");
}

function copyVernacularsSource(layers: readonly CopyLayer[]): string {
  const lines = [
    "/** Generated by ui/chuggy-ui/tools/copyCatalog.ts from each vernacular's directory.",
    " * Do not edit by hand; run `node ui/chuggy-ui/tools/copyCatalog.ts`. */",
    "",
  ];
  const head =
    "export const copyVernaculars: Readonly<Record<string, readonly string[]>> =";
  if (layers.length === 0) return [...lines, `${head} {};`, ""].join("\n");
  lines.push(`${head} {`);
  for (const layer of layers) {
    lines.push(`  ${JSON.stringify(layer.name)}: [`);
    for (const file of layer.files)
      lines.push(`    ${copyTemplate(file.source)},`);
    lines.push("  ],");
  }
  lines.push("};", "");
  return lines.join("\n");
}

function copyWritten(
  dir: string,
  suffix: string,
  wanted: ReadonlyMap<string, string>,
  check: boolean,
): string[] {
  const stale: string[] = [];
  const present = existsSync(dir)
    ? readdirSync(dir).filter((name) => name.endsWith(suffix))
    : [];
  for (const name of present)
    if (!wanted.has(name))
      stale.push(
        `${copyShown(join(dir, name))}: is stale: no section generates it`,
      );
  for (const [name, text] of wanted) {
    const path = join(dir, name);
    const held = existsSync(path) ? readFileSync(path, "utf8") : undefined;
    if (held === text) continue;
    if (check)
      stale.push(
        `${copyShown(path)}: is stale; run node ui/chuggy-ui/tools/copyCatalog.ts`,
      );
    else {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, text);
    }
  }
  return stale;
}

function copyGenerated(
  base: readonly CopyFile[],
  layers: readonly CopyLayer[],
  catalog: string,
  generated: string,
  check: boolean,
): string[] {
  const shown = relative(consoleDir, catalog) || "app/copy";
  const messagesAll = copyMessagesOf(base);
  const types = new Map(
    base
      .filter((file) => basename(file.path) !== copyTermsFile)
      .map((file) => [
        copyModuleName(file.section),
        copyModule(file, messagesAll, shown),
      ]),
  );
  const sources = new Map(
    base.map((file) => [
      `${copyCamel(file.section)}Ftl.ts`,
      copySourceModule(file, shown),
    ]),
  );
  return [
    ...copyWritten(generated, "Copy.ts", types, check),
    ...copyWritten(join(catalog, copySourcesDir), "Ftl.ts", sources, check),
    ...copyWritten(
      join(catalog, copySourcesDir),
      copyVernacularsModule,
      new Map([[copyVernacularsModule, copyVernacularsSource(layers)]]),
      check,
    ),
  ];
}

function copyCatalogRun(argv: readonly string[]): 0 | 1 {
  const { check, catalog, generated } = copyArguments(argv);
  const baseDir = join(catalog, copyBase);
  if (!existsSync(baseDir))
    throw new CopyUnreadable(`${copyShown(baseDir)} is not there`);
  const findings: string[] = [];
  const base = copyDirectoryRead(baseDir, findings);
  const spellings = copySpellingsRead(catalog);
  const layers = copyLayersRead(catalog, findings);
  copyIdsPlaced(base, findings);
  copySpellingsDefined(base, spellings, findings);
  copyTermsSpelled(base, spellings, findings);
  const defined = new Set(
    base.flatMap((file) => file.entries).map(copyEntryKey),
  );
  copyReferencesResolved(base, defined, findings);
  for (const layer of layers) {
    copyLayerHeld(base, layer, findings);
    copyReferencesResolved(layer.files, defined, findings);
  }
  if (findings.length === 0)
    findings.push(...copyGenerated(base, layers, catalog, generated, check));
  for (const finding of findings) console.log(`ERROR ${finding}`);
  if (findings.length > 0) {
    console.log(`copyCatalog: ${String(findings.length)} finding(s)`);
    return 1;
  }
  const files =
    base.length + layers.reduce((sum, layer) => sum + layer.files.length, 0);
  console.log(
    `copyCatalog: ${String(files)} catalog file(s) clean across ${String(layers.length)} vernacular(s), generated modules ${check ? "current" : "written"}`,
  );
  return 0;
}

try {
  process.exitCode = copyCatalogRun(process.argv.slice(2));
} catch (error) {
  console.log(
    `copyCatalog: LINTER ERROR — ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 2;
}
