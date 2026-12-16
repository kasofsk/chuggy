import type { SetupPlatform } from "./setupPorts.ts";

export const setupJobMemoryMib = 2_048;

export const setupEngineSpareMib = 1_024;

export const setupJobNeedMib = setupJobMemoryMib + setupEngineSpareMib;

const setupMibPerGib = 1_024;

const setupBytesPerMib = 2 ** 20;

export interface SetupFitProbes {
  readonly read: (command: readonly string[]) => Promise<string | undefined>;
  readonly text: (path: string) => string | undefined;
  readonly home: string | undefined;
  readonly colimaHome: string | undefined;
}

export const setupColimaDefault = "default";

export function setupColimaProfile(machine: string): string | undefined {
  if (machine === "colima") return setupColimaDefault;
  return /^colima-([A-Za-z0-9][A-Za-z0-9._-]*)$/u.exec(machine)?.[1];
}

export interface SetupColimaVm {
  readonly profile: string;
  readonly running: boolean;
  readonly vmType: string | undefined;
  readonly rosettaAsked: boolean;
  readonly memoryMib: number | undefined;
  readonly amd64: boolean | undefined;
}

export type SetupColima =
  | { readonly colima: "Unread" }
  | { readonly colima: "None"; readonly profile: string }
  | { readonly colima: "Vm"; readonly vm: SetupColimaVm };

export interface SetupMac {
  readonly silicon: boolean;
  readonly rosetta: boolean;
  readonly memoryMib: number | undefined;
  readonly colima: SetupColima;
}

export interface SetupColimaChange {
  readonly profile: string;
  readonly vm: "None" | "Stopped" | "Running";
  readonly hasMib: number | undefined;
  readonly targetMib: number | undefined;
  readonly short: boolean;
  readonly amd64: boolean;
  readonly rosetta: boolean;
  readonly commands: readonly (readonly string[])[];
}

export type SetupFit =
  | { readonly fit: "Room" }
  | {
      readonly fit: "Small";
      readonly machine: "Engine" | "Mac";
      readonly hasMib: number;
    }
  | ({ readonly fit: "Colima" } & SetupColimaChange)
  | { readonly fit: "Rosettaless"; readonly install: readonly string[] }
  | {
      readonly fit: "Rebuild";
      readonly why: "Qemu" | "Unrosetta";
      readonly commands: readonly (readonly string[])[];
    };

export type SetupFitTold = Extract<
  SetupFit,
  { readonly fit: "Rosettaless" | "Rebuild" }
>;

export const setupRosettaInstall = [
  "softwareupdate",
  "--install-rosetta",
  "--agree-to-license",
] as const;

function setupWhole(text: string | undefined): number | undefined {
  const read = /^\s*(\d+)\s*$/u.exec(text ?? "")?.[1];
  const value = read === undefined ? Number.NaN : Number(read);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function setupMibOf(bytes: unknown): number | undefined {
  return typeof bytes === "number" && Number.isSafeInteger(bytes) && bytes > 0
    ? Math.floor(bytes / setupBytesPerMib)
    : undefined;
}

function setupObject(
  text: string,
): Readonly<Record<string, unknown>> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Readonly<Record<string, unknown>>)
      : undefined;
  } catch {
    return undefined;
  }
}

export function setupColimaProfiled(profile: string): readonly string[] {
  return profile === setupColimaDefault ? [] : ["--profile", profile];
}

function setupColimaYaml(
  probes: SetupFitProbes,
  profile: string,
): string | undefined {
  const base =
    probes.colimaHome !== undefined && probes.colimaHome.startsWith("/")
      ? probes.colimaHome.replace(/\/+$/u, "")
      : probes.home === undefined
        ? undefined
        : `${probes.home}/.colima`;
  return base === undefined ? undefined : `${base}/${profile}/colima.yaml`;
}

function setupColimaSettings(
  probes: SetupFitProbes,
  profile: string,
): { readonly vmType: string | undefined; readonly rosettaAsked: boolean } {
  const path = setupColimaYaml(probes, profile);
  const text = path === undefined ? "" : (probes.text(path) ?? "");
  return {
    vmType: /^vmType: *([a-z]+)\s*$/mu.exec(text)?.[1],
    rosettaAsked: /^vzRosetta: *true\s*$/mu.test(text),
  };
}

const setupBinfmt = "/proc/sys/fs/binfmt_misc";

async function setupColimaAmd64(
  probes: SetupFitProbes,
  profile: string,
  arch: unknown,
): Promise<boolean | undefined> {
  if (arch === "x86_64") return true;
  const inside = (argv: readonly string[]) =>
    probes.read(["colima", "ssh", "--profile", profile, "--", ...argv]);
  const listed = await inside(["ls", "-1", setupBinfmt]);
  if (listed === undefined) return undefined;
  if (!listed.split("\n").includes("rosetta")) return false;
  const entry = await inside(["cat", `${setupBinfmt}/rosetta`]);
  return entry === undefined ? undefined : entry.split("\n")[0] === "enabled";
}

function setupColimaDriver(driver: unknown): string | undefined {
  if (driver === "macOS Virtualization.Framework") return "vz";
  if (driver === "QEMU") return "qemu";
  return driver === "Krunkit" ? "krunkit" : undefined;
}

async function setupColimaRunning(
  probes: SetupFitProbes,
  profile: string,
  status: Readonly<Record<string, unknown>>,
): Promise<SetupColimaVm> {
  const { rosettaAsked } = setupColimaSettings(probes, profile);
  return {
    profile,
    running: true,
    vmType: setupColimaDriver(status["driver"]),
    rosettaAsked,
    memoryMib: setupMibOf(status["memory"]),
    amd64: await setupColimaAmd64(probes, profile, status["arch"]),
  };
}

async function setupColimaListed(
  probes: SetupFitProbes,
  profile: string,
): Promise<SetupColima> {
  const listed = await probes.read([
    "colima",
    "list",
    "--json",
    ...setupColimaProfiled(profile),
  ]);
  if (listed === undefined) return { colima: "Unread" };
  const line = listed
    .split("\n")
    .map((each) => setupObject(each))
    .find((each) => each?.["name"] === profile);
  if (line === undefined) return { colima: "None", profile };
  const { vmType, rosettaAsked } = setupColimaSettings(probes, profile);
  const arch = line["arch"];
  return {
    colima: "Vm",
    vm: {
      profile,
      running: false,
      vmType,
      rosettaAsked,
      memoryMib: setupMibOf(line["memory"]),
      amd64: arch === "x86_64" || (vmType === "vz" && rosettaAsked),
    },
  };
}

async function setupColimaNamed(
  probes: SetupFitProbes,
  machine: string | undefined,
): Promise<string | undefined> {
  if (machine !== undefined) return setupColimaProfile(machine);
  const context = (await probes.read(["docker", "context", "show"]))?.trim();
  return context === undefined || context === "default"
    ? setupColimaDefault
    : setupColimaProfile(context);
}

async function setupColimaRead(
  probes: SetupFitProbes,
  machine: string | undefined,
): Promise<SetupColima | undefined> {
  const profile = await setupColimaNamed(probes, machine);
  if (profile === undefined) return undefined;
  const status = await probes.read([
    "colima",
    "status",
    "--json",
    ...setupColimaProfiled(profile),
  ]);
  const running = status === undefined ? undefined : setupObject(status);
  return running === undefined
    ? setupColimaListed(probes, profile)
    : { colima: "Vm", vm: await setupColimaRunning(probes, profile, running) };
}

export async function setupMacRead(
  probes: SetupFitProbes,
  machine: string | undefined,
): Promise<SetupMac | undefined> {
  const colima = await setupColimaRead(probes, machine);
  if (colima === undefined) return undefined;
  const silicon =
    setupWhole(await probes.read(["sysctl", "-n", "hw.optional.arm64"])) === 1;
  const rosetta =
    (await probes.read(["arch", "-x86_64", "/usr/bin/true"])) !== undefined;
  const bytes = setupWhole(await probes.read(["sysctl", "-n", "hw.memsize"]));
  return { silicon, rosetta, memoryMib: setupMibOf(bytes), colima };
}

function setupGib(mib: number): string {
  return String(Math.ceil(mib / setupMibPerGib));
}

function setupMacHalfMib(mac: SetupMac): number | undefined {
  return mac.memoryMib === undefined
    ? undefined
    : Math.floor(mac.memoryMib / 2 / setupMibPerGib) * setupMibPerGib;
}

function setupColimaChanged(
  mac: SetupMac,
  vm: SetupColimaVm,
): SetupFit | undefined {
  const amd64 = mac.silicon && vm.amd64 === false;
  const rosetta = amd64 && vm.vmType === "vz";
  const short = vm.memoryMib !== undefined && vm.memoryMib < setupJobNeedMib;
  if (vm.running && !short && !amd64) return undefined;
  const half = setupMacHalfMib(mac);
  const target =
    vm.memoryMib === undefined
      ? undefined
      : Math.max(vm.memoryMib, half ?? 0, setupJobNeedMib);
  const targetMib =
    target !== undefined && target > (vm.memoryMib ?? 0) ? target : undefined;
  const profiled = setupColimaProfiled(vm.profile);
  const start = [
    "colima",
    "start",
    ...profiled,
    ...(targetMib === undefined ? [] : ["--memory", setupGib(targetMib)]),
    ...(rosetta ? ["--vz-rosetta"] : []),
  ];
  return {
    fit: "Colima",
    profile: vm.profile,
    vm: vm.running ? "Running" : "Stopped",
    hasMib: vm.memoryMib,
    targetMib,
    short,
    amd64,
    rosetta,
    commands: vm.running ? [["colima", "stop", ...profiled], start] : [start],
  };
}

function setupColimaMade(
  profile: string,
  targetMib: number,
  rosetta: boolean,
): readonly string[] {
  return [
    "colima",
    "start",
    ...setupColimaProfiled(profile),
    "--vm-type",
    "vz",
    ...(rosetta ? ["--vz-rosetta"] : []),
    "--memory",
    setupGib(targetMib),
  ];
}

function setupMacColimaFit(mac: SetupMac): SetupFit {
  const { colima } = mac;
  if (colima.colima === "Unread") return { fit: "Room" };
  const vm = colima.colima === "Vm" ? colima.vm : undefined;
  const amd64 = mac.silicon && (vm === undefined || vm.amd64 === false);
  if (amd64 && !mac.rosetta)
    return { fit: "Rosettaless", install: setupRosettaInstall };
  const targetMib = Math.max(setupMacHalfMib(mac) ?? 0, setupJobNeedMib);
  if (vm === undefined) {
    const profile =
      colima.colima === "None" ? colima.profile : setupColimaDefault;
    return {
      fit: "Colima",
      profile,
      vm: "None",
      hasMib: undefined,
      targetMib,
      short: true,
      amd64,
      rosetta: mac.silicon && mac.rosetta,
      commands: [
        setupColimaMade(profile, targetMib, mac.silicon && mac.rosetta),
      ],
    };
  }
  const qemu = vm.vmType !== undefined && vm.vmType !== "vz";
  if (amd64 && (qemu || (vm.running && vm.rosettaAsked)))
    return {
      fit: "Rebuild",
      why: qemu ? "Qemu" : "Unrosetta",
      commands: [
        ["colima", "delete", ...setupColimaProfiled(vm.profile)],
        setupColimaMade(
          vm.profile,
          Math.max(vm.memoryMib ?? 0, targetMib),
          true,
        ),
      ],
    };
  return setupColimaChanged(mac, vm) ?? { fit: "Room" };
}

function setupMacSmall(mac: SetupMac): boolean {
  const half = setupMacHalfMib(mac);
  if (half === undefined || half >= setupJobNeedMib) return false;
  const { colima } = mac;
  if (colima.colima === "None") return true;
  return (
    colima.colima === "Vm" &&
    colima.vm.memoryMib !== undefined &&
    colima.vm.memoryMib < setupJobNeedMib
  );
}

export function setupFitOf(
  platform: SetupPlatform,
  mac: SetupMac | undefined,
  engineMib: number | undefined,
): SetupFit {
  if (platform === "darwin" && mac !== undefined) {
    if (setupMacSmall(mac))
      return { fit: "Small", machine: "Mac", hasMib: mac.memoryMib ?? 0 };
    return setupMacColimaFit(mac);
  }
  return engineMib !== undefined && engineMib < setupJobNeedMib
    ? { fit: "Small", machine: "Engine", hasMib: engineMib }
    : { fit: "Room" };
}
