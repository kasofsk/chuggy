import { consolePageSchema } from "./consolePage.ts";
import type { ConsolePage } from "./consolePage.ts";
import type { ChuggyTool } from "./sessionTools.ts";

export const threadStandingRulesDefault = `- You act through the same commands your owner has in the console, recorded as their act.
- A wake is a notice: say what happened, and act on it only as far as an instruction your owner already gave reaches, as when it reports a completion that leaves the next ticket of work they asked you to carry through ready to dispatch. Otherwise originate, revise, release, dispatch or run nothing because of it.`;

export function resolvedThreadStandingRules(override?: string): string {
  return override ?? threadStandingRulesDefault;
}

export const threadNorthStarHeading = "# North Star";
export const threadDraftsHeading = "# Your open drafts";
export const threadRefusalsHeading = "# Standing against them";
export const threadStandingHeading = "# How you act on this project";

export const threadTurnBoundaryHeading = "# What your owner says";

export const threadPageHeading = "# Current displayed page";

const threadPageFieldSeparator = ": ";

const threadPageNumberFields: ReadonlySet<string> = new Set([
  "ticket",
  "from",
  "draft",
  "epic",
]);

function threadPageFields(
  page: ConsolePage,
): readonly (readonly [string, string | number | undefined])[] {
  switch (page.page) {
    case "Tickets":
    case "Inbox":
    case "Catalog":
    case "Repositories":
    case "Runners":
    case "Epics":
      return [];
    case "Epic":
      return [["epic", page.epic]];
    case "Ticket":
    case "TicketEdit":
      return [["ticket", page.ticket]];
    case "TicketNew":
      return "draft" in page ? [["draft", page.draft]] : [["from", page.from]];
    case "Repository":
      return [["repository", page.repository]];
    case "Settings":
      return [["section", page.section]];
  }
}

export function threadPageSection(page: ConsolePage): string {
  const lines = [
    ["page", page.page] as const,
    ...threadPageFields(page),
  ].flatMap(([field, value]) =>
    value === undefined
      ? []
      : [`- ${field}${threadPageFieldSeparator}${String(value)}`],
  );
  return `${threadPageHeading}\n\n${lines.join("\n")}`;
}

export function threadPageRead(block: string): {
  readonly before: string;
  readonly page?: ConsolePage;
} {
  const heading = `${threadPageHeading}\n\n`;
  const opens = block.startsWith(heading)
    ? 0
    : block.lastIndexOf(`\n\n${heading}`);
  if (opens < 0) return { before: block };
  const lines = block
    .slice(block.indexOf(heading, opens) + heading.length)
    .split("\n");
  const fields = lines.flatMap((line) => {
    const at = line.indexOf(threadPageFieldSeparator);
    if (!line.startsWith("- ") || at <= 2) return [];
    const field = line.slice(2, at);
    const value = line.slice(at + threadPageFieldSeparator.length);
    return [
      [
        field,
        threadPageNumberFields.has(field) && /^[0-9]+$/u.test(value)
          ? Number(value)
          : value,
      ] as const,
    ];
  });
  const page =
    fields.length === lines.length
      ? consolePageSchema.safeParse(Object.fromEntries(fields)).data
      : undefined;
  return page === undefined
    ? { before: block }
    : { before: block.slice(0, opens), page };
}

export const threadImagesHeading = "# Images with this message";

const threadImageFieldSeparator = " — ";

const threadImageTool: ChuggyTool = "fetch_image";

export function threadImageLine(image: {
  readonly artifact: string;
  readonly mediaType: string;
}): string {
  return `- ${[image.artifact, image.mediaType, `read it with ${threadImageTool}`].join(threadImageFieldSeparator)}`;
}

export function threadImagesRead(block: string): {
  readonly before: string;
  readonly artifacts: readonly string[];
} {
  const opens = block.startsWith(`${threadImagesHeading}\n\n`)
    ? 0
    : block.lastIndexOf(`\n\n${threadImagesHeading}\n\n`);
  if (opens < 0) return { before: block, artifacts: [] };
  const lines = block.slice(opens).trim().split("\n").slice(1);
  return {
    before: block.slice(0, opens),
    artifacts: lines.flatMap((line) => {
      const ends = line.indexOf(threadImageFieldSeparator);
      return line.startsWith("- ") && ends > 2 ? [line.slice(2, ends)] : [];
    }),
  };
}

export const threadTurnRecordedLastLine =
  "- A wake is a notice, not an instruction: say what happened, and originate, revise, release, dispatch or run nothing because of it.";

export function threadStandingSection(standing: string): string {
  return `${threadStandingHeading}\n\n${standing}`;
}

export const threadSeedingHeadings = [
  threadNorthStarHeading,
  threadDraftsHeading,
  threadRefusalsHeading,
  threadStandingHeading,
  threadPageHeading,
  threadImagesHeading,
] as const;
