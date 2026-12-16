import type { Principal } from "./principal.ts";
import type { TenantId } from "./projectStore.ts";

export interface PersonalRunnerIdentity {
  readonly tenant: TenantId;
  readonly owner: Principal;
  readonly principal: Principal;
}

export interface ChatHostIdentity {
  readonly tenant: TenantId;
  readonly owner: Principal;
  readonly principal: Principal;
}

export type PoolPlaneIdentity =
  | (PersonalRunnerIdentity & { readonly kind: "Personal" })
  | (ChatHostIdentity & { readonly kind: "ChatHost" });

export type WorkerPoolExecutionPoller = Extract<
  PoolPlaneIdentity,
  { readonly kind: "Personal" }
>;

export type WorkerPoolMint = () => string;
