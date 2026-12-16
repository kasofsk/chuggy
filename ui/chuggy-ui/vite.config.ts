import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Connect, Plugin, ProxyOptions } from "vite";
import { configDefaults, defineConfig } from "vitest/config";

const upstream = process.env["CHUG_UI_UPSTREAM"];
const issuer = process.env["CHUG_UI_ISSUER"] ?? "";
const audience = process.env["CHUG_UI_AUDIENCE"] ?? "";
const clientId = process.env["CHUG_UI_CLIENT_ID"] ?? "";
const agreements = process.env["CHUG_UI_AGREEMENTS"] === "true";

const namedReferences = decodeURIComponent(
  new URL(import.meta.resolve("decode-named-character-reference")).pathname,
);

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

const upstreamPrefixes = ["/api/v1", "/access/v1", "/agreements/v1"] as const;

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
  worker: { format: "es" },
  server: {
    fs: { allow: ["../.."] },
    ...(upstream === undefined ? {} : { proxy: proxy() }),
  },
  test: {
    execArgv: ["--no-experimental-webstorage"],
    setupFiles: ["./test/timersDrained.ts"],
    css: { include: [/\.css\?raw$/u] },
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
