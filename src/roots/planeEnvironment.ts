export function planeEnvironmentRequired(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.length === 0)
    throw new Error(`${name} is required`);
  return value;
}

export function planeEnvironmentPositive(
  name: string,
  fallback: number,
): number {
  const value = process.env[name];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!/^[1-9][0-9]*$/u.test(value) || !Number.isSafeInteger(parsed))
    throw new Error(`${name} must be a positive integer`);
  return parsed;
}

export function planeEnvironmentSwitch(name: string): boolean {
  const value = process.env[name];
  if (value === undefined || value === "") return false;
  if (value === "1") return true;
  throw new Error(`${name} must be 1 or unset`);
}
