import pg from "pg";

export interface PostgresListenerLimits {
  readonly reconnectBaseMs: number;
  readonly reconnectMaxMs: number;
}

export const postgresListenerLimitsDefault: PostgresListenerLimits = {
  reconnectBaseMs: 250,
  reconnectMaxMs: 30_000,
};

export interface PostgresListenerWatcher {
  connected(): void;

  lost(): void;

  notified(payload: string): void;
}

export interface PostgresListener {
  open(watcher: PostgresListenerWatcher): void;
  close(): Promise<void>;
}

export type PostgresListen = (client: pg.Client) => Promise<unknown>;

interface ListenerState {
  readonly url: string;
  readonly limits: PostgresListenerLimits;
  readonly listen: PostgresListen;
  watcher: PostgresListenerWatcher | undefined;
  client: pg.Client | undefined;
  connecting: Promise<void> | undefined;
  retry: ReturnType<typeof setTimeout> | undefined;
  attempt: number;
  closed: boolean;
}

export function postgresListenerBackoffMs(
  attempt: number,
  limits: PostgresListenerLimits,
): number {
  const ceiling = Math.min(
    limits.reconnectMaxMs,
    limits.reconnectBaseMs * 2 ** attempt,
  );
  return Math.max(1, Math.round(ceiling / 2 + Math.random() * (ceiling / 2)));
}

function fellOver(state: ListenerState): void {
  if (state.closed) return;
  state.client = undefined;
  state.watcher?.lost();
  if (state.retry !== undefined) return;
  state.attempt += 1;
  state.retry = setTimeout(
    () => {
      state.retry = undefined;
      begin(state);
    },
    postgresListenerBackoffMs(state.attempt, state.limits),
  );
  state.retry.unref();
}

async function connect(state: ListenerState): Promise<void> {
  if (state.closed) return;
  const client = new pg.Client({ connectionString: state.url });
  client.on("error", () => {
    fellOver(state);
  });
  client.on("end", () => {
    fellOver(state);
  });
  client.on("notification", (message) => {
    state.watcher?.notified(message.payload ?? "");
  });
  try {
    await client.connect();
    await state.listen(client);
  } catch {
    await client.end().catch(() => undefined);
    fellOver(state);
    return;
  }
  if (state.closed) {
    await client.end().catch(() => undefined);
    return;
  }
  state.client = client;
  state.attempt = 0;
  state.watcher?.connected();
}

function begin(state: ListenerState): void {
  state.connecting = connect(state).finally(() => {
    state.connecting = undefined;
  });
}

export function postgresListener(
  url: string,
  limits: PostgresListenerLimits,
  listen: PostgresListen,
): PostgresListener {
  const state: ListenerState = {
    url,
    limits,
    listen,
    watcher: undefined,
    client: undefined,
    connecting: undefined,
    retry: undefined,
    attempt: 0,
    closed: false,
  };
  return {
    open: (watcher) => {
      state.watcher = watcher;
      begin(state);
    },
    close: async () => {
      state.closed = true;
      if (state.retry !== undefined) clearTimeout(state.retry);
      state.retry = undefined;
      await state.connecting?.catch(() => undefined);
      const client = state.client;
      state.client = undefined;
      if (client !== undefined) await client.end().catch(() => undefined);
    },
  };
}
