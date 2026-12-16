import eslint from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

import { copyPlugin } from "./lint/copyText.js";
import { houseRules } from "./lint/houseRules.js";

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
      ...houseRules,
    },
  },
  {
    files: ["app/**/*.ts", "app/**/*.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...consoleQueriesKept],
    },
  },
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
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { parserOptions: { project: false } },
  },
);
