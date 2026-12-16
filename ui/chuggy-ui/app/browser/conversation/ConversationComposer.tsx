import { ComposerPrimitive, useAuiState } from "@assistant-ui/react";
import { useRef } from "react";
import type {
  ChangeEvent,
  ClipboardEvent,
  DragEvent,
  MouseEvent,
  ReactNode,
} from "react";

import { textCodePointsCount } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationAttachmentUri,
  conversationAttachRefusalLine,
} from "../../core/conversationAttachments.ts";
import type {
  ConversationAttaches,
  ConversationAttachment,
  ConversationAttachRefusal,
} from "../../core/conversationAttachments.ts";
import type { ConversationCommandName } from "../../core/conversationCommand.ts";
import type { ConversationMentionItem } from "../../core/conversationMention.ts";
import { ConversationCommandsOffered } from "./ConversationCommands.tsx";
import { ConversationMentions } from "./ConversationMentions.tsx";

import "./conversation.css";

export type ConversationSent = "Sent" | "Kept";

export interface ConversationCommands {
  readonly offered: readonly ConversationCommandName[];
  readonly onCommand: (name: ConversationCommandName) => void;
  readonly said: ReactNode;
  readonly onDismiss: () => void;
}

export interface ConversationComposerProps {
  readonly takes: boolean;
  readonly charsMax: number;
  readonly attaches?: ConversationAttaches;
  readonly onSend: (
    text: string,
    attached: readonly ConversationAttachment[],
  ) => Promise<ConversationSent>;
  readonly onStop?: (turn: string) => Promise<void>;
  readonly note?: ReactNode;
  readonly holds?: boolean;
  readonly onEdit?: (text: string) => void;
  readonly back?: {
    readonly text: string;
    readonly attached?: readonly ConversationAttachment[];
    readonly taken: () => void;
  };
  readonly focusOnMount?: boolean;
  readonly mentions?: readonly ConversationMentionItem[];
  readonly commands?: ConversationCommands;
}

const conversationRowsMax = 8;

const conversationCounterShare = 0.8;

function ConversationSendGlyph(): ReactNode {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3">
      <path
        d="M8 13 L8 3 M4 7 L8 3 L12 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ConversationStopGlyph(): ReactNode {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3">
      <rect x="3" y="3" width="10" height="10" rx="2" fill="currentColor" />
    </svg>
  );
}

function ConversationAttachGlyph(): ReactNode {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3">
      <path
        d="M13 7.5 L8 12.5 A3 3 0 0 1 3.5 8 L9 2.5 A2 2 0 0 1 12 5.5 L6.5 11 A1 1 0 0 1 5 9.5 L10 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface ConversationComposerSurface {
  readonly busy: boolean;
  readonly stops: boolean;
  readonly stopIgnores: () => boolean;
  readonly stopRests: boolean;
}

export interface ConversationComposerAttached {
  readonly attached: readonly ConversationAttachment[];
  readonly attachRefused: ConversationAttachRefusal | undefined;
  readonly onAttach: (files: readonly File[]) => void;
  readonly onDetach: (attachment: ConversationAttachment) => void;
}

function conversationFilesImages(files: FileList | undefined): File[] {
  return Array.from(files ?? []).filter((file) =>
    file.type.startsWith("image/"),
  );
}

function ConversationAttachments(props: {
  readonly attaches: ConversationAttaches | undefined;
  readonly attached: readonly ConversationAttachment[];
  readonly removes: boolean;
  readonly onDetach: (attachment: ConversationAttachment) => void;
}): ReactNode {
  const text = useCopyText();
  if (props.attaches === undefined || props.attached.length === 0) return null;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <ul
        aria-label={text({ id: "conversation-images" })}
        className="flex flex-wrap gap-2"
      >
        {props.attached.map((attachment, at) => (
          <li key={at} className="relative">
            <img
              className="rounded-2 border-edge block h-[var(--space-7)] max-w-full border"
              src={conversationAttachmentUri(attachment)}
              alt={text({
                id: "conversation-image",
                args: { ordinal: String(at + 1) },
              })}
            />
            {props.removes ? (
              <button
                type="button"
                className="bg-surface-inverse text-ink-inverse rounded-circle absolute top-1 right-1 px-1 text-xs"
                aria-label={text({
                  id: "conversation-image-remove",
                  args: { ordinal: String(at + 1) },
                })}
                onMouseDown={conversationCaretKept}
                onClick={() => {
                  props.onDetach(attachment);
                }}
              >
                ×
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <span className="num text-ink-3 ml-auto text-xs">
        {props.attached.length} / {props.attaches.countMax}
      </span>
    </div>
  );
}

function conversationCaretKept(event: MouseEvent<HTMLButtonElement>): void {
  event.preventDefault();
}

function ConversationComposerStop(props: {
  readonly ignores: () => boolean;
  readonly rests: boolean;
}): ReactNode {
  const text = useCopyText();
  return (
    <ComposerPrimitive.Cancel
      className="conversation-stop"
      aria-disabled={props.rests ? true : undefined}
      onMouseDown={conversationCaretKept}
      onClick={(event) => {
        if (props.ignores()) event.preventDefault();
      }}
    >
      <span className="conversation-stop-mark">
        <ConversationStopGlyph />
      </span>
      <span className="visually-hidden">
        {text({ id: "conversation-stop" })}
      </span>
    </ComposerPrimitive.Cancel>
  );
}

function ConversationComposerSend(props: {
  readonly busy: boolean;
}): ReactNode {
  const text = useCopyText();
  return (
    <ComposerPrimitive.Send
      className="conversation-send"
      aria-busy={props.busy}
      onMouseDown={conversationCaretKept}
    >
      <span className="conversation-send-mark">
        <ConversationSendGlyph />
      </span>
      <span className="visually-hidden">
        {text({ id: "conversation-send" })}
      </span>
    </ComposerPrimitive.Send>
  );
}

function ConversationAttachPicker(props: {
  readonly attaches: ConversationAttaches;
  readonly onPick: (event: ChangeEvent<HTMLInputElement>) => void;
}): ReactNode {
  const text = useCopyText();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={picker}
        type="file"
        hidden
        multiple
        accept={props.attaches.mediaTypes.join(",")}
        onChange={(event) => {
          props.onPick(event);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        className="conversation-attach"
        aria-label={text({ id: "conversation-attach" })}
        onMouseDown={conversationCaretKept}
        onClick={() => {
          picker.current?.click();
        }}
      >
        <ConversationAttachGlyph />
      </button>
    </>
  );
}

function ConversationCommandSaid(props: {
  readonly commands: ConversationCommands;
}): ReactNode {
  const text = useCopyText();
  const commands = props.commands;
  if (commands.said === undefined || commands.said === null) return null;
  return (
    <div className="bg-surface-1 border-edge rounded-2 flex items-start gap-2 border px-3 py-2 text-xs">
      <div role="status" className="min-w-0 flex-1">
        {commands.said}
      </div>
      <button
        type="button"
        className="conversation-trigger text-ink-3 px-1"
        aria-label={text({ id: "conversation-dismiss" })}
        onMouseDown={conversationCaretKept}
        onClick={commands.onDismiss}
      >
        ×
      </button>
    </div>
  );
}

function ConversationComposerOffers(props: {
  readonly mentions: readonly ConversationMentionItem[] | undefined;
  readonly commands: ConversationCommands | undefined;
}): ReactNode {
  const commands = props.commands;
  return (
    <>
      {props.mentions === undefined ? null : (
        <ConversationMentions items={props.mentions} />
      )}
      {commands === undefined ? null : (
        <>
          <ConversationCommandsOffered
            offered={commands.offered}
            onCommand={commands.onCommand}
          />
          <ConversationCommandSaid commands={commands} />
        </>
      )}
    </>
  );
}

function ConversationComposerNote(props: {
  readonly note: ReactNode;
  readonly attaches: ConversationAttaches | undefined;
  readonly attachRefused: ConversationAttachRefusal | undefined;
  readonly count: number;
  readonly charsMax: number;
}): ReactNode {
  const text = useCopyText();
  return (
    <div className="conversation-note text-ink-3 flex flex-wrap items-baseline gap-3 text-xs">
      {props.note}
      {props.attaches === undefined ||
      props.attachRefused === undefined ? null : (
        <span role="status">
          {text(
            conversationAttachRefusalLine(props.attachRefused, props.attaches),
          )}
        </span>
      )}
      {props.count < props.charsMax * conversationCounterShare ? null : (
        <span className="num ml-auto">
          {props.count} / {props.charsMax}
        </span>
      )}
    </div>
  );
}

function conversationComposerTaken(
  props: ConversationComposerProps & ConversationComposerAttached,
  written: string,
): {
  readonly pasted: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  readonly detached: (attachment: ConversationAttachment) => void;
  readonly picked?: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly dropped: {
    readonly onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
    readonly onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  };
} {
  const takes = props.takes && props.attaches !== undefined;
  const taken = (
    files: FileList | undefined,
    event: { readonly preventDefault: () => void },
  ): void => {
    const images = conversationFilesImages(files);
    if (!takes || images.length === 0) return;
    event.preventDefault();
    props.onAttach(images);
    props.onEdit?.(written);
  };
  return {
    pasted: (event) => {
      taken(event.clipboardData.files, event);
    },
    detached: (attachment) => {
      props.onDetach(attachment);
      props.onEdit?.(written);
    },
    ...(takes
      ? {
          picked: (event: ChangeEvent<HTMLInputElement>) => {
            taken(event.target.files ?? undefined, event);
          },
        }
      : {}),
    dropped: takes
      ? {
          onDragOver: (event) => {
            if (event.dataTransfer.types.includes("Files"))
              event.preventDefault();
          },
          onDrop: (event) => {
            taken(event.dataTransfer.files, event);
          },
        }
      : {},
  };
}

function ConversationComposerControls(
  props: ConversationComposerSurface & {
    readonly attaches?: ConversationAttaches;
    readonly onPick:
      ((event: ChangeEvent<HTMLInputElement>) => void) | undefined;
  },
): ReactNode {
  return (
    <div className="conversation-controls">
      {props.attaches === undefined || props.onPick === undefined ? null : (
        <ConversationAttachPicker
          attaches={props.attaches}
          onPick={props.onPick}
        />
      )}
      {props.stops ? (
        <ConversationComposerStop
          ignores={props.stopIgnores}
          rests={props.stopRests}
        />
      ) : null}
      <ConversationComposerSend busy={props.busy} />
    </div>
  );
}

export function ConversationComposer(
  props: ConversationComposerProps &
    ConversationComposerSurface &
    ConversationComposerAttached,
): ReactNode {
  const text = useCopyText();
  const written = useAuiState((state) => state.composer.text);
  const taken = conversationComposerTaken(props, written);
  if (!props.takes && props.holds !== true)
    return (
      <div className="text-ink-3 flex flex-wrap justify-center gap-3 text-center">
        <span>{text({ id: "conversation-closed" })}</span>
        {props.note}
      </div>
    );
  return (
    <ComposerPrimitive.Unstable_TriggerPopoverRoot>
      <ComposerPrimitive.Root className="relative flex flex-col gap-1">
        <ConversationComposerOffers
          mentions={props.mentions}
          commands={props.commands}
        />
        <ConversationComposerNote
          note={props.note}
          attaches={props.attaches}
          attachRefused={props.attachRefused}
          count={textCodePointsCount(written)}
          charsMax={props.charsMax}
        />
        <ConversationAttachments
          attaches={props.attaches}
          attached={props.attached}
          removes={props.takes}
          onDetach={taken.detached}
        />
        <div
          className="conversation-field bg-surface-1 border-edge-control rounded-3 border"
          {...taken.dropped}
        >
          <ComposerPrimitive.Input
            className="conversation-input w-full resize-none border-0"
            minRows={1}
            maxRows={conversationRowsMax}
            maxLength={props.charsMax}
            readOnly={!props.takes}
            submitMode="enter"
            cancelOnEscape={false}
            aria-label={text({ id: "conversation-message" })}
            placeholder={text({ id: "conversation-message" })}
            autoFocus={props.focusOnMount === true}
            addAttachmentOnPaste={false}
            onPaste={taken.pasted}
            onChange={
              props.onEdit === undefined
                ? undefined
                : (event) => {
                    props.onEdit?.(event.target.value);
                  }
            }
          />
        </div>
        <ConversationComposerControls {...props} onPick={taken.picked} />
      </ComposerPrimitive.Root>
    </ComposerPrimitive.Unstable_TriggerPopoverRoot>
  );
}
