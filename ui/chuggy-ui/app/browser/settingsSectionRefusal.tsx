import type { ReactNode } from "react";

import type { ConsoleWriteRefused } from "../core/consoleWrite.ts";
import { ConsoleWriteRefusedWords } from "./consoleWrite.tsx";
import { Notice } from "./ui/Notice.tsx";
import type { NoticeTone } from "./ui/Notice.tsx";
import type { SettingsSectionRefusal } from "./ui/SettingsSection.tsx";

export function settingsSectionRefusalOf(
  refused: ConsoleWriteRefused | null,
  tone: NoticeTone = "danger",
  before: ReactNode = null,
): SettingsSectionRefusal | undefined {
  if (refused === null) return undefined;
  return {
    at: "Section",
    refused,
    line: (
      <>
        {before}
        <Notice tone={tone} inline>
          <ConsoleWriteRefusedWords refused={refused} />
        </Notice>
      </>
    ),
  };
}
