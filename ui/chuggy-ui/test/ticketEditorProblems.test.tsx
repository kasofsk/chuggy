/**
 * The problems the editor is handed are handed on by what they say: a render
 * restating the same ones does not hand them over again, and one saying
 * something else does.
 */

import { cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";

import type * as ChugEditor from "../app/browser/editor/chugEditor.ts";
import TicketEditor from "../app/browser/editor/TicketEditor.tsx";
import type { TicketYamlProblem } from "../app/browser/editor/ticketYaml.ts";
import { renderCopied } from "./copied.tsx";

/** Every list of problems a mounted editor was handed, in order. */
const handed = vi.hoisted<(readonly unknown[])[]>(() => []);

vi.mock("../app/browser/editor/chugEditor.ts", async (importOriginal) => {
  const original = await importOriginal<typeof ChugEditor>();
  return {
    ...original,
    createChugEditor: (
      ...made: Parameters<typeof original.createChugEditor>
    ): ChugEditor.EditorHandle => {
      const handle = original.createChugEditor(...made);
      const setProblems = handle.setProblems.bind(handle);
      return {
        ...handle,
        setProblems: (problems) => {
          handed.push(problems);
          setProblems(problems);
        },
      };
    },
  };
});

afterEach(() => {
  cleanup();
  handed.length = 0;
});

function editor(problems: readonly TicketYamlProblem[]): ReactNode {
  return (
    <TicketEditor
      value={"title: x\n"}
      onChange={() => undefined}
      problems={problems}
      vocabulary={[]}
      catalog={undefined}
    />
  );
}

test("problems restated by a later render are not handed over again, and new ones are", async () => {
  const view = renderCopied(editor([{ from: 0, to: 5, message: "unread" }]));
  await waitFor(() => {
    expect(handed).toHaveLength(1);
  });

  view.rerender(editor([{ from: 0, to: 5, message: "unread" }]));
  view.rerender(editor([{ from: 0, to: 5, message: "unread" }]));

  expect(handed).toHaveLength(1);

  view.rerender(editor([{ from: 7, to: 8, message: "unknown" }]));

  expect(handed).toHaveLength(2);
  expect(handed[1]).toStrictEqual([{ from: 7, to: 8, message: "unknown" }]);
});
