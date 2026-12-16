import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { yaml } from "@codemirror/lang-yaml";
import {
  foldAll,
  HighlightStyle,
  syntaxHighlighting,
  unfoldAll,
} from "@codemirror/language";
import {
  lintGutter,
  setDiagnostics,
  setDiagnosticsEffect,
  type Diagnostic,
} from "@codemirror/lint";
import {
  Annotation,
  Compartment,
  EditorState,
  type Extension,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  hoverTooltip,
  WidgetType,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { vim } from "@replit/codemirror-vim";
import { basicSetup } from "codemirror";

import { copyOrDataText } from "../../core/copy.ts";
import type { Copy, CopyText } from "../../core/copy.ts";
import { chugFragments } from "./chugFragments.ts";
import type { TicketYamlProblem } from "./ticketYaml.ts";
import type { TicketYamlKey } from "./ticketYamlKey.ts";
import type { TicketYamlCatalog } from "./ticketYamlFragments.ts";

export interface EditorHandle {
  getValue(): string;
  setValue(text: string): void;
  setVim(enabled: boolean): void;
  setProblems(problems: readonly TicketYamlProblem[]): void;
  setVocabulary(vocabulary: readonly TicketYamlKey[]): void;
  focus(): void;
  destroy(): void;
  foldAll(): void;
  unfoldAll(): void;
  setCatalog(catalog: TicketYamlCatalog | undefined): void;
  expandReferences(): void;
  collapseReferences(): void;
}

export interface EditorOptions {
  readonly doc: string;
  readonly onChange: (text: string) => void;
  readonly vim: boolean;
  readonly vocabulary: readonly TicketYamlKey[];
  readonly text: CopyText;
}

class InlineFinding extends WidgetType {
  readonly message: string;
  constructor(message: string) {
    super();
    this.message = message;
  }
  override eq(other: InlineFinding): boolean {
    return this.message === other.message;
  }
  toDOM(): HTMLElement {
    const label = document.createElement("span");
    label.className = "cm-inline-finding";
    label.textContent = this.message;
    return label;
  }
}

const inlineFindings = StateField.define<ReturnType<typeof Decoration.set>>({
  create() {
    return Decoration.none;
  },
  update(value, transaction) {
    let next = transaction.docChanged ? Decoration.none : value;
    for (const effect of transaction.effects)
      if (effect.is(setDiagnosticsEffect))
        next = Decoration.set(
          effect.value.map((diagnostic) =>
            Decoration.widget({
              widget: new InlineFinding(diagnostic.message),
              side: 10,
            }).range(transaction.state.doc.lineAt(diagnostic.from).to),
          ),
          true,
        );
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function chugEditorDiagnosticOf(
  state: EditorState,
  problem: TicketYamlProblem,
  text: CopyText,
): Diagnostic {
  const length = state.doc.length;
  const from = Math.max(0, Math.min(problem.from, length));
  return {
    from,
    to: Math.max(from, Math.min(problem.to, length)),
    message: copyOrDataText(text, problem.message),
    severity: "error",
  };
}

type ChugEditorPlace = NonNullable<TicketYamlKey["place"]>;

export type ChugEditorAsked =
  | { readonly asked: "Key"; readonly typed: number }
  | {
      readonly asked: "Value";
      readonly key: string;
      readonly typed: number;
      readonly place?: ChugEditorPlace;
    }
  | { readonly asked: "Nested"; readonly typed: number }
  | {
      readonly asked: "Field";
      readonly typed: number;
      readonly place: ChugEditorPlace;
    };

const chugEditorKeyAsked = /^(\w*)$/;
const chugEditorFieldAsked = /^(\s+)(\w*)$/;
const chugEditorValueAsked =
  /^\s*(?:-\s+)?(\w+):\s*(?:\[(?:[^\]]*,)?\s*)?([\w./-]*)$/;
const chugEditorItemAsked = /^(\s+)-\s+([\w./-]*)$/;
const chugEditorOwnerLine = /^(\s*)(\w+):/;

function chugEditorOwnerOf(
  above: readonly string[],
  indent: number,
): { readonly key: string; readonly nested: boolean } | undefined {
  for (const line of above) {
    const owner = chugEditorOwnerLine.exec(line);
    const ownerIndent = owner?.[1]?.length ?? 0;
    if (owner?.[2] !== undefined && ownerIndent < indent)
      return { key: owner[2], nested: ownerIndent > 0 };
  }
  return undefined;
}

function chugEditorTopOf(above: readonly string[]): string | undefined {
  return chugEditorOwnerOf(above, 1)?.key;
}

function chugEditorPlaceOf(top: string | undefined): ChugEditorPlace {
  if (top === "program") return "Stage";
  return top === "finalization" ? "Finalization" : "Workload";
}

function chugEditorKeyOf(
  keys: readonly TicketYamlKey[],
  name: string,
  place: ChugEditorPlace | undefined,
): TicketYamlKey | undefined {
  const named = keys.filter((key) => key.key === name);
  return named.find((key) => key.place === place) ?? named[0];
}

export function chugEditorAsked(
  before: string,
  above: readonly string[],
): ChugEditorAsked | undefined {
  if (chugEditorKeyAsked.test(before))
    return { asked: "Key", typed: before.length };
  const top = chugEditorTopOf(above);
  const field = chugEditorFieldAsked.exec(before);
  if (field !== null)
    return top === "workloads" || top === "selection" || top === "finalization"
      ? {
          asked: "Field",
          typed: field[2]?.length ?? 0,
          place: chugEditorPlaceOf(top),
        }
      : undefined;
  const value = chugEditorValueAsked.exec(before);
  if (value?.[1] !== undefined)
    return {
      asked: "Value",
      key: value[1],
      typed: value[2]?.length ?? 0,
      ...(/^\s/u.test(before) ? { place: chugEditorPlaceOf(top) } : {}),
    };
  const item = chugEditorItemAsked.exec(before);
  if (item === null) return undefined;
  const typed = item[2]?.length ?? 0;
  const owner = chugEditorOwnerOf(above, item[1]?.length ?? 0);
  if (owner?.key === "program") return { asked: "Nested", typed };
  return owner === undefined
    ? undefined
    : {
        asked: "Value",
        key: owner.key,
        typed,
        ...(owner.nested ? { place: chugEditorPlaceOf(top) } : {}),
      };
}

function chugEditorAbove(
  state: EditorState,
  line: { readonly number: number },
): readonly string[] {
  return Array.from(
    { length: line.number - 1 },
    (_, index) => state.doc.line(line.number - 1 - index).text,
  );
}

function chugEditorAskedAt(
  context: CompletionContext,
): ChugEditorAsked | undefined {
  const line = context.state.doc.lineAt(context.pos);
  return chugEditorAsked(
    line.text.slice(0, context.pos - line.from),
    chugEditorAbove(context.state, line),
  );
}

export function chugEditorOffered(
  asked: ChugEditorAsked,
  keys: readonly TicketYamlKey[],
): readonly Completion[] {
  switch (asked.asked) {
    case "Key":
    case "Nested":
    case "Field":
      return keys
        .filter(
          (key) =>
            key.place ===
            (asked.asked === "Field"
              ? asked.place
              : { Key: undefined, Nested: "Stage" as const }[asked.asked]),
        )
        .map((key) => ({
          label: key.key,
          apply: `${key.key}: `,
          info: key.hint,
          type: "property",
        }));
    case "Value":
      return (chugEditorKeyOf(keys, asked.key, asked.place)?.values ?? []).map(
        (value) => ({
          label: value.label,
          ...(value.detail === undefined ? {} : { detail: value.detail }),
          type: "constant",
        }),
      );
  }
}

function chugEditorCompletion(
  vocabulary: () => readonly TicketYamlKey[],
): (context: CompletionContext) => CompletionResult | null {
  return (context) => {
    const asked = chugEditorAskedAt(context);
    if (asked === undefined) return null;
    const options = chugEditorOffered(asked, vocabulary());
    return options.length === 0
      ? null
      : { from: context.pos - asked.typed, options };
  };
}

const chugEditorHintedKey = /^(\s*(?:-\s+)?)(\w+):/;

export function chugEditorKeyAt(
  line: string,
  column: number,
):
  | { readonly key: string; readonly from: number; readonly to: number }
  | undefined {
  const found = chugEditorHintedKey.exec(line);
  if (found?.[2] === undefined) return undefined;
  const from = found[1]?.length ?? 0;
  const to = from + found[2].length;
  return column < from || column > to ? undefined : { key: found[2], from, to };
}

function chugEditorHints(vocabulary: () => readonly TicketYamlKey[]) {
  return hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const at = chugEditorKeyAt(line.text, pos - line.from);
    if (at === undefined) return null;
    const place =
      at.from > 0
        ? chugEditorPlaceOf(chugEditorTopOf(chugEditorAbove(view.state, line)))
        : undefined;
    const hint = chugEditorKeyOf(vocabulary(), at.key, place)?.hint;
    if (hint === undefined || hint === "") return null;
    return {
      pos: line.from + at.from,
      end: line.from + at.to,
      above: true,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-key-hint";
        dom.textContent = hint;
        return { dom };
      },
    };
  });
}

const chugEditorGiven = Annotation.define<true>();

export const ticketHighlighting = HighlightStyle.define([
  { tag: [tags.propertyName, tags.keyword], color: "var(--syntax-key)" },
  { tag: tags.string, color: "var(--syntax-string)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--syntax-value)" },
  { tag: tags.comment, color: "var(--syntax-note)", fontStyle: "italic" },
]);

export const chugEditorStyles = {
  "&": {
    color: "var(--ink-1)",
    backgroundColor: "var(--surface-2)",
    height: "100%",
  },
  ".cm-scroller": { overflow: "auto" },
  ".cm-content": {
    fontFamily: "var(--font-mono)",
    fontSize: "var(--text-md)",
    caretColor: "var(--ink-1)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--surface-1)",
    color: "var(--ink-3)",
    border: "none",
    borderRight: "var(--hairline) solid var(--edge)",
  },
  ".cm-activeLine": { backgroundColor: "var(--bubble)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--bubble)" },
  ".cm-cursor": { borderLeftColor: "var(--ink-1)" },
  ".cm-inline-finding": {
    marginLeft: "var(--space-3)",
    color: "var(--tone-fail)",
    fontSize: "var(--text-sm)",
  },
  "@media (max-width: 40em)": {
    ".cm-content": { fontSize: "var(--text-unzoomed)" },
  },
  "@media (pointer: coarse)": {
    ".cm-foldGutter .cm-gutterElement, .cm-lint-marker": {
      minWidth: "var(--height-touch)",
      minHeight: "var(--height-touch)",
    },
  },
  ".cm-tooltip": {
    background: "var(--surface-1)",
    color: "var(--ink-1)",
    border: "var(--hairline) solid var(--edge)",
    borderRadius: "var(--radius-2)",
  },
  ".cm-key-hint, .cm-tooltip-lint": {
    maxWidth: "min(40em, 90vw)",
    padding: "var(--space-1) var(--space-2)",
    fontSize: "var(--text-sm)",
    fontFamily: "var(--font-prose)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--font-mono)",
    fontSize: "var(--text-md)",
    maxHeight: "16em",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    color: "var(--ink-1)",
    padding: "var(--space-1) var(--space-2)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    background: "var(--surface-2)",
    color: "var(--ink-1)",
  },
  ".cm-tooltip.cm-completionInfo": {
    maxWidth: "min(30em, 60vw)",
    padding: "var(--space-1) var(--space-2)",
    fontFamily: "var(--font-prose)",
    fontSize: "var(--text-sm)",
  },
  ".cm-fragment-reference": {
    textDecoration: "underline dotted",
    textUnderlineOffset: "0.2em",
  },
  ".cm-fragment-actions": { marginLeft: "var(--space-2)" },
  ".cm-fragment-action": {
    font: "inherit",
    color: "var(--ink-3)",
    background: "none",
    border: "none",
    cursor: "pointer",
    padding: "0 var(--space-1)",
  },
  ".cm-fragment-action:hover": { color: "var(--ink-1)" },
  ".cm-fragment-preview": {
    margin: "var(--space-1) 0 var(--space-1) var(--space-4)",
    padding: "var(--space-1) var(--space-3)",
    borderLeft: "var(--hairline) solid var(--edge)",
    background: "var(--surface-1)",
    fontFamily: "var(--font-mono)",
    whiteSpace: "pre-wrap",
  },
  ".cm-fragment-label": {
    color: "var(--ink-3)",
    fontSize: "var(--text-sm)",
    fontFamily: "var(--font-prose)",
  },
  ".cm-fragment-prose": { fontFamily: "var(--font-prose)" },
  ".cm-completionDetail": {
    color: "var(--ink-3)",
    marginLeft: "var(--space-2)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete .cm-completionMatchedText": {
    color: "inherit",
    fontWeight: "var(--weight-strong)",
  },
} as const;

const editorTheme = EditorView.theme(chugEditorStyles);

const chugEditorPhrases = {
  "Control character": { id: "ticket-authoring-editor-control-character" },
  close: { id: "ticket-authoring-editor-close" },
  "folded code": { id: "ticket-authoring-editor-folded-code" },
  to: { id: "ticket-authoring-editor-to" },
  unfold: { id: "ticket-authoring-editor-unfold" },
  "Fold line": { id: "ticket-authoring-editor-fold-line" },
  "Unfold line": { id: "ticket-authoring-editor-unfold-line" },
  "Folded lines": { id: "ticket-authoring-editor-folded-lines" },
  "Unfolded lines": { id: "ticket-authoring-editor-unfolded-lines" },
  Find: { id: "ticket-authoring-editor-find" },
  Replace: { id: "ticket-authoring-editor-replace-field" },
  next: { id: "ticket-authoring-editor-next" },
  previous: { id: "ticket-authoring-editor-previous" },
  all: { id: "ticket-authoring-editor-all" },
  "match case": { id: "ticket-authoring-editor-match-case" },
  regexp: { id: "ticket-authoring-editor-regexp" },
  "by word": { id: "ticket-authoring-editor-by-word" },
  replace: { id: "ticket-authoring-editor-replace" },
  "replace all": { id: "ticket-authoring-editor-replace-all" },
  "Go to line": { id: "ticket-authoring-editor-go-to-line" },
  go: { id: "ticket-authoring-editor-go" },
  "current match": { id: "ticket-authoring-editor-current-match" },
  "on line": { id: "ticket-authoring-editor-on-line" },
  "replaced $ matches": {
    id: "ticket-authoring-editor-replaced-matches",
    args: { count: "$" },
  },
  "replaced match on line $": {
    id: "ticket-authoring-editor-replaced-match",
    args: { line: "$" },
  },
  Diagnostics: { id: "ticket-authoring-editor-diagnostics" },
  "No diagnostics": { id: "ticket-authoring-editor-no-diagnostics" },
  Completions: { id: "ticket-authoring-editor-completions" },
  "Selection deleted": { id: "ticket-authoring-editor-selection-deleted" },
} as const satisfies Readonly<Record<string, Copy>>;

export function chugEditorPhrasesIn(text: CopyText): Record<string, string> {
  return Object.fromEntries(
    Object.entries(chugEditorPhrases).map(([phrase, copy]) => [
      phrase,
      text(copy),
    ]),
  );
}

function chugEditorExtensions(
  options: EditorOptions,
  vimCompartment: Compartment,
  vocabulary: () => readonly TicketYamlKey[],
  fragments: Extension,
): Extension {
  return [
    fragments,
    EditorState.phrases.of(chugEditorPhrasesIn(options.text)),
    vimCompartment.of(options.vim ? vim() : []),
    basicSetup,
    yaml(),
    syntaxHighlighting(ticketHighlighting),
    editorTheme,
    lintGutter(),
    inlineFindings,
    autocompletion({ override: [chugEditorCompletion(vocabulary)] }),
    chugEditorHints(vocabulary),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      const given = update.transactions.some(
        (transaction) => transaction.annotation(chugEditorGiven) === true,
      );
      if (update.docChanged && !given)
        options.onChange(update.state.doc.toString());
    }),
  ];
}

export function createChugEditor(
  parent: Element | DocumentFragment,
  options: EditorOptions,
): EditorHandle {
  const vimCompartment = new Compartment();
  let vocabulary = options.vocabulary;
  const fragments = chugFragments(ticketHighlighting, options.text);
  const state = EditorState.create({
    doc: options.doc,
    extensions: chugEditorExtensions(
      options,
      vimCompartment,
      () => vocabulary,
      fragments.extension,
    ),
  });
  const view = new EditorView({ state, parent });
  return {
    destroy() {
      view.destroy();
    },
    getValue() {
      return view.state.doc.toString();
    },
    focus() {
      view.focus();
    },
    foldAll() {
      foldAll(view);
    },
    unfoldAll() {
      unfoldAll(view);
    },
    setValue(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: chugEditorGiven.of(true),
      });
    },
    setVim(enabled) {
      view.dispatch({
        effects: vimCompartment.reconfigure(enabled ? vim() : []),
      });
    },
    setVocabulary(next) {
      vocabulary = next;
    },
    setCatalog(catalog) {
      fragments.setCatalog(view, catalog);
    },
    expandReferences() {
      fragments.expandAll(view);
    },
    collapseReferences() {
      fragments.collapseAll(view);
    },
    setProblems(problems) {
      view.dispatch(
        setDiagnostics(
          view.state,
          problems.map((problem) =>
            chugEditorDiagnosticOf(view.state, problem, options.text),
          ),
        ),
      );
    },
  };
}
