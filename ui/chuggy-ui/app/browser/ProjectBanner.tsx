import { useRef, useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { projectImagesQuery } from "../core/projectQueries.ts";
import { usePanelState } from "./api.ts";
import { persistentStore } from "./ports.ts";
import { projectBannersRead } from "./projectBanners.ts";
import { useProjectImageSource } from "./ProjectImage.tsx";
import { useHeadroomGone } from "./ui/useHeadroom.ts";

import "./ProjectBanner.css";

function ProjectBannerBand(props: {
  readonly partition: PartitionIdentity;
  readonly banner: string;
}): ReactNode {
  const read = useProjectImageSource(props.partition, props.banner);
  const [broken, setBroken] = useState(false);
  const band = useRef<HTMLDivElement>(null);
  const gone = useHeadroomGone(band);
  if (read.failed || broken) return null;
  return (
    <div className="project-banner" ref={band} data-gone={gone || undefined}>
      {read.src === undefined ? null : (
        <img
          src={read.src}
          alt=""
          decoding="async"
          onError={() => {
            setBroken(true);
          }}
        />
      )}
    </div>
  );
}

export type ProjectBannerHeld =
  | { readonly settled: false }
  | { readonly settled: true; readonly banner: string | undefined };

export function useProjectBannerHeld(
  partition: PartitionIdentity,
): ProjectBannerHeld {
  const [choice] = useState(() => projectBannersRead(persistentStore));
  const images = usePanelState({
    ...projectImagesQuery(partition),
    enabled: choice === "Shown",
  });
  if (choice === "Hidden") return { settled: true, banner: undefined };
  if (images.state === "Pending") return { settled: false };
  return {
    settled: true,
    banner: images.state === "Ready" ? images.value.banner : undefined,
  };
}

export function ProjectBanner(props: {
  readonly partition: PartitionIdentity;
  readonly held: ProjectBannerHeld;
}): ReactNode {
  return !props.held.settled || props.held.banner === undefined ? null : (
    <ProjectBannerBand
      key={props.held.banner}
      partition={props.partition}
      banner={props.held.banner}
    />
  );
}
