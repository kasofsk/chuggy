#!/bin/sh
set -eu
export LC_ALL=C

command="${1:-}"
graph="${2:-}"
if [ "$#" -lt 2 ] || [ -z "$graph" ]; then
	echo "_import-graph: usage: _import-graph.sh build|reach|holds|suites <graph> ..." >&2
	exit 2
fi
shift 2

case "$command" in
build)
	if [ -x ./node_modules/.bin/depcruise ]; then
		depcruise=./node_modules/.bin/depcruise
	else
		echo "_import-graph: no local depcruise; install with \`npm ci\`" >&2
		exit 1
	fi
	if [ ! -f .dependency-cruiser.cjs ]; then
		echo "_import-graph: no .dependency-cruiser.cjs to take the options from" >&2
		exit 1
	fi
	work="$(mktemp -d)" || exit 1
	trap 'rm -rf "$work"' EXIT
	if ! "$depcruise" --config .dependency-cruiser.cjs --output-type json "$@" >"$work/cruised" 2>"$work/said"; then
		echo "_import-graph: depcruise did not complete: $(grep . "$work/said" | tail -n 1)" >&2
		exit 1
	fi
	cruised="$work/cruised"
	tracked="$work/tracked"
	if ! git -c core.quotePath=false ls-files >"$tracked"; then
		echo "_import-graph: git cannot list what it tracks" >&2
		exit 1
	fi
	node -e '
const fs = require("node:fs");
const [cruisedPath, trackedPath, graphPath] = process.argv.slice(1);
const reading = new Set(["fs", "child_process", "worker_threads", "module", "vm"]);
const opaque =
  /(?<![.\w$])(?:import|require)\s*\(\s*(?!(?:"[^"\\\n]*"|\x27[^\x27\\\n]*\x27|`[^`$\\]*`)\s*[,)])|\bgetBuiltinModule\b/u;
const opaqueText = (path) => {
  try {
    return opaque.test(fs.readFileSync(path, "utf8"));
  } catch {
    return true;
  }
};
let cruised;
try {
  cruised = JSON.parse(fs.readFileSync(cruisedPath, "utf8"));
} catch (error) {
  console.error(`_import-graph: what depcruise printed cannot be read: ${error.message}`);
  process.exit(1);
}
if (!cruised || !Array.isArray(cruised.modules)) {
  console.error("_import-graph: what depcruise printed holds no modules");
  process.exit(1);
}
const tracked = new Set(fs.readFileSync(trackedPath, "utf8").split("\n"));
const local = (path) =>
  typeof path === "string" && path !== "" && !path.startsWith("../") &&
  !path.startsWith("/") && !/(^|\/)node_modules\//u.test(path);
const modules = {};
const unresolved = [];
for (const cruisedModule of cruised.modules) {
  if (cruisedModule.coreModule || !local(cruisedModule.source)) continue;
  modules[cruisedModule.source] = {
    imports: [],
    importers: [],
    external: [],
    io: false,
    opaque: opaqueText(cruisedModule.source),
    tracked: tracked.has(cruisedModule.source),
  };
}
for (const cruisedModule of cruised.modules) {
  const held = modules[cruisedModule.source];
  if (held === undefined) continue;
  for (const dependency of cruisedModule.dependencies ?? []) {
    if (dependency.couldNotResolve) {
      unresolved.push(`${cruisedModule.source} -> ${dependency.module}`);
    } else if (local(dependency.resolved) && !dependency.coreModule &&
      modules[dependency.resolved] === undefined) {
      unresolved.push(`${cruisedModule.source} -> ${dependency.module}`);
    } else if (modules[dependency.resolved] === undefined) {
      if (!held.external.includes(dependency.module)) held.external.push(dependency.module);
      if (dependency.coreModule && reading.has(String(dependency.resolved).split("/")[0]))
        held.io = true;
    } else if (!held.imports.includes(dependency.resolved)) {
      held.imports.push(dependency.resolved);
      modules[dependency.resolved].importers.push(cruisedModule.source);
    }
  }
}
fs.writeFileSync(graphPath, JSON.stringify({ modules, unresolved }));
' "$cruised" "$tracked" "$graph"
	;;
reach | holds | suites)
	exec node -e '
const fs = require("node:fs");
const [command, graphPath, ...asked] = process.argv.slice(1);
let graph;
try {
  graph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
} catch (error) {
  console.error(`_import-graph: ${graphPath} cannot be read: ${error.message}`);
  process.exit(1);
}
const modules = graph.modules;
if (command === "holds") {
  const [mode = ""] = asked;
  const read = fs.readFileSync(0, "utf8").split("\n").filter((path) => path !== "");
  const kept = read.filter((path) => {
    const held = Object.hasOwn(modules, path);
    if (mode === "--not") return !held;
    if (mode === "--untracked") return held && !modules[path].tracked;
    return held;
  });
  for (const path of kept) console.log(path);
  process.exit(0);
}
const refuse = (why) => {
  console.error(`_import-graph: ${why}`);
  process.exit(1);
};
const importing = /\bfrom\s*["\x27]|^\s*import\s*["\x27]|\bimport\s*\(|\brequire\s*\(/mu;
const importsUnseen = (path) => {
  if (modules[path].imports.length + modules[path].external.length > 0) return false;
  try {
    return importing.test(fs.readFileSync(path, "utf8"));
  } catch {
    return true;
  }
};
if (command === "suites") {
  const [directory] = asked;
  const dangling = new Map();
  for (const each of graph.unresolved) {
    const [from, specifier] = each.split(" -> ");
    if (!/^[./]/u.test(specifier)) refuse(`an import resolved to nothing: ${each}`);
    dangling.set(from, each);
  }
  const why = (path) => {
    const held = modules[path];
    if (held.io) return `it reaches ${path}, which imports fs, child_process, worker_threads, module or vm`;
    if (held.opaque) return `it reaches ${path}, which loads a module by a specifier that is not a literal`;
    if (!held.tracked) return `it reaches ${path}, which git does not track`;
    if (dangling.has(path)) return `it reaches ${path}, where an import resolved to nothing: ${dangling.get(path)}`;
    return "";
  };
  const verdicts = [];
  const suites = fs.readFileSync(0, "utf8").split("\n").filter((path) => path !== "");
  for (const suite of suites) {
    if (!Object.hasOwn(modules, suite)) {
      verdicts.push(`open\t${suite}\tthe graph does not hold it`);
      continue;
    }
    if (importsUnseen(suite)) {
      verdicts.push(`open\t${suite}\tit imports, and the graph holds no import of it`);
      continue;
    }
    const reached = new Set([suite]);
    const queue = [suite];
    let opening = "";
    while (queue.length > 0 && opening === "") {
      const path = queue.pop();
      opening = why(path);
      for (const imported of modules[path].imports) {
        if (reached.has(imported)) continue;
        reached.add(imported);
        queue.push(imported);
      }
    }
    if (opening !== "") {
      verdicts.push(`open\t${suite}\t${opening}`);
      continue;
    }
    const kept = `${directory}/reach/${suite}`;
    fs.mkdirSync(kept.slice(0, kept.lastIndexOf("/")), { recursive: true });
    fs.writeFileSync(kept, [...reached].sort().map((path) => `${path}\n`).join(""));
    verdicts.push(`closed\t${suite}`);
  }
  fs.writeFileSync(`${directory}/verdicts`, verdicts.map((line) => `${line}\n`).join(""));
  process.exit(0);
}
if (graph.unresolved.length > 0)
  refuse(`an import resolved to nothing: ${graph.unresolved[0]}`);
const entries = [];
for (const entry of asked) {
  const slash = entry.lastIndexOf("/");
  const name = entry.slice(slash + 1);
  if (name.includes("*")) {
    const directory = entry.slice(0, slash);
    const pattern = new RegExp(
      `^${name.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/gu, "\\$&")).join(".*")}$`,
      "u",
    );
    let names;
    try {
      names = fs.readdirSync(directory);
    } catch {
      refuse(`${directory} cannot be listed for ${entry}`);
    }
    const matched = names.filter((each) => pattern.test(each)).map((each) => `${directory}/${each}`);
    if (matched.length === 0) refuse(`${entry} names no file`);
    entries.push(...matched);
  } else if (Object.hasOwn(modules, entry)) {
    entries.push(entry);
  } else {
    const within = Object.keys(modules).filter((path) => path.startsWith(`${entry}/`));
    if (within.length === 0) refuse(`${entry} is not in the graph`);
    entries.push(...within);
  }
}
for (const entry of entries) {
  if (!Object.hasOwn(modules, entry)) refuse(`${entry} is not in the graph`);
  if (modules[entry].imports.length + modules[entry].external.length > 0) continue;
  if (!fs.existsSync(entry)) refuse(`${entry} cannot be read`);
  if (importsUnseen(entry)) refuse(`${entry} imports, and the graph holds no import of it`);
}
const reached = new Set(entries);
const queue = [...entries];
while (queue.length > 0) {
  for (const imported of modules[queue.pop()].imports) {
    if (reached.has(imported)) continue;
    reached.add(imported);
    queue.push(imported);
  }
}
for (const path of [...reached].sort()) console.log(path);
' "$command" "$graph" "$@"
	;;
*)
	echo "_import-graph: no command $command; build, reach, holds or suites" >&2
	exit 2
	;;
esac
