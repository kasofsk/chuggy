import {
  builtInThemeDefault,
  builtInThemes,
  type ThemeChoice,
  type ThemeDocument,
  type ThemeLayer,
} from "../contract/appearance.ts";
import {
  appearanceContrastRefused,
  type AppearanceStore,
  type ThemeContrastRefused,
} from "./appearance.ts";
import type { Authority } from "./operationInbox.ts";
import type { PlacementRead, PlacementWrite } from "./placementRoute.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export type ProjectThemeOverrideChosen =
  "Chosen" | "ThemeNotFound" | "NotFound";

export interface ProjectThemeStore {
  projectTheme(partition: Partition): Promise<ThemeDocument | undefined>;
  writeProjectTheme(
    partition: Partition,
    document: ThemeDocument | undefined,
    authority: Authority,
  ): Promise<PlacementWrite>;
  override(
    partition: Partition,
    principal: Principal,
  ): Promise<ThemeChoice | undefined>;
  writeOverride(
    partition: Partition,
    principal: Principal,
    choice: ThemeChoice | undefined,
  ): Promise<ProjectThemeOverrideChosen>;
}

export interface ProjectThemeView {
  readonly document: ThemeDocument | undefined;
  readonly administers: boolean;
}

export type ProjectThemeWritten =
  | { readonly result: "NotFound" }
  | ThemeContrastRefused
  | {
      readonly result: "Written" | "Unchanged";
      readonly view: ProjectThemeView;
    };

export interface ProjectThemeLayers {
  readonly override: ThemeChoice | undefined;
  readonly projectDefault: ThemeDocument | undefined;
  readonly global: ThemeChoice | undefined;
}

export interface ProjectAppearanceView {
  readonly theme: ThemeDocument;
  readonly layer: ThemeLayer;
  readonly layers: ProjectThemeLayers;
}

export interface ProjectAppearanceService {
  theme(
    principal: Principal,
    partition: Partition,
  ): Promise<PlacementRead<ProjectThemeView>>;
  writeTheme(
    principal: Principal,
    partition: Partition,
    document: ThemeDocument | undefined,
  ): Promise<ProjectThemeWritten>;
  override(
    principal: Principal,
    partition: Partition,
  ): Promise<PlacementRead<ThemeChoice | undefined>>;
  chooseOverride(
    principal: Principal,
    partition: Partition,
    choice: ThemeChoice | undefined,
  ): Promise<ProjectThemeOverrideChosen>;
  resolved(
    principal: Principal,
    partition: Partition,
  ): Promise<PlacementRead<ProjectAppearanceView>>;
}

function projectAppearanceChoiceDocument(
  choice: ThemeChoice | undefined,
  owned: ReadonlyMap<number, ThemeDocument>,
): ThemeDocument | undefined {
  if (choice === undefined) return undefined;
  switch (choice.kind) {
    case "BuiltIn":
      return builtInThemes[choice.theme];
    case "Owned":
      return owned.get(choice.theme);
  }
}

function projectAppearanceChoiceStanding(
  choice: ThemeChoice | undefined,
  owned: ReadonlyMap<number, ThemeDocument>,
): ThemeChoice | undefined {
  return projectAppearanceChoiceDocument(choice, owned) === undefined
    ? undefined
    : choice;
}

export function projectAppearanceResolved(
  stored: ProjectThemeLayers,
  owned: ReadonlyMap<number, ThemeDocument>,
): ProjectAppearanceView {
  const layers: ProjectThemeLayers = {
    override: projectAppearanceChoiceStanding(stored.override, owned),
    projectDefault: stored.projectDefault,
    global: projectAppearanceChoiceStanding(stored.global, owned),
  };
  const candidates: readonly (readonly [
    ThemeLayer,
    ThemeDocument | undefined,
  ])[] = [
    [
      "ProjectOverride",
      projectAppearanceChoiceDocument(layers.override, owned),
    ],
    ["ProjectDefault", layers.projectDefault],
    ["Global", projectAppearanceChoiceDocument(layers.global, owned)],
  ];
  for (const [layer, theme] of candidates)
    if (theme !== undefined) return { theme, layer, layers };
  return {
    theme: builtInThemes[builtInThemeDefault],
    layer: "BuiltInDefault",
    layers,
  };
}

async function projectAppearanceTheme(
  access: ProjectAccess,
  store: ProjectThemeStore,
  principal: Principal,
  partition: Partition,
): Promise<PlacementRead<ProjectThemeView>> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  const administers =
    (await access.authorize(principal, partition, "Administer")) !== undefined;
  return {
    result: "Found",
    view: { document: await store.projectTheme(partition), administers },
  };
}

async function projectAppearanceWriteTheme(
  access: ProjectAccess,
  store: ProjectThemeStore,
  principal: Principal,
  partition: Partition,
  document: ThemeDocument | undefined,
): Promise<ProjectThemeWritten> {
  const authority = await access.authorize(principal, partition, "Administer");
  if (authority === undefined) return { result: "NotFound" };
  const refused =
    document === undefined ? undefined : appearanceContrastRefused(document);
  if (refused !== undefined) return refused;
  const written = await store.writeProjectTheme(partition, document, authority);
  if (written === "NotFound") return { result: "NotFound" };
  return {
    result: written,
    view: { document: await store.projectTheme(partition), administers: true },
  };
}

async function projectAppearanceResolvedRead(
  access: ProjectAccess,
  store: ProjectThemeStore,
  appearance: AppearanceStore,
  principal: Principal,
  partition: Partition,
): Promise<PlacementRead<ProjectAppearanceView>> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  const [override, projectDefault, global, themes] = await Promise.all([
    store.override(partition, principal),
    store.projectTheme(partition),
    appearance.choice(principal),
    appearance.themes(principal),
  ]);
  const owned = new Map(themes.map((theme) => [theme.theme, theme.document]));
  return {
    result: "Found",
    view: projectAppearanceResolved(
      { override, projectDefault, global },
      owned,
    ),
  };
}

export function projectAppearanceService(
  access: ProjectAccess,
  store: ProjectThemeStore,
  appearance: AppearanceStore,
): ProjectAppearanceService {
  const reads = async (principal: Principal, partition: Partition) =>
    (await access.authorize(principal, partition, "Read")) !== undefined;
  return {
    theme: (principal, partition) =>
      projectAppearanceTheme(access, store, principal, partition),
    writeTheme: (principal, partition, document) =>
      projectAppearanceWriteTheme(
        access,
        store,
        principal,
        partition,
        document,
      ),
    override: async (principal, partition) =>
      (await reads(principal, partition))
        ? { result: "Found", view: await store.override(partition, principal) }
        : { result: "NotFound" },
    chooseOverride: async (principal, partition, choice) =>
      (await reads(principal, partition))
        ? store.writeOverride(partition, principal, choice)
        : "NotFound",
    resolved: (principal, partition) =>
      projectAppearanceResolvedRead(
        access,
        store,
        appearance,
        principal,
        partition,
      ),
  };
}
