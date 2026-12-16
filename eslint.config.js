import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

import { houseRules } from "./ui/chuggy-ui/lint/houseRules.js";

const ambientCapabilities = [
  { name: "Date", why: "takes time as an argument" },
  { name: "process", why: "reads no environment" },
  { name: "fetch", why: "reaches no network" },
  { name: "setTimeout", why: "schedules nothing" },
  { name: "setInterval", why: "schedules nothing" },
  { name: "setImmediate", why: "schedules nothing" },
  { name: "queueMicrotask", why: "schedules nothing" },
  { name: "crypto", why: "takes identifiers as arguments" },
  { name: "performance", why: "reads no clock" },
  { name: "structuredClone", why: "builds its own values" },
];

const noAmbientGlobals = (subject, because = "") => [
  "error",
  ...ambientCapabilities.map(({ name, why }) => ({
    name,
    message: `${subject} ${why}${because}.`,
  })),
];

const noAmbientDraws = (subject, because = "") => [
  "error",
  {
    object: "Math",
    property: "random",
    message: `${subject} takes its draws as arguments${because}.`,
  },
];

const actorDeterministic =
  ": every step is a function of its state and named picks, which is what makes crashing at every observable seam exhaustive";
const interpreterPortsOnly =
  ": its ports are its capabilities, and one reached past them is one no port declares and no adapter answers";
const contractDeterministic =
  ": its parsers run in the browser and on the server, and both must read the same answer";

const charsMaxComparedByLength = [
  {
    selector:
      "BinaryExpression[operator=/^(<|<=|>|>=)$/][left.type='MemberExpression'][left.property.name='length'][right.type='Identifier'][right.name=/[cC]harsMax$/]",
    message:
      "a *CharsMax bound counts code points, as zod's .max() and PostgreSQL's length() do, and .length counts UTF-16 units: compare textCodePointsCount(value), not .length.",
  },
  {
    selector:
      "BinaryExpression[operator=/^(<|<=|>|>=)$/][right.type='MemberExpression'][right.property.name='length'][left.type='Identifier'][left.name=/[cC]harsMax$/]",
    message:
      "a *CharsMax bound counts code points, as zod's .max() and PostgreSQL's length() do, and .length counts UTF-16 units: compare textCodePointsCount(value), not .length.",
  },
];

const adapterQueriesTagged = (runtimeExemption) => [
  "error",
  {
    selector:
      "CallExpression[callee.property.name='query'][arguments.0.type='TemplateLiteral']",
    message:
      "adapter queries are sql-tagged: an untagged template is invisible to check-queries.",
  },
  {
    selector:
      "CallExpression[callee.property.name='query'][arguments.0.type='TaggedTemplateExpression']:not([arguments.0.tag.name='sql'])",
    message:
      "adapter queries use the sql tag from @ts-safeql/sql-tag; another tag is not checked.",
  },
  {
    selector:
      "CallExpression[callee.property.name='query'][arguments.0.type='TaggedTemplateExpression'][arguments.length>1]",
    message:
      "sql-tagged queries pass no separate values: pg would replace the checked tag's values.",
  },
  {
    selector:
      "CallExpression[callee.property.name='query'][arguments.0.type='Literal']:not([arguments.0.value=/^(BEGIN|COMMIT|ROLLBACK|BEGIN ISOLATION LEVEL [A-Z ]+|SET TRANSACTION [A-Z, ]+)$/])",
    message:
      "adapter queries are sql-tagged: a plain string is invisible to check-queries. Transaction control is the exemption.",
  },
  {
    selector: `CallExpression[callee.property.name='query'][arguments.0.type!='Literal'][arguments.0.type!='TemplateLiteral'][arguments.0.type!='TaggedTemplateExpression']${runtimeExemption}`,
    message: "a query assembled at runtime cannot be checked.",
  },
  {
    selector:
      "CallExpression[callee.property.name='query']:not([callee.object.name=/^(client|pool)$/])",
    message:
      "check-queries reads the queries on the client and pool handles; one on another handle is checked by nothing.",
  },
];

export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "model/**",
      "docs/**",
      ".chug/**",
      ".claude/**",
      "ui/chuggy-ui/**",
    ],
  },
  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      ...houseRules,
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            {
              from: "package",
              package: "node:test",
              name: [
                "test",
                "it",
                "describe",
                "before",
                "after",
                "beforeEach",
                "afterEach",
              ],
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-globals": noAmbientGlobals("house rule 2: the domain"),
      "no-restricted-properties": noAmbientDraws("house rule 2: the domain"),
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*", "fs", "path", "os", "http*", "crypto"],
              message: "house rule 2: the domain imports no platform module.",
            },
            {
              group: ["../*", "../../*"],
              message:
                "house rule 2: a relative import leaving src/domain/ points outward. The graph rule is check-boundaries.sh.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/actor/**/*.ts"],
    rules: {
      "no-restricted-globals": noAmbientGlobals(
        "the journaled actor",
        actorDeterministic,
      ),
      "no-restricted-properties": noAmbientDraws(
        "the journaled actor",
        actorDeterministic,
      ),
    },
  },
  {
    files: ["src/interpreter/**/*.ts"],
    rules: {
      "no-restricted-globals": noAmbientGlobals(
        "the interpreter",
        interpreterPortsOnly,
      ),
      "no-restricted-properties": noAmbientDraws(
        "the interpreter",
        interpreterPortsOnly,
      ),
    },
  },
  {
    files: ["src/contract/**/*.ts"],
    rules: {
      "no-restricted-globals": noAmbientGlobals(
        "the public contract",
        contractDeterministic,
      ),
      "no-restricted-properties": noAmbientDraws(
        "the public contract",
        contractDeterministic,
      ),
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["src/adapters/postgres/**/*.ts"],
    rules: { "no-restricted-syntax": ["error", ...charsMaxComparedByLength] },
  },
  {
    files: ["src/adapters/postgres/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        ...adapterQueriesTagged(""),
        ...charsMaxComparedByLength,
      ],
    },
  },
  {
    files: ["src/adapters/postgres/pool.ts"],
    rules: {
      "no-restricted-syntax": [
        ...adapterQueriesTagged(
          ":not([arguments.0.name=/^(statement|migrationLedger)$/])",
        ),
        ...charsMaxComparedByLength,
      ],
    },
  },
  {
    files: ["src/contract/configurationDocument.ts"],
    rules: { "no-control-regex": "off" },
  },
  {
    files: ["src/contract/repositoryConfigurationReadiness.ts"],
    rules: { "no-restricted-syntax": "off" },
  },
  ...(process.env.CHUG_SAFEQL_DATABASE_URL
    ? [
        {
          files: ["src/adapters/postgres/**/*.ts"],
          plugins: {
            "@ts-safeql": {
              rules: (await import("@ts-safeql/eslint-plugin")).rules,
            },
          },
          rules: {
            "@ts-safeql/check-sql": [
              "error",
              {
                connections: [
                  {
                    databaseUrl: process.env.CHUG_SAFEQL_DATABASE_URL,
                    targets: [
                      {
                        wrapper: { regex: "(client|pool)\\.query" },
                        transform: [
                          ["(?<=: )null \\| unknown(?=;| })", "unknown"],
                        ],
                      },
                    ],
                    overrides: { types: { json: "unknown", jsonb: "unknown" } },
                  },
                ],
              },
            ],
          },
        },
      ]
    : []),
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: { process: "readonly" },
      parserOptions: { projectService: false },
    },
  },
  {
    files: ["**/*.cjs"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        module: "writable",
        require: "readonly",
        __dirname: "readonly",
      },
      parserOptions: { projectService: false },
    },
  },
);
