import { markdownSyntaxAnswered } from "./markdownSyntaxRead.ts";

self.addEventListener("message", (event: MessageEvent<unknown>) => {
  const answer = markdownSyntaxAnswered(event.data);
  if (answer !== undefined) self.postMessage(answer);
});

self.postMessage({ ready: true });
