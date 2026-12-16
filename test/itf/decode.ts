export type ItfValue =
  | bigint
  | string
  | boolean
  | ItfValue[]
  | ItfVariant
  | ItfMap
  | ItfSet
  | ItfTuple
  | ItfRecord;

export interface ItfVariant {
  readonly kind: "variant";
  readonly tag: string;
  readonly value: ItfValue;
}

export interface ItfMap {
  readonly kind: "map";
  readonly entries: readonly (readonly [ItfValue, ItfValue])[];
}

export interface ItfSet {
  readonly kind: "set";
  readonly elements: readonly ItfValue[];
}

export interface ItfTuple {
  readonly kind: "tuple";
  readonly elements: readonly ItfValue[];
}

export interface ItfRecord {
  readonly kind: "record";
  readonly fields: ReadonlyMap<string, ItfValue>;
}

export interface ItfState {
  readonly index: number;
  readonly values: ReadonlyMap<string, ItfValue>;
}

export interface ItfTrace {
  readonly source: string;
  readonly vars: readonly string[];
  readonly states: readonly ItfState[];
}

const UNTAGGED_KEYS = new Set(["#bigint", "#map", "#set", "#tup", "#meta"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(where: string, value: unknown): never {
  throw new Error(
    `itf: ${where}: unrecognised encoding ${JSON.stringify(value)}`,
  );
}

export function decodeValue(raw: unknown, where = "$"): ItfValue {
  if (typeof raw === "string" || typeof raw === "boolean") return raw;
  if (typeof raw === "number") {
    return fail(where, raw);
  }
  if (Array.isArray(raw)) {
    return raw.map((item, i) => decodeValue(item, `${where}[${String(i)}]`));
  }
  if (!isPlainObject(raw)) return fail(where, raw);

  if ("#bigint" in raw) {
    const literal = raw["#bigint"];
    if (typeof literal !== "string") return fail(`${where}.#bigint`, literal);
    return BigInt(literal);
  }
  if ("#set" in raw) {
    const elements = raw["#set"];
    if (!Array.isArray(elements)) return fail(`${where}.#set`, elements);
    return {
      kind: "set",
      elements: elements.map((e, i) =>
        decodeValue(e, `${where}.#set[${String(i)}]`),
      ),
    };
  }
  if ("#tup" in raw) {
    const elements = raw["#tup"];
    if (!Array.isArray(elements)) return fail(`${where}.#tup`, elements);
    return {
      kind: "tuple",
      elements: elements.map((e, i) =>
        decodeValue(e, `${where}.#tup[${String(i)}]`),
      ),
    };
  }
  if ("#map" in raw) {
    const entries = raw["#map"];
    if (!Array.isArray(entries)) return fail(`${where}.#map`, entries);
    return {
      kind: "map",
      entries: entries.map((pair, i) => {
        if (!Array.isArray(pair) || pair.length !== 2) {
          return fail(`${where}.#map[${String(i)}]`, pair);
        }
        return [
          decodeValue(pair[0], `${where}.#map[${String(i)}].key`),
          decodeValue(pair[1], `${where}.#map[${String(i)}].value`),
        ] as const;
      }),
    };
  }
  if ("tag" in raw && "value" in raw) {
    const tag = raw["tag"];
    if (typeof tag !== "string") return fail(`${where}.tag`, tag);
    return {
      kind: "variant",
      tag,
      value: decodeValue(raw["value"], `${where}.${tag}`),
    };
  }

  const fields = new Map<string, ItfValue>();
  for (const [key, value] of Object.entries(raw)) {
    if (UNTAGGED_KEYS.has(key)) return fail(where, raw);
    fields.set(key, decodeValue(value, `${where}.${key}`));
  }
  return { kind: "record", fields };
}

export function encodeValue(value: ItfValue): unknown {
  if (typeof value === "bigint") return { "#bigint": value.toString() };
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map(encodeValue);
  switch (value.kind) {
    case "set":
      return { "#set": value.elements.map(encodeValue) };
    case "tuple":
      return { "#tup": value.elements.map(encodeValue) };
    case "map":
      return {
        "#map": value.entries.map(([k, v]) => [encodeValue(k), encodeValue(v)]),
      };
    case "variant":
      return { tag: value.tag, value: encodeValue(value.value) };
    case "record": {
      const out: Record<string, unknown> = {};
      for (const [key, field] of value.fields) out[key] = encodeValue(field);
      return out;
    }
  }
}

export function decodeTrace(raw: unknown): ItfTrace {
  if (!isPlainObject(raw)) return fail("$", raw);
  const meta = raw["#meta"];
  const source =
    isPlainObject(meta) && typeof meta["source"] === "string"
      ? meta["source"]
      : "";
  const varsRaw = raw["vars"];
  if (!Array.isArray(varsRaw) || !varsRaw.every((v) => typeof v === "string")) {
    return fail("$.vars", varsRaw);
  }
  const statesRaw = raw["states"];
  if (!Array.isArray(statesRaw)) return fail("$.states", statesRaw);

  const states = statesRaw.map((state, i) => {
    if (!isPlainObject(state)) return fail(`$.states[${String(i)}]`, state);
    const values = new Map<string, ItfValue>();
    for (const [key, value] of Object.entries(state)) {
      if (key === "#meta") continue;
      values.set(key, decodeValue(value, `$.states[${String(i)}].${key}`));
    }
    return { index: i, values };
  });

  return { source, vars: [...new Set(varsRaw)], states };
}

export function stateValue(state: ItfState, name: string): ItfValue {
  const found = state.values.get(name);
  if (found === undefined) {
    throw new Error(
      `itf: state ${String(state.index)} has no variable ${name}; it has ${[...state.values.keys()].join(", ")}`,
    );
  }
  return found;
}

export function field(value: ItfValue, name: string): ItfValue {
  if (
    typeof value !== "object" ||
    Array.isArray(value) ||
    value.kind !== "record"
  ) {
    throw new Error(
      `itf: expected a record to read ${name} from, got ${describe(value)}`,
    );
  }
  const found = value.fields.get(name);
  if (found === undefined) {
    throw new Error(
      `itf: record has no field ${name}; it has ${[...value.fields.keys()].join(", ")}`,
    );
  }
  return found;
}

export function describe(value: ItfValue): string {
  if (typeof value === "bigint") return `int(${value.toString()})`;
  if (typeof value === "string") return `string(${value})`;
  if (typeof value === "boolean") return `bool(${String(value)})`;
  if (Array.isArray(value)) return `list[${String(value.length)}]`;
  return value.kind === "variant" ? `variant(${value.tag})` : value.kind;
}
