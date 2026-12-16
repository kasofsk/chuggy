import type {
  AccountAgent,
  AgentPauseReason,
  RunUsageWindow,
} from "../contract/rosters.ts";
import type { Principal } from "./principal.ts";

export interface AgentAccountSettings {
  readonly fiveHourPercent: number;
  readonly sevenDayPercent: number;
  readonly pausesThreads: boolean;
}

export interface AgentAccountReading {
  readonly window: RunUsageWindow;
  readonly utilization: number;
  readonly resetsAt: string;
  readonly observedAt: string;
}

export interface AgentAccountLimit {
  readonly window?: RunUsageWindow;
  readonly resetsAt?: string;
  readonly observedAt: string;
}

export type AgentAccountPause = (
  | { readonly until: string; readonly off?: never }
  | { readonly off: true; readonly until?: never }
) & {
  readonly reasons: readonly AgentPauseReason[];
  readonly pressed: boolean;
};

export type AgentAccountHeldPause = AgentAccountPause & {
  readonly credentials: readonly string[];
};

export interface AgentAccountCredential {
  readonly name: string;
  readonly readings: readonly AgentAccountReading[];
  readonly pause?: AgentAccountPause;
}

export interface AgentAccountView {
  readonly agent: AccountAgent;
  readonly settings: AgentAccountSettings;
  readonly readings: readonly AgentAccountReading[];
  readonly limit?: AgentAccountLimit;
  readonly pause?: AgentAccountHeldPause;
  readonly credentials: readonly AgentAccountCredential[];
}

export type AgentAccountPressed = "Pressed" | "NotHardPaused";

export type AgentAccountRetired = "Retired" | "NotHeld" | "CredentialInUse";

export type AgentAccountTurnedOff = "Off" | "OffFull";

export type AgentAccountTurnedOn = "On" | "NotOff";

export interface AgentAccountService {
  accounts(principal: Principal): Promise<readonly AgentAccountView[]>;
  write(
    principal: Principal,
    agent: AccountAgent,
    settings: AgentAccountSettings,
  ): Promise<void>;
  press(
    principal: Principal,
    agent: AccountAgent,
  ): Promise<AgentAccountPressed>;
  retire(
    principal: Principal,
    agent: AccountAgent,
    credential: string,
  ): Promise<AgentAccountRetired>;
  turnOff(
    principal: Principal,
    agent: AccountAgent,
    credential: string,
  ): Promise<AgentAccountTurnedOff>;
  turnOn(
    principal: Principal,
    agent: AccountAgent,
    credential: string,
  ): Promise<AgentAccountTurnedOn>;
}
