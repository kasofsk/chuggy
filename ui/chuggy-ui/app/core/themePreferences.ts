import {
  builtInThemeDefault,
  builtInThemeIds,
  builtInThemes,
} from "../../../../src/contract/appearance.ts";
import type {
  ThemeChoice,
  ThemeDocument,
  ThemeLayer,
} from "../../../../src/contract/appearance.ts";
import type {
  OwnedThemeResponse,
  ProjectAppearanceResponse,
} from "../../../../src/contract/responses.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { failureWords } from "./failureWords.ts";

export const themePickerProjectDefault = "project-default";

export interface ThemePickerOption {
  readonly key: string;
  readonly choice: ThemeChoice;
  readonly theme: ThemeDocument;
}

export function themePickerKeyOf(choice: ThemeChoice): string {
  switch (choice.kind) {
    case "BuiltIn":
      return `built-in:${choice.theme}`;
    case "Owned":
      return `owned:${String(choice.theme)}`;
  }
}

export function themePickerOptions(
  owned: readonly OwnedThemeResponse[],
): readonly ThemePickerOption[] {
  const choices: readonly (readonly [ThemeChoice, ThemeDocument])[] = [
    ...builtInThemeIds.map((theme): [ThemeChoice, ThemeDocument] => [
      { kind: "BuiltIn", theme },
      builtInThemes[theme],
    ]),
    ...owned.map((held): [ThemeChoice, ThemeDocument] => [
      { kind: "Owned", theme: held.theme },
      held.document,
    ]),
  ];
  return choices.map(([choice, theme]) => ({
    key: themePickerKeyOf(choice),
    choice,
    theme,
  }));
}

function themeResolvedDocument(
  choice: ThemeChoice | undefined,
  owned: readonly OwnedThemeResponse[],
): ThemeDocument | undefined {
  if (choice === undefined) return undefined;
  switch (choice.kind) {
    case "BuiltIn":
      return builtInThemes[choice.theme];
    case "Owned":
      return owned.find((held) => held.theme === choice.theme)?.document;
  }
}

export function themeResolvedOf(
  layers: ProjectAppearanceResponse["layers"],
  owned: readonly OwnedThemeResponse[],
): ProjectAppearanceResponse {
  const override = themeResolvedDocument(layers.override, owned);
  const global = themeResolvedDocument(layers.global, owned);
  const kept: ProjectAppearanceResponse["layers"] = {
    ...(override === undefined || layers.override === undefined
      ? {}
      : { override: layers.override }),
    ...(layers.projectDefault === undefined
      ? {}
      : { projectDefault: layers.projectDefault }),
    ...(global === undefined || layers.global === undefined
      ? {}
      : { global: layers.global }),
  };
  const [theme, layer]: readonly [ThemeDocument, ThemeLayer] =
    override !== undefined
      ? [override, "ProjectOverride"]
      : layers.projectDefault !== undefined
        ? [layers.projectDefault, "ProjectDefault"]
        : global !== undefined
          ? [global, "Global"]
          : [builtInThemes[builtInThemeDefault], "BuiltInDefault"];
  return { theme, layer, layers: kept };
}

export function themeOverrideChosen(
  appearance: ProjectAppearanceResponse,
  override: ThemeChoice | undefined,
  owned: readonly OwnedThemeResponse[],
): ProjectAppearanceResponse {
  const { projectDefault, global } = appearance.layers;
  return themeResolvedOf(
    {
      ...(override === undefined ? {} : { override }),
      ...(projectDefault === undefined ? {} : { projectDefault }),
      ...(global === undefined ? {} : { global }),
    },
    owned,
  );
}

export function themeGlobalChosen(
  appearance: ProjectAppearanceResponse,
  global: ThemeChoice,
  owned: readonly OwnedThemeResponse[],
): ProjectAppearanceResponse {
  return themeResolvedOf({ ...appearance.layers, global }, owned);
}

const themePreferencesHere: Readonly<
  Record<
    ThemeLayer,
    | "settings-preferences-theme-here-override"
    | "settings-preferences-theme-here-default"
    | "settings-preferences-theme-here-global"
    | "settings-preferences-theme-here-built-in"
  >
> = {
  ProjectOverride: "settings-preferences-theme-here-override",
  ProjectDefault: "settings-preferences-theme-here-default",
  Global: "settings-preferences-theme-here-global",
  BuiltInDefault: "settings-preferences-theme-here-built-in",
};

export interface ThemePreferences {
  readonly global: {
    readonly chosen: string;
    readonly covered: Copy | undefined;
  };
  readonly project:
    | {
        readonly chosen: string;
        readonly applies: string;
        readonly because: Copy;
      }
    | undefined;
}

export function themePreferencesOf(
  global: ThemeChoice | undefined,
  appearance: ProjectAppearanceResponse | undefined,
): ThemePreferences {
  return {
    global: {
      chosen: themePickerKeyOf(
        global ?? { kind: "BuiltIn", theme: builtInThemeDefault },
      ),
      covered:
        appearance?.layer === "ProjectDefault"
          ? { id: "settings-preferences-theme-covered" }
          : undefined,
    },
    project:
      appearance === undefined
        ? undefined
        : {
            chosen:
              appearance.layers.override === undefined
                ? themePickerProjectDefault
                : themePickerKeyOf(appearance.layers.override),
            applies: appearance.theme.name,
            because: { id: themePreferencesHere[appearance.layer] },
          },
  };
}

export function themeRefusalOf(failure: ApiFailure): Copy {
  const rest: Copy =
    failure.outcome === "Rejected" && failure.code === "ThemeNotFound"
      ? { id: "settings-preferences-theme-not-found" }
      : failureWords(failure).word;
  return {
    id: "failure-joined",
    args: { lead: { id: "settings-preferences-theme-unsaved" }, rest },
  };
}

export function themeInUseOf(
  global: ThemeChoice | undefined,
  appearance: ProjectAppearanceResponse | undefined,
  owned: readonly OwnedThemeResponse[],
): {
  readonly theme: ThemeDocument;
  readonly own: OwnedThemeResponse | undefined;
} {
  const choice =
    appearance === undefined
      ? global
      : appearance.layer === "ProjectOverride"
        ? appearance.layers.override
        : appearance.layer === "Global"
          ? appearance.layers.global
          : undefined;
  const own =
    choice?.kind === "Owned"
      ? owned.find((held) => held.theme === choice.theme)
      : undefined;
  return {
    theme:
      appearance?.theme ??
      themeResolvedDocument(global, owned) ??
      builtInThemes[builtInThemeDefault],
    own,
  };
}
