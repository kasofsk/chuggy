import { z } from "zod";

import {
  contractVersionRefusalSchema,
  contractVersionRefusalStatus,
} from "./workerContract.ts";

export type WorkerPlaneAnswer = z.ZodType | "empty" | "bytes";

export type WorkerPlaneAnswers<Name extends string> = Readonly<
  Record<Name, Readonly<Record<number, WorkerPlaneAnswer>>>
>;

export function workerPlaneAnswersRefusingVersions<Name extends string>(
  answers: WorkerPlaneAnswers<Name>,
): WorkerPlaneAnswers<Name> {
  return Object.fromEntries(
    Object.entries<Readonly<Record<number, WorkerPlaneAnswer>>>(answers).map(
      ([route, statuses]): [
        string,
        Readonly<Record<number, WorkerPlaneAnswer>>,
      ] => {
        const own = statuses[contractVersionRefusalStatus];
        if (own === "empty" || own === "bytes")
          throw new Error(`${route} answers the refusal's status with no body`);
        return [
          route,
          {
            ...statuses,
            [contractVersionRefusalStatus]:
              own === undefined
                ? contractVersionRefusalSchema
                : z.union([contractVersionRefusalSchema, own]),
          },
        ];
      },
    ),
  ) as WorkerPlaneAnswers<Name>;
}
