// The console's own lint, because the root's is scoped to a tree this
// directory is not in: `eslint.config.js` at the root gives browser globals to
// `ui/**/*.js` and takes its type-aware program from the root `tsconfig.json`,
// and this console is TypeScript outside that program. So the root declines
// this directory and what runs over it is here, reached by `npm run lint`,
// which is what `.chug/tasks/check-console.sh` calls.
//
// THE HOUSE RULES THAT ARE ESLINT'S ARE RESTATED, NOT INHERITED. Rules 3, 4
// and 5 are stated at the root in the config that enforces them, and a second
// config enforcing them over a second program is the same rule applied twice
// rather than a second version of it: a console exempt from exhaustive
// switching or the function-length cap would be exempt for no reason anyone
// could state.
//
// `no-undef` IS OFF AND `tsconfig.json`'s `lib` IS WHAT REPLACES IT. The root
// keeps a hand-written roster of browser globals because its console is
// JavaScript that no program typechecks with a DOM library. This one is
// typechecked against `["es2023", "dom", "dom.iterable"]` and nothing else, so
// a capability outside that list is a compile error with a better message, and
// `no-undef` over TypeScript reports every ambient type as undefined.

import eslint from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

import { copyPlugin } from "./lint/copyText.js";

// A later block setting `no-restricted-syntax` replaces this list for the
// files it matches, so it spreads this list into its own.
const consoleQueriesKept = [
  {
    selector: "MemberExpression[property.name='removeQueries']",
    message:
      "removing an entry unmounts what is drawn from it, and what a reader typed there with it; invalidate it instead, which keeps what is drawn until the answer lands",
  },
  {
    selector: "MemberExpression[property.name='resetQueries']",
    message:
      "resetting an entry unmounts what is drawn from it, and what a reader typed there with it; invalidate it instead, which keeps what is drawn until the answer lands",
  },
];

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        project: [
          "./tsconfig.json",
          "./tsconfig.tools.json",
          "./tsconfig.rendered.json",
          "./tsconfig.terminal.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-undef": "off",
      /* jscpd:ignore-start — house rules 3, 4 and 5 restated over a second program, not a second version of them */
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        {
          allowDefaultCaseForExhaustiveSwitch: true,
          requireDefaultForNonUnion: true,
        },
      ],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "max-lines-per-function": [
        "error",
        { max: 70, skipBlankLines: true, skipComments: true, IIFEs: true },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-base-to-string": "error",
      "@typescript-eslint/no-unsafe-unary-minus": "error",
      "@typescript-eslint/no-duplicate-type-constituents": "error",
      "@typescript-eslint/no-redundant-type-constituents": "error",
      "@typescript-eslint/use-unknown-in-catch-callback-variable": "error",
      "@typescript-eslint/no-unnecessary-type-arguments": "error",
      "@typescript-eslint/no-confusing-void-expression": "error",
      eqeqeq: ["error", "always"],
      /* jscpd:ignore-end — the rule list above is the root's, deliberately */
    },
  },
  {
    files: ["app/**/*.ts", "app/**/*.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...consoleQueriesKept],
    },
  },
  // What a reader is shown is the copy catalog's, and no file opts out:
  // `.chug/tasks/check-comments.sh` refuses any disable of this rule.
  {
    files: ["app/**/*.tsx"],
    plugins: { copy: copyPlugin },
    rules: { "copy/no-literal-text": "error" },
  },
  {
    files: ["app/**/*.ts", "app/**/*.tsx"],
    ignores: ["app/browser/ports.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "localStorage",
          message:
            "storage is reached through `persistentStore` in `app/browser/ports.ts`, because a browser that refuses storage throws on the first touch of it and the ports answer that",
        },
        {
          name: "sessionStorage",
          message:
            "storage is reached through `transientStore` in `app/browser/ports.ts`, because a browser that refuses storage throws on the first touch of it and the ports answer that",
        },
      ],
      "no-restricted-properties": [
        "error",
        ...["window", "globalThis"].flatMap((object) => [
          {
            object,
            property: "localStorage",
            message:
              "storage is reached through `persistentStore` in `app/browser/ports.ts`, because a browser that refuses storage throws on the first touch of it and the ports answer that",
          },
          {
            object,
            property: "sessionStorage",
            message:
              "storage is reached through `transientStore` in `app/browser/ports.ts`, because a browser that refuses storage throws on the first touch of it and the ports answer that",
          },
        ]),
        {
          object: "document",
          property: "cookie",
          message:
            "cookies are reached through `cookiesRead` and `cookieWritten` in `app/browser/ports.ts`",
        },
      ],
    },
  },
  // What a new holder would keep is a slice's. These four subscribe to what
  // the store cannot hold: the session, the viewport, the query cache and a
  // write's own progress.
  {
    files: ["app/**/*.ts", "app/**/*.tsx"],
    ignores: [
      "app/browser/session.tsx",
      "app/browser/shell/viewport.ts",
      "app/browser/api.ts",
      "app/browser/consoleWrite.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react",
              importNames: ["useSyncExternalStore"],
              message:
                "state a component does not own is a slice's, read through `useConsoleSelector` in `app/browser/store.ts`",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        ...consoleQueriesKept,
        {
          selector: "MemberExpression[property.name='useSyncExternalStore']",
          message:
            "state a component does not own is a slice's, read through `useConsoleSelector` in `app/browser/store.ts`",
        },
      ],
    },
  },
  {
    files: ["tools/rendered/driver.ts"],
    rules: { "no-empty-pattern": "off" },
  },
  // This file, which no program of the console's typechecks and which runs on
  // Node rather than in a browser.
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { parserOptions: { project: false } },
  },
);
