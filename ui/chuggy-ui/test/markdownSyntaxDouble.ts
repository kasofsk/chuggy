import type {
  MarkdownSyntaxAsked,
  MarkdownSyntaxOpen,
} from "../app/browser/ui/markdownSyntax.ts";
import { markdownSyntaxAnswered } from "../app/browser/ui/markdownSyntaxRead.ts";

export interface SyntaxDoubleWorker {
  readonly asked: MarkdownSyntaxAsked[];
  ended: boolean;
  readonly say: (message: unknown) => void;
}

export interface SyntaxDouble {
  readonly open: MarkdownSyntaxOpen;
  readonly workers: SyntaxDoubleWorker[];
}

export function syntaxDoubleHeld(): SyntaxDouble {
  const workers: SyntaxDoubleWorker[] = [];
  return {
    workers,
    open: (heard) => {
      const worker: SyntaxDoubleWorker = {
        asked: [],
        ended: false,
        say: heard,
      };
      workers.push(worker);
      return {
        ask: (asked) => {
          worker.asked.push(asked);
        },
        end: () => {
          worker.ended = true;
        },
      };
    },
  };
}

export function syntaxDoubleReading(): SyntaxDouble {
  const held = syntaxDoubleHeld();
  return {
    workers: held.workers,
    open: (heard) => {
      const worker = held.open(heard);
      const later = (message: unknown): void => {
        setTimeout(() => {
          heard(structuredClone(message));
        }, 0);
      };
      later({ ready: true });
      return {
        ask: (asked) => {
          worker.ask(asked);
          later(markdownSyntaxAnswered(asked));
        },
        end: worker.end,
      };
    },
  };
}
