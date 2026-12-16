import type {
  AccessShadowObservation,
  AccessShadowSink,
} from "../../src/interpreter/accessShadow.ts";

export interface AccessShadowRecording extends AccessShadowSink {
  readonly observations: AccessShadowObservation[];
  until(count: number): Promise<void>;
}

export function accessShadowRecording(): AccessShadowRecording {
  const observations: AccessShadowObservation[] = [];
  const waiting: { count: number; done: () => void }[] = [];
  return {
    observations,
    observed: (observation) => {
      observations.push(observation);
      for (const wait of waiting.splice(0))
        if (observations.length >= wait.count) wait.done();
        else waiting.push(wait);
    },
    close: () => undefined,
    until: (count) =>
      observations.length >= count
        ? Promise.resolve()
        : new Promise((done) => {
            waiting.push({ count, done });
          }),
  };
}
