import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent, ReactNode } from "react";

import { briefImagesMax } from "../../../../src/contract/brief.ts";
import { imageMediaTypes } from "../../../../src/contract/http.ts";
import type {
  ImageMediaType,
  PartitionIdentity,
} from "../../../../src/contract/http.ts";
import type { ApiPorts, ApiResult } from "../core/apiRequest.ts";
import { apiUploadProjectArtifact } from "../core/apiRoutes.ts";
import { consoleWriteKey } from "../core/consoleWrite.ts";
import type { ConsoleWrite } from "../core/consoleWrite.ts";
import {
  creationImageMediaType,
  creationImagesBoundSentence,
  creationImagesTaken,
  creationImageTypesLabel,
  creationImageUploadSentence,
} from "../core/ticketCreation.ts";
import type { TicketCreationForm } from "../core/ticketCreation.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import type { Copy, CopyText } from "../core/copy.ts";
import { useConsoleWrite } from "./consoleWrite.tsx";
import { ProjectImage, useProjectImageHeld } from "./ProjectImage.tsx";
import { Button } from "./ui/Button.tsx";

export interface CreationImagesApi {
  readonly ports: ApiPorts;
  readonly partition: PartitionIdentity;
  readonly storeKey: string;
}

interface FormEdit {
  readonly form: TicketCreationForm;
  readonly onChange: (form: TicketCreationForm) => void;
}

interface CreationImageUploaded {
  readonly artifact: string;
  readonly mediaType: ImageMediaType;
  readonly content: Uint8Array<ArrayBuffer>;
}

async function creationImagesUploaded(
  ports: ApiPorts,
  partition: PartitionIdentity,
  files: readonly File[],
): Promise<ApiResult<readonly CreationImageUploaded[]>> {
  const uploaded: CreationImageUploaded[] = [];
  for (const file of files) {
    const mediaType = creationImageMediaType(file.type);
    if (mediaType === undefined) continue;
    const content = new Uint8Array(await file.arrayBuffer());
    const answered = await apiUploadProjectArtifact(ports, partition, {
      mediaType,
      content,
    });
    if (answered.outcome !== "Ok") return answered;
    uploaded.push({ artifact: answered.value.artifact, mediaType, content });
  }
  return { outcome: "Ok", value: uploaded };
}

function creationImagesWrite(
  api: CreationImagesApi,
  held: ReturnType<typeof useProjectImageHeld>,
  text: CopyText,
): ConsoleWrite<readonly File[], readonly CreationImageUploaded[]> {
  const { ports, partition } = api;
  return {
    mutationKey: consoleWriteKey("creation-images", api.storeKey),
    write: (_ports, files) => creationImagesUploaded(ports, partition, files),
    refusal: (failure) => text(creationImageUploadSentence(failure)),
    landed: (_client, uploaded) => {
      for (const image of uploaded)
        held(image.artifact, image.mediaType, image.content);
      return Promise.resolve();
    },
  };
}

function useCreationImagesAttach(props: FormEdit & CreationImagesApi) {
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const text = useCopyText();
  const uploading = useConsoleWrite(
    creationImagesWrite(props, useProjectImageHeld(props.partition), text),
    { drawn: true },
  );
  const [bound, setBound] = useState<Copy | undefined>(undefined);
  const attach = (files: readonly File[]): void => {
    const offered = creationImagesTaken(props.form.images.length, files);
    setBound(offered.refused);
    if (offered.taken.length === 0) {
      uploading.reset();
      return;
    }
    uploading.mutate(offered.taken, {
      onSuccess: (uploaded) => {
        const now = latest.current.form;
        latest.current.onChange({
          ...now,
          images: [...now.images, ...uploaded.map((image) => image.artifact)],
        });
      },
    });
  };
  const refused = uploading.isPending
    ? undefined
    : (uploading.error?.message ??
      (bound === undefined ? undefined : text(bound)));
  return { busy: uploading.isPending, refused, attach };
}

function CreationImagesNote(props: {
  readonly busy: boolean;
  readonly refused: string | undefined;
  readonly count: number;
}): ReactNode {
  const text = useCopyText();
  return (
    <p className="text-ink-3 m-0 text-sm" role="status">
      <span className="num">
        {props.count} / {briefImagesMax}
      </span>
      {props.busy
        ? ` · ${text({ id: "ticket-authoring-images-uploading" })}`
        : null}
      {props.refused === undefined ? null : (
        <span className="text-tone-fail"> · {props.refused}</span>
      )}
    </p>
  );
}

function CreationImagesHeld(
  props: FormEdit & { readonly partition: PartitionIdentity },
): ReactNode {
  const { form, onChange } = props;
  const text = useCopyText();
  if (form.images.length === 0) return null;
  return (
    <ul
      aria-label={text({ id: "ticket-authoring-images" })}
      className="m-0 flex flex-wrap gap-2 p-0"
    >
      {form.images.map((artifact, at) => (
        <li key={artifact} className="flex items-end gap-1">
          <ProjectImage
            partition={props.partition}
            artifact={artifact}
            alt={text({
              id: "ticket-authoring-image",
              args: { number: String(at + 1) },
            })}
            className="rounded-2 border-edge block h-[calc(var(--space-7)*2)] max-w-full border"
          />
          <Button
            size="sm"
            onClick={() => {
              onChange({
                ...form,
                images: form.images.filter((_, index) => index !== at),
              });
            }}
          >
            {text({ id: "ticket-authoring-remove" })}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function CreationImagesPick(props: {
  readonly full: boolean;
  readonly busy: boolean;
  readonly onFiles: (files: readonly File[]) => void;
}): ReactNode {
  const text = useCopyText();
  return (
    <div
      tabIndex={0}
      role="group"
      className="creation-row"
      aria-label={text({ id: "ticket-authoring-images-drop" })}
    >
      <span>{text({ id: "ticket-authoring-attach" })}</span>
      <input
        type="file"
        multiple
        accept={imageMediaTypes.join(",")}
        aria-label={text({ id: "ticket-authoring-attach-images" })}
        disabled={props.full || props.busy}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) props.onFiles(files);
        }}
      />
      <span className="creation-hint text-ink-3 text-xs">
        {text(
          props.full
            ? creationImagesBoundSentence
            : {
                id: "ticket-authoring-images-pick",
                args: { types: creationImageTypesLabel },
              },
        )}
      </span>
    </div>
  );
}

export function CreationImages(
  props: FormEdit & { readonly api: CreationImagesApi },
): ReactNode {
  const { form } = props;
  const text = useCopyText();
  const { busy, refused, attach } = useCreationImagesAttach({
    ...props,
    ...props.api,
  });
  const offered = (
    files: FileList | null,
    event: { readonly preventDefault: () => void },
  ): void => {
    const held = Array.from(files ?? []);
    if (held.length === 0) return;
    event.preventDefault();
    if (!busy) attach(held);
  };
  return (
    <fieldset
      className="creation-set"
      onPaste={(event: ClipboardEvent<HTMLFieldSetElement>) => {
        offered(event.clipboardData.files, event);
      }}
      onDragOver={(event: DragEvent<HTMLFieldSetElement>) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event: DragEvent<HTMLFieldSetElement>) => {
        offered(event.dataTransfer.files, event);
      }}
    >
      <legend>{text({ id: "ticket-authoring-images" })}</legend>
      <CreationImagesHeld
        form={form}
        onChange={props.onChange}
        partition={props.api.partition}
      />
      <CreationImagesPick
        full={form.images.length >= briefImagesMax}
        busy={busy}
        onFiles={attach}
      />
      <CreationImagesNote
        busy={busy}
        refused={refused}
        count={form.images.length}
      />
    </fieldset>
  );
}
