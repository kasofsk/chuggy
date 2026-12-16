import { ApiOutcomeError } from "./apiRequest.ts";

export function consoleOutdatedRead(error: unknown): boolean {
  return (
    error instanceof ApiOutcomeError &&
    error.result.outcome === "Unreadable" &&
    error.result.shapeRefused === true
  );
}
