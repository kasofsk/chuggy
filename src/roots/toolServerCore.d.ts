declare module "@chuggy/worker-core/hostedTools.mjs" {
  import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
  import type { z } from "zod";

  const hostedToolContextBrand: unique symbol;

  export interface HostedToolContext {
    readonly [hostedToolContextBrand]: true;
  }

  export function hostedToolContext(input: {
    readonly site: string;
    readonly api: string;
    readonly version: string;
    readonly bearer: string;
  }): HostedToolContext;

  export function hostedToolServer(
    context: HostedToolContext,
    sdk: { readonly McpServer: typeof McpServer; readonly z: typeof z },
  ): McpServer;
}
