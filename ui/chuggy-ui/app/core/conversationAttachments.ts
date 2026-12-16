import type { Copy } from "./copy.ts";

export interface ConversationAttachment {
  readonly mediaType: string;
  readonly content: Uint8Array<ArrayBuffer>;
}

export interface ConversationAttaches {
  readonly countMax: number;
  readonly mediaTypes: readonly string[];
}

export type ConversationAttachRefusal = "Bound" | "Type";

export interface ConversationAttached {
  readonly attached: readonly ConversationAttachment[];
  readonly refused?: ConversationAttachRefusal;
}

export function conversationAttachedWith(
  attached: readonly ConversationAttachment[],
  pasted: readonly ConversationAttachment[],
  attaches: ConversationAttaches,
): ConversationAttached {
  const taken = pasted.filter((image) =>
    attaches.mediaTypes.includes(image.mediaType),
  );
  const room = Math.max(0, attaches.countMax - attached.length);
  const next = [...attached, ...taken.slice(0, room)];
  const refused: ConversationAttachRefusal | undefined =
    taken.length > room
      ? "Bound"
      : taken.length < pasted.length
        ? "Type"
        : undefined;
  return refused === undefined
    ? { attached: next }
    : { attached: next, refused };
}

export function conversationAttachRefusalLine(
  refused: ConversationAttachRefusal,
  attaches: ConversationAttaches,
): Copy {
  switch (refused) {
    case "Bound":
      return {
        id: "conversation-attach-bound",
        args: { count: attaches.countMax },
      };
    case "Type":
      return {
        id: "conversation-attach-types",
        args: {
          types: attaches.mediaTypes
            .map((mediaType) =>
              mediaType.replace(/^image\//u, "").toUpperCase(),
            )
            .join(", "),
        },
      };
  }
}

export function conversationAttachmentsRestored(
  held: readonly ConversationAttachment[],
  back: readonly ConversationAttachment[],
): readonly ConversationAttachment[] {
  return back.length === 0 ? held : [...back, ...held];
}

export function conversationAttachmentsSame(
  a: readonly ConversationAttachment[],
  b: readonly ConversationAttachment[],
): boolean {
  return (
    a.length === b.length && a.every((attachment, at) => attachment === b[at])
  );
}

export function conversationBase64(bytes: Uint8Array): string {
  const sliceBytesCount = 0x8000;
  let latin1 = "";
  for (let at = 0; at < bytes.length; at += sliceBytesCount)
    latin1 += String.fromCharCode(...bytes.subarray(at, at + sliceBytesCount));
  return btoa(latin1);
}

const conversationAttachmentUris = new WeakMap<
  ConversationAttachment,
  string
>();

export function conversationAttachmentUri(
  attachment: ConversationAttachment,
): string {
  const made =
    conversationAttachmentUris.get(attachment) ??
    `data:${attachment.mediaType};base64,${conversationBase64(attachment.content)}`;
  conversationAttachmentUris.set(attachment, made);
  return made;
}
