import type { ThemeDocument } from "../../../../src/contract/appearance.ts";
import {
  projectImageBytesMax,
  projectImageMediaTypes,
} from "../../../../src/contract/http.ts";
import type { ProjectImageRole } from "../../../../src/contract/http.ts";
import type {
  ProjectArtifactUploadRefusalCode,
  ProjectImageRefusalCode,
} from "../../../../src/contract/rosters.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { failureWords } from "./failureWords.ts";
import { bytesSetFigure } from "./figures.ts";
import type { ThemePickerOption } from "./themePreferences.ts";

export const projectThemeNone = "none";

export const projectThemeKept = "kept";

export interface ProjectThemeSettings {
  readonly chosen: string;
  readonly kept: ThemeDocument | undefined;
  readonly drifted: ThemePickerOption | undefined;
}

function projectThemeText(theme: ThemeDocument): string {
  return JSON.stringify(theme, (_key, value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  );
}

export function projectThemesSame(a: ThemeDocument, b: ThemeDocument): boolean {
  return projectThemeText(a) === projectThemeText(b);
}

export function projectThemeSettingsOf(
  kept: ThemeDocument | undefined,
  options: readonly ThemePickerOption[],
): ProjectThemeSettings {
  if (kept === undefined)
    return { chosen: projectThemeNone, kept: undefined, drifted: undefined };
  const same = options.find((option) => projectThemesSame(option.theme, kept));
  const named = options.filter(
    (option) =>
      option.choice.kind === "Owned" && option.theme.name === kept.name,
  );
  const drifted =
    named.length === 1 && named[0] !== same ? named[0] : undefined;
  return same === undefined
    ? { chosen: projectThemeKept, kept, drifted }
    : { chosen: same.key, kept: undefined, drifted };
}

export function projectThemeLanded(theme: ThemeDocument | undefined): Copy {
  return theme === undefined
    ? { id: "settings-appearance-theme-cleared" }
    : { id: "settings-appearance-theme-saved" };
}

export function projectThemeRefusalOf(failure: ApiFailure): Copy {
  return {
    id: "failure-joined",
    args: {
      lead: { id: "settings-appearance-theme-unsaved" },
      rest: failureWords(failure).word,
    },
  };
}

export type ProjectImageMediaType = (typeof projectImageMediaTypes)[number];

export const projectImageTypesLabel = projectImageMediaTypes
  .map((type) => type.replace(/^image\//u, "").toUpperCase())
  .join(", ");

function projectImageSize(role: ProjectImageRole): Copy {
  const figure = bytesSetFigure(projectImageBytesMax[role]);
  if (figure.kind !== "Quantity")
    throw new Error("a size is stated as a quantity");
  return {
    id: "settings-appearance-image-size",
    args: { count: figure.text, unit: figure.unit },
  };
}

const projectImageHints = {
  icon: "settings-appearance-icon-hint",
  banner: "settings-appearance-banner-hint",
} as const satisfies Readonly<Record<ProjectImageRole, string>>;

export function projectImageHint(role: ProjectImageRole): Copy {
  return {
    id: projectImageHints[role],
    args: { types: projectImageTypesLabel, size: projectImageSize(role) },
  };
}

function projectImageTypeRefused(): Copy {
  return {
    id: "settings-appearance-image-type",
    args: { types: projectImageTypesLabel },
  };
}

function projectImageSizeRefused(role: ProjectImageRole): Copy {
  return {
    id: "settings-appearance-image-large",
    args: { size: projectImageSize(role) },
  };
}

export type ProjectImageOffer =
  | { readonly kind: "Taken"; readonly mediaType: ProjectImageMediaType }
  | { readonly kind: "Refused"; readonly refused: Copy };

export function projectImageOffered(
  role: ProjectImageRole,
  file: { readonly type: string; readonly size: number },
): ProjectImageOffer {
  const mediaType = projectImageMediaTypes.find((type) => type === file.type);
  if (mediaType === undefined)
    return { kind: "Refused", refused: projectImageTypeRefused() };
  if (file.size > projectImageBytesMax[role])
    return { kind: "Refused", refused: projectImageSizeRefused(role) };
  return { kind: "Taken", mediaType };
}

type ProjectImageCode =
  ProjectImageRefusalCode | ProjectArtifactUploadRefusalCode;

const projectImageTypeCodes: readonly string[] = [
  "ImageTypeNotAdmitted",
  "UnsupportedMediaType",
] satisfies readonly ProjectImageCode[];

const projectImageSizeCodes: readonly string[] = [
  "ImageTooLarge",
  "ArtifactTooLarge",
] satisfies readonly ProjectImageCode[];

export function projectImageRefusalOf(
  role: ProjectImageRole,
  failure: ApiFailure,
): Copy {
  if (failure.outcome === "Rejected") {
    if (projectImageTypeCodes.includes(failure.code))
      return projectImageTypeRefused();
    if (projectImageSizeCodes.includes(failure.code))
      return projectImageSizeRefused(role);
  }
  return {
    id: "failure-joined",
    args: {
      lead: { id: "settings-appearance-image-unsaved" },
      rest: failureWords(failure).word,
    },
  };
}

const projectImageLandings = {
  icon: {
    saved: "settings-appearance-icon-saved",
    cleared: "settings-appearance-icon-cleared",
  },
  banner: {
    saved: "settings-appearance-banner-saved",
    cleared: "settings-appearance-banner-cleared",
  },
} as const;

export function projectImageLanded(
  role: ProjectImageRole,
  named: boolean,
): Copy {
  const words = projectImageLandings[role];
  return { id: named ? words.saved : words.cleared };
}
