import { notificationKinds } from "../contract/rosters.ts";

export const projectChangeChannel = "chuggy_project_change";

export const projectChangePayload = "";

export const allProjectChangeKinds = [
  ...notificationKinds,
  "Execution",
  "NativeAction",
  "Session",
] as const;

export type ProjectChangeKind = (typeof allProjectChangeKinds)[number];

export const projectChangeRetentionMax = 100_000;
