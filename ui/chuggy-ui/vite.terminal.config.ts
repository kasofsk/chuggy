import { defineConfig } from "vite";
import type { Plugin } from "vite";

import { setupProgramPath } from "./app/core/setupProgram.ts";

const builtinPrefix = "node:";

const standInModule = "__vite-browser-external";

function selfContained(): Plugin {
  return {
    name: "chuggy-setup-self-contained",
    generateBundle(_options, bundle) {
      const files = Object.values(bundle);
      if (files.length !== 1) this.error("the setup program is not one file");
      for (const file of files) {
        if (file.type !== "chunk") continue;
        if (file.moduleIds.some((id) => id.includes(standInModule)))
          this.error(
            `the setup program names a module of Node's without the ${builtinPrefix} prefix, so it carries a stand-in for it`,
          );
        const foreign = [...file.imports, ...file.dynamicImports].filter(
          (name) => !name.startsWith(builtinPrefix),
        );
        if (foreign.length > 0)
          this.error(
            `the setup program imports what is not Node's: ${foreign.join(", ")}`,
          );
      }
    },
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [selfContained()],
  build: {
    target: "es2020",
    emptyOutDir: false,
    minify: false,
    copyPublicDir: false,
    lib: {
      entry: "terminal/main.ts",
      formats: ["es"],
      fileName: () => setupProgramPath.slice(1),
    },
    rollupOptions: { external: [new RegExp(`^${builtinPrefix}`, "u")] },
  },
});
