import {
  themeContrastFailures,
  themesOwnedMax,
  type ThemeChoice,
  type ThemeContrastFailure,
  type ThemeDocument,
} from "../contract/appearance.ts";
import type { Principal } from "./principal.ts";

export interface OwnedTheme {
  readonly theme: number;
  readonly document: ThemeDocument;
}

export interface ThemeContrastRefused {
  readonly result: "ContrastInsufficient";
  readonly failures: readonly ThemeContrastFailure[];
}

export type OwnedThemeCreated =
  | { readonly result: "Created"; readonly theme: OwnedTheme }
  | { readonly result: "LimitReached" }
  | ThemeContrastRefused;

export type OwnedThemeWritten =
  | { readonly result: "Written" }
  | { readonly result: "NotFound" }
  | ThemeContrastRefused;

export type OwnedThemeDeleted = "Deleted" | "NotFound";

export type ThemeChosen = "Chosen" | "ThemeNotFound";

export interface AppearanceStore {
  themes(principal: Principal): Promise<readonly OwnedTheme[]>;
  theme(principal: Principal, theme: number): Promise<OwnedTheme | undefined>;
  create(
    principal: Principal,
    document: ThemeDocument,
    themesMax: number,
  ): Promise<number | undefined>;
  write(
    principal: Principal,
    theme: number,
    document: ThemeDocument,
  ): Promise<boolean>;
  delete(principal: Principal, theme: number): Promise<boolean>;
  choice(principal: Principal): Promise<ThemeChoice | undefined>;
  choose(
    principal: Principal,
    choice: ThemeChoice | undefined,
  ): Promise<boolean>;
}

export interface AppearanceService {
  themes(principal: Principal): Promise<readonly OwnedTheme[]>;
  theme(principal: Principal, theme: number): Promise<OwnedTheme | undefined>;
  create(
    principal: Principal,
    document: ThemeDocument,
  ): Promise<OwnedThemeCreated>;
  write(
    principal: Principal,
    theme: number,
    document: ThemeDocument,
  ): Promise<OwnedThemeWritten>;
  delete(principal: Principal, theme: number): Promise<OwnedThemeDeleted>;
  choice(principal: Principal): Promise<ThemeChoice | undefined>;
  choose(
    principal: Principal,
    choice: ThemeChoice | undefined,
  ): Promise<ThemeChosen>;
}

export function appearanceContrastRefused(
  document: ThemeDocument,
): ThemeContrastRefused | undefined {
  const failures = themeContrastFailures(document);
  return failures.length === 0
    ? undefined
    : { result: "ContrastInsufficient", failures };
}

export function appearanceService(store: AppearanceStore): AppearanceService {
  return {
    themes: (principal) => store.themes(principal),
    theme: (principal, theme) => store.theme(principal, theme),
    create: async (principal, document) => {
      const refused = appearanceContrastRefused(document);
      if (refused !== undefined) return refused;
      const theme = await store.create(principal, document, themesOwnedMax);
      return theme === undefined
        ? { result: "LimitReached" }
        : { result: "Created", theme: { theme, document } };
    },
    write: async (principal, theme, document) => {
      const refused = appearanceContrastRefused(document);
      if (refused !== undefined) return refused;
      return (await store.write(principal, theme, document))
        ? { result: "Written" }
        : { result: "NotFound" };
    },
    delete: async (principal, theme) =>
      (await store.delete(principal, theme)) ? "Deleted" : "NotFound",
    choice: (principal) => store.choice(principal),
    choose: async (principal, choice) =>
      (await store.choose(principal, choice)) ? "Chosen" : "ThemeNotFound",
  };
}
