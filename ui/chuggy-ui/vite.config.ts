/**
 * The console's build, its dev server and its suite runner.
 *
 * The dev server is the setting with a reason outside this file: `src/contract/`
 * is imported from outside this root, so the root above has to be readable or
 * the console will not start. The rest is the shape of the console — React, a
 * suite runner with a document, and suites that live in one directory. What the
 * production build emits is held to the policy the web image serves it under by
 * `scripts/check-console-policy.ts`, which the `build` script runs.
 *
 * `execArgv` is the other setting with a reason outside this file. Node now
 * defines `localStorage` on its own global, as a getter that yields undefined
 * unless a storage file was named, and the suite runner only copies a document
 * property onto the global when the global lacks it.
 * A suite would then read Node's undefined where it expects the document's
 * storage. Leaving Node's web storage off is what keeps the runner on the
 * document's, on every Node line the suites run under.
 *
 * `CHUG_UI_UPSTREAM` is what turns this dev server into a console of a running
 * installation, and it names one: the origin serving that installation's
 * `/api/v1`, `/access/v1` and `/agreements/v1`. Unset, none of it is
 * installed and `vite` serves the console as it always did. Beside it,
 * `CHUG_UI_AGREEMENTS` set to `true` puts `agreements` in the `/config.json`
 * served. `ui/chuggy-ui/dev/README.md` is the procedure and holds the
 * installation's values; what is here is only the mechanism.
 */

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Connect, Plugin, ProxyOptions } from "vite";
import { configDefaults, defineConfig } from "vitest/config";

const upstream = process.env["CHUG_UI_UPSTREAM"];
const issuer = process.env["CHUG_UI_ISSUER"] ?? "";
const audience = process.env["CHUG_UI_AUDIENCE"] ?? "";
const clientId = process.env["CHUG_UI_CLIENT_ID"] ?? "";
const agreements = process.env["CHUG_UI_AGREEMENTS"] === "true";

/**
 * The markdown parser's reader of named references, as the build that looks a
 * name up in a table. A bundle for a browser is otherwise handed the build
 * that has a detached element parse the name as markup, and this console
 * parses no markup from a string.
 */
const namedReferences = decodeURIComponent(
  new URL(import.meta.resolve("decode-named-character-reference")).pathname,
);

/**
 * The suites that run on Node rather than in a document: the lint's, which
 * runs where the linter does, and some of the setup program's.
 */
const nodeSuites = [
  "./test/consoleQueriesRestricted.test.ts",
  "./test/copyLint.test.ts",
  "./test/setupAgreement.test.ts",
  "./test/setupBind.test.ts",
  "./test/setupCopy.test.ts",
  "./test/setupMerge.test.ts",
  "./test/setupMore.test.ts",
  "./test/setupServe.test.ts",
  "./test/setupTicket.test.ts",
  "./test/setupUsage.test.ts",
];

const issuerPrefix = "/issuer";
const discoveryPath = "/.well-known/openid-configuration";

type Middleware = Connect.NextHandleFunction;

/** The browser's own address, so a console reached on any port configures. */
function requestOrigin(request: Parameters<Middleware>[0]): string {
  return `http://${request.headers.host ?? "localhost"}`;
}

function sendJson(
  response: Parameters<Middleware>[1],
  status: number,
  body: unknown,
): void {
  response.statusCode = status;
  response.setHeader("content-type", "application/json");
  response.setHeader("cache-control", "no-store");
  response.end(JSON.stringify(body));
}

/**
 * The installation's configuration and its issuer, answered from this origin.
 *
 * A localhost origin is not on the issuer's CORS list and discovery carries no
 * client id for a registration to widen, so the endpoints a browser fetches
 * are moved here and the authorization endpoint, a navigation, is left the
 * issuer's own.
 */
function localInstallation(): Plugin {
  return {
    name: "chuggy-local-installation",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/config.json", (request, response) => {
        sendJson(response, 200, {
          issuer: `${requestOrigin(request)}${issuerPrefix}`,
          clientId,
          audience,
          redirectUri: `${requestOrigin(request)}/auth/callback`,
          scopes: ["openid", "offline_access"],
          ...(agreements ? { agreements } : {}),
        });
      });
      server.middlewares.use(
        `${issuerPrefix}${discoveryPath}`,
        (request, response) => {
          void (async () => {
            const origin = requestOrigin(request);
            try {
              const discovered = await fetch(`${issuer}${discoveryPath}`);
              const document: unknown = await discovered.json();
              sendJson(response, 200, {
                ...(document as Record<string, unknown>),
                issuer: `${origin}${issuerPrefix}`,
                token_endpoint: `${origin}${issuerPrefix}/oauth2/token`,
                revocation_endpoint: `${origin}${issuerPrefix}/oauth2/revoke`,
              });
            } catch (reason) {
              sendJson(response, 502, {
                error: `the issuer ${issuer} answered nothing: ${String(reason)}`,
              });
            }
          })();
        },
      );
    },
  };
}

/** The prefixes the installation answers on this origin. */
const upstreamPrefixes = ["/api/v1", "/access/v1", "/agreements/v1"] as const;

/** Only `/oauth2` is proxied, so the rewritten discovery is never shadowed. */
function proxy(): Record<string, ProxyOptions> {
  return {
    ...Object.fromEntries(
      upstreamPrefixes.map((prefix) => [
        prefix,
        { target: upstream ?? "", changeOrigin: true },
      ]),
    ),
    [`${issuerPrefix}/oauth2`]: {
      target: issuer,
      changeOrigin: true,
      rewrite: (path: string) => path.slice(issuerPrefix.length),
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(upstream === undefined ? [] : [localInstallation()]),
  ],
  resolve: {
    alias: { "decode-named-character-reference": namedReferences },
  },
  /** The worker that colours code is a module like the page's own, so its
   * chunk is emitted as one. */
  worker: { format: "es" },
  server: {
    fs: { allow: ["../.."] },
    ...(upstream === undefined ? {} : { proxy: proxy() }),
  },
  test: {
    execArgv: ["--no-experimental-webstorage"],
    setupFiles: ["./test/timersDrained.ts"],
    /** A sheet the runner reaches by import is emptied, and one a suite asks
     * for as `?raw` is text to read rather than styles to apply. */
    css: { include: [/\.css\?raw$/u] },
    /**
     * THE PER-TEST CAP IS SIZED FOR THE BUILDER, NOT A KEYBOARD: the roster
     * also runs inside the worker image's build, where vitest runs the whole
     * suite's files against each other on the profile's few CPUs, and the
     * model walk past what a pane keeps went over vitest's default there
     * while passing here in a fraction of it, as the reader's walk of every
     * moment a text is written went over the cap first set for it. What the
     * cap is for is a test that hangs, and a hang is still caught at this one.
     */
    testTimeout: 300_000,
    projects: [
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
          exclude: [...configDefaults.exclude, ...nodeSuites],
        },
      },
      {
        extends: true,
        test: { name: "node", environment: "node", include: nodeSuites },
      },
    ],
  },
});
