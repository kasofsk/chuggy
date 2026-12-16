#!/bin/sh
set -eu
export LC_ALL=C

lock=node_modules/.package-lock.json
if [ "${1:-}" = "--lock" ]; then
	lock="${2:?--lock names a file}"
	shift 2
fi
mode=0
if [ "${1:-}" = "--matches" ]; then
	mode=matches
	shift
	if [ "$#" -ne 1 ]; then
		echo "_installed-inputs: --matches names one lock" >&2
		exit 2
	fi
elif [ "${1:-}" = "--whole" ]; then
	mode=1
	shift
	if [ "$#" -ne 0 ]; then
		echo "_installed-inputs: nothing follows --whole" >&2
		exit 2
	fi
elif [ "$#" -eq 0 ]; then
	echo "_installed-inputs: name a package" >&2
	exit 2
fi

exec node -e '
const fs = require("node:fs");
const [lockPath, mode, ...named] = process.argv.slice(1);
const whole = mode === "1";
function read(path) {
  let record;
  try {
    record = JSON.parse(fs.readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`_installed-inputs: ${path} cannot be read: ${error.message}`);
    process.exit(1);
  }
  if (!record || !record.packages || typeof record.packages !== "object") {
    console.error(`_installed-inputs: ${path} holds no packages`);
    process.exit(1);
  }
  return record;
}
const record = read(lockPath);
const packages = record.packages;
const platformBuild = (entry) => Boolean(entry && (entry.os || entry.cpu || entry.libc));
if (mode === "matches") {
  const lock = read(named[0]).packages;
  const what = (entry) =>
    entry === undefined
      ? "nothing"
      : entry.link
        ? `a link to ${entry.resolved}`
        : `${entry.version ?? ""} ${entry.integrity ?? entry.resolved ?? ""}`;
  const differ = [];
  for (const location of new Set([...Object.keys(lock), ...Object.keys(packages)])) {
    const want = lock[location];
    const got = packages[location];
    if (location === "" || platformBuild(want) || platformBuild(got)) continue;
    if (got === undefined && want.optional) continue;
    if (what(want) !== what(got))
      differ.push(`${location}: the lock names ${what(want)}, the install holds ${what(got)}`);
  }
  if (differ.length > 0) {
    process.stdout.write(differ.sort().join("\n") + "\n");
    process.exit(1);
  }
  process.exit(0);
}
// `--whole` names nothing, so no closure is walked: the record is printed
// instead, less each build for one platform.
if (whole)
  for (const [location, entry] of Object.entries(packages))
    if (platformBuild(entry)) delete packages[location];
// The directories node searches for a name asked for from one location,
// nearest first: each ancestor that is not itself a node_modules.
function candidates(from, name) {
  const found = [];
  let at = from;
  for (;;) {
    if (!/(^|\/)node_modules$/u.test(at))
      found.push(`${at === "" ? "" : `${at}/`}node_modules/${name}`);
    if (at === "") return found;
    const slash = at.lastIndexOf("/");
    at = slash === -1 ? "" : at.slice(0, slash);
  }
}
// Where the package a name asked for from one location is, a link read as
// the workspace it links to.
function resolve(from, name) {
  const location = candidates(from, name).find((at) => packages[at]);
  if (location === undefined) return undefined;
  const entry = packages[location];
  return entry.link && typeof entry.resolved === "string" && packages[entry.resolved]
    ? entry.resolved
    : location;
}
function identity(location) {
  const entry = packages[location];
  const nested = location.lastIndexOf("node_modules/");
  const name =
    typeof entry.name === "string"
      ? entry.name
      : location.slice(nested === -1 ? 0 : nested + "node_modules/".length);
  if (entry.link) return `${name} link ${entry.resolved}`;
  return `${name}@${entry.version ?? ""} ${entry.integrity ?? entry.resolved ?? location}`;
}
const lines = new Set();
const seen = new Set();
const pending = [];
function reach(location) {
  if (!seen.has(location)) {
    seen.add(location);
    lines.add(identity(location));
    pending.push(location);
  }
  return identity(location);
}
for (const name of named) {
  const location = resolve("", name);
  if (location === undefined) {
    console.error(`_installed-inputs: ${lockPath} holds no ${name}`);
    process.exit(1);
  }
  reach(location);
}
while (pending.length > 0) {
  const from = pending.pop();
  const entry = packages[from];
  const asked = {
    ...entry.peerDependencies,
    ...entry.optionalDependencies,
    ...entry.dependencies,
  };
  for (const name of Object.keys(asked)) {
    const location = resolve(from, name);
    lines.add(`${identity(from)} > ${name} ${location === undefined ? "absent" : reach(location)}`);
  }
}
process.stdout.write(
  whole ? `${JSON.stringify(record, null, 2)}\n` : [...lines].sort().join("\n") + "\n",
);
' "$lock" "$mode" "$@"
