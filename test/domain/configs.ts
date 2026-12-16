import type { Config } from "../../src/domain/config.ts";

export const modelInstance: Config = {
  nTickets: 3,
  nTasks: 2,
  maxStages: 2,
};

export const CONFIGS: Readonly<Record<string, Config>> = {
  mc_chuggy: modelInstance,
};
