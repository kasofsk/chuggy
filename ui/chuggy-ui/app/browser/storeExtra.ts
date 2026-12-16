import type { QueryClient } from "@tanstack/react-query";

import type { ApiPorts } from "../core/apiRequest.ts";
import type { ConversationAttachment } from "../core/conversationAttachments.ts";

export interface ConsoleServices {
  readonly ports: ApiPorts;
  readonly client: QueryClient;
}

export type ThreadSendFlight = Promise<string | undefined>;

export interface ThreadSendsCarried {
  readonly images: Map<string, readonly ConversationAttachment[]>;
  readonly flights: Map<string, ThreadSendFlight>;
  readonly uploaded: WeakMap<
    ConversationAttachment,
    { readonly project: string; readonly artifact: string }
  >;
}

export interface ConsoleExtra extends ConsoleServices {
  readonly threadSends: ThreadSendsCarried;
}

export function threadSendsCarriedMade(): ThreadSendsCarried {
  return {
    images: new Map(),
    flights: new Map(),
    uploaded: new WeakMap(),
  };
}
