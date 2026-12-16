import type {
  SessionStoreObject,
  SessionStoreReadPort,
} from "../../src/interpreter/sessionStore.ts";

export interface SessionStoreDouble extends SessionStoreReadPort {
  put(object: SessionStoreObject, content: string): void;
}

export function sessionStoreDouble(): SessionStoreDouble {
  const held = new Map<string, string>();
  const key = (object: SessionStoreObject): string =>
    [
      object.partition.tenant,
      object.partition.project,
      object.session,
      object.stream,
      object.batch,
    ].join("/");
  return {
    put: (object, content) => {
      held.set(key(object), content);
    },
    readBatch: (object) => {
      const content = held.get(key(object));
      return Promise.resolve(
        content === undefined
          ? ({ read: "NotFound" } as const)
          : ({ read: "Content", content } as const),
      );
    },
  };
}

export function sessionStoreEntryLine(index: number): string {
  return JSON.stringify({
    type: "user",
    uuid: `entry-${String(index)}`,
    ...(index === 1 ? {} : { parentUuid: `entry-${String(index - 1)}` }),
    message: { role: "user", content: "one" },
  });
}
