import type {
  ProjectStreamTimer,
  ProjectStreamTimers,
} from "../../interpreter/projectStream.ts";

export const systemStreamTimers: ProjectStreamTimers = {
  repeat: (everyMs, tick) => {
    const handle = setInterval(tick, everyMs);
    handle.unref();
    return {
      cancel: () => {
        clearInterval(handle);
      },
    } satisfies ProjectStreamTimer;
  },
  once: (afterMs, tick) => {
    const handle = setTimeout(tick, afterMs);
    handle.unref();
    return {
      cancel: () => {
        clearTimeout(handle);
      },
    } satisfies ProjectStreamTimer;
  },
  nowMs: () => Date.now(),
};
