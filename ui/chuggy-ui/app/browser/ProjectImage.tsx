import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type {
  ImageMediaType,
  PartitionIdentity,
} from "../../../../src/contract/http.ts";
import type { ProjectArtifactResponse } from "../../../../src/contract/responses.ts";
import { conversationBase64 } from "../core/conversationAttachments.ts";
import { projectImageQuery } from "../core/projectQueries.ts";
import { usePanelState } from "./api.ts";
import { PanelUnready } from "./DataPanel.tsx";
import { Lightbox } from "./ui/Lightbox.tsx";

export function projectImageSource(read: ProjectArtifactResponse): string {
  return `data:${read.mediaType};base64,${read.content}`;
}

export function useProjectImageSource(
  partition: PartitionIdentity,
  artifact: string,
): { readonly src: string | undefined; readonly failed: boolean } {
  const state = usePanelState(projectImageQuery(partition, artifact));
  if (state.state === "Ready")
    return {
      src: projectImageSource(state.value),
      failed: false,
    };
  return { src: undefined, failed: state.state !== "Pending" };
}

export function ProjectImage(props: {
  readonly partition: PartitionIdentity;
  readonly artifact: string;
  readonly alt: string;
  readonly className: string;
  readonly opens?: boolean;
}): ReactNode {
  const state = usePanelState(
    projectImageQuery(props.partition, props.artifact),
  );
  if (state.state !== "Ready") return <PanelUnready state={state} />;
  const src = projectImageSource(state.value);
  if (props.opens === true)
    return <Lightbox src={src} alt={props.alt} className={props.className} />;
  return <img className={props.className} src={src} alt={props.alt} />;
}

export function useProjectImageHeld(
  partition: PartitionIdentity,
): (artifact: string, mediaType: ImageMediaType, content: Uint8Array) => void {
  const client = useQueryClient();
  return (artifact, mediaType, content) => {
    const read: ProjectArtifactResponse = {
      mediaType,
      content: conversationBase64(content),
      encoding: "base64",
    };
    client.setQueryData(projectImageQuery(partition, artifact).queryKey, read);
  };
}
