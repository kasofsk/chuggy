declare const ticketIdBrand: unique symbol;
declare const taskIdBrand: unique symbol;
declare const stageIndexBrand: unique symbol;
declare const installationIdBrand: unique symbol;

export type TicketId = number & { readonly [ticketIdBrand]: true };

export type TaskId = number & { readonly [taskIdBrand]: true };

export type StageIndex = number & { readonly [stageIndexBrand]: true };

export type InstallationId = string & {
  readonly [installationIdBrand]: true;
};

export interface TicketRef {
  readonly installation: InstallationId;
  readonly ticket: TicketId;
}

export function asInstallationId(value: string): InstallationId {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(
      value,
    )
  )
    throw new RangeError(`installation id: ${value} is not a canonical UUID`);
  return value as InstallationId;
}

export function asSafeInteger(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(
      `${what}: ${String(value)} is not an exactly representable integer; a declared bound is wrong`,
    );
  }
  return value;
}

export function asTicketId(value: number): TicketId {
  asSafeInteger(value, "ticket id");
  if (value < 1)
    throw new RangeError(`ticket id: ${String(value)} is below the first id`);
  return value as TicketId;
}

export function asTaskId(value: number): TaskId {
  asSafeInteger(value, "task id");
  if (value < 1)
    throw new RangeError(`task id: ${String(value)} is below the first id`);
  return value as TaskId;
}

export function asStageIndex(value: number): StageIndex {
  asSafeInteger(value, "stage index");
  if (value < 0)
    throw new RangeError(`stage index: ${String(value)} is negative`);
  return value as StageIndex;
}
