import { AccessDirectoryUnavailable } from "./accessDirectory.ts";

const accessCodeHourMs = 3_600_000;
const accessCodeDayMs = 24 * accessCodeHourMs;

export const accessCodeWindowShortMs = accessCodeHourMs;
export const accessCodeWindowShortMessagesMax = 5;

export const accessCodeWindowLongMs = accessCodeDayMs;
export const accessCodeWindowLongMessagesMax = 20;

export const accessCodeMessagesAskedMax = accessCodeWindowLongMessagesMax + 1;

export interface AccessCourier {
  messagesMadeAtMs(
    address: string,
    messagesMax: number,
  ): Promise<readonly number[]>;
}

export interface AccessCodeLimit {
  admitted(address: string): Promise<boolean>;
}

export function accessCodeAdmitted(
  madeAtMs: readonly number[],
  nowMs: number,
): boolean {
  const madeWithin = (windowMs: number) =>
    madeAtMs.filter((atMs) => nowMs - atMs <= windowMs).length;
  return (
    madeWithin(accessCodeWindowShortMs) <= accessCodeWindowShortMessagesMax &&
    madeWithin(accessCodeWindowLongMs) <= accessCodeWindowLongMessagesMax
  );
}

export function accessCodeLimit(ports: {
  readonly courier: AccessCourier | undefined;
  readonly nowMs: () => number;
}): AccessCodeLimit {
  return {
    admitted: async (address) => {
      if (ports.courier === undefined)
        throw new AccessDirectoryUnavailable("no courier is configured");
      return accessCodeAdmitted(
        await ports.courier.messagesMadeAtMs(
          address,
          accessCodeMessagesAskedMax,
        ),
        ports.nowMs(),
      );
    },
  };
}
