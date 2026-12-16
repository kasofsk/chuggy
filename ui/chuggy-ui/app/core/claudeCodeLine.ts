import type { Copy } from "./copy.ts";
import { setupProgramPath } from "./setupProgram.ts";

const claudeCodeLineScript = "~/.chuggy-setup.mjs";

function claudeCodeLineFetched(origin: string): string {
  return `curl -fsS ${origin}${setupProgramPath} -o ${claudeCodeLineScript}`;
}

export function claudeCodeLine(origin: string): string {
  const run = `node ${claudeCodeLineScript} --site ${origin}`;
  return `Set up chuggy for the repository in this folder: run "${claudeCodeLineFetched(origin)} && ${run}" and do what its output says.`;
}

export function claudeCodeChatHostLine(origin: string, tenant: string): string {
  const run = `node ${claudeCodeLineScript} chat-host --site ${origin} --workspace ${tenant}`;
  return `Make this machine my chuggy chat host: run "${claudeCodeLineFetched(origin)} && ${run}" and do what its output says.`;
}

export function claudeCodeRunnerLine(
  origin: string,
  tenant: string,
  project: string,
  chat: boolean,
): string {
  const host = chat ? " --chat-host yes" : "";
  const run = `node ${claudeCodeLineScript} runner --site ${origin} --workspace ${tenant} --project ${project}${host}`;
  const things = chat ? "runner and chat host" : "runner";
  return `Make this machine my chuggy ${things}: run "${claudeCodeLineFetched(origin)} && ${run}" and do what its output says.`;
}

export const claudeCodeLineAbout: Copy = { id: "chat-claude-code-about" };

export const claudeCodeRegisterLineAbout: Copy = {
  id: "runners-register-line-about",
};

export const claudeCodeLineCopy: Copy = { id: "chat-claude-code-copy" };
