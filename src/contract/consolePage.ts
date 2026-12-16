import { z } from "zod";

import {
  isBoundedText,
  repositoryIdentityCharsMax,
  ticketNumberSchema,
} from "./http.ts";

export const consolePageSettingsSections = [
  "ProjectLead",
  "ProjectPlacement",
  "ProjectPools",
  "ProjectPermissions",
  "ProjectAccessTokens",
  "WorkspacePeople",
  "WorkspaceAccounts",
  "WorkspacePermissions",
  "WorkspaceRunners",
  "WorkspaceUsage",
  "SiteWorkspaces",
  "SitePermissions",
] as const;
export type ConsolePageSettingsSection =
  (typeof consolePageSettingsSections)[number];

const consolePageRepositorySchema = z
  .string()
  .refine(
    (value) =>
      isBoundedText(value, repositoryIdentityCharsMax) &&
      !/\p{Cc}/u.test(value),
  );

export const consolePageSchema = z.union([
  z.strictObject({ page: z.literal("Tickets") }),
  z.strictObject({ page: z.literal("Ticket"), ticket: ticketNumberSchema }),
  z.strictObject({ page: z.literal("TicketEdit"), ticket: ticketNumberSchema }),
  z.strictObject({
    page: z.literal("TicketNew"),
    from: ticketNumberSchema.optional(),
  }),
  z.strictObject({ page: z.literal("TicketNew"), draft: ticketNumberSchema }),
  z.strictObject({ page: z.literal("Inbox") }),
  z.strictObject({ page: z.literal("Catalog") }),
  z.strictObject({ page: z.literal("Repositories") }),
  z.strictObject({
    page: z.literal("Repository"),
    repository: consolePageRepositorySchema,
  }),
  z.strictObject({ page: z.literal("Runners") }),
  z.strictObject({ page: z.literal("Epics") }),
  z.strictObject({ page: z.literal("Epic"), epic: ticketNumberSchema }),
  z.strictObject({
    page: z.literal("Settings"),
    section: z.enum(consolePageSettingsSections).optional(),
  }),
]);

export type ConsolePage = z.infer<typeof consolePageSchema>;
