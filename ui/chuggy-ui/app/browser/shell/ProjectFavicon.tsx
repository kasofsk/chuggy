import { useEffect } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useProjectImageSource } from "../ProjectImage.tsx";
import { useProjectIcon } from "../projectNamed.ts";

export function projectFaviconPointed(
  head: HTMLHeadElement,
  src: string,
): () => void {
  const were = [
    ...head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'),
  ].map((link) => ({
    link,
    href: link.getAttribute("href"),
    type: link.getAttribute("type"),
  }));
  for (const { link } of were) {
    link.setAttribute("href", src);
    link.removeAttribute("type");
  }
  return () => {
    for (const { link, href, type } of were) {
      if (href === null) link.removeAttribute("href");
      else link.setAttribute("href", href);
      if (type !== null) link.setAttribute("type", type);
    }
  };
}

function ProjectFaviconPointed(props: {
  readonly partition: PartitionIdentity;
  readonly icon: string;
}): null {
  const { src } = useProjectImageSource(props.partition, props.icon);
  useEffect(
    () =>
      src === undefined ? undefined : projectFaviconPointed(document.head, src),
    [src],
  );
  return null;
}

export function ProjectFavicon(props: {
  readonly partition: PartitionIdentity;
}): ReactNode {
  const icon = useProjectIcon()(props.partition);
  return icon === undefined ? null : (
    <ProjectFaviconPointed key={icon} partition={props.partition} icon={icon} />
  );
}
