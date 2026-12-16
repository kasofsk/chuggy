// House rules 3, 4 and 5, and the strict-set rules beside them, as one rule
// list over both programs: the root's `eslint.config.js` and the console's
// import it. It lives under the console because nothing there may reach
// outside it, and the root's config is not a module the boundary gate reads.
//
// The strict-set rules are the ones that do not collide with house rule 10,
// each one a place the types already know something the code restates: a
// value stringified without a `toString`, a type argument that is the
// default, a union member another member subsumes, a caught value given a
// type nothing checked.

export const houseRules = {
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
};
