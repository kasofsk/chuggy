import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { projectMarkInitial, projectMarkTint } from "../core/projectMark.ts";
import type { ProjectMarkSize } from "../core/projectMark.ts";
import { useProjectImageSource } from "./ProjectImage.tsx";

import "./ProjectMark.css";

interface ProjectMarkDrawn {
  readonly name: string;
  readonly size: ProjectMarkSize;
  readonly alone: boolean;
}

function projectMarkSaid(
  drawn: ProjectMarkDrawn,
): Readonly<Record<string, string>> {
  return drawn.alone
    ? { role: "img", "aria-label": drawn.name }
    : { "aria-hidden": "true" };
}

function ProjectMarkInitial(props: ProjectMarkDrawn): ReactNode {
  return (
    <span
      className={`project-mark project-mark-${props.size}`}
      data-tint={projectMarkTint(props.name)}
      translate="no"
      {...projectMarkSaid(props)}
    >
      {projectMarkInitial(props.name)}
    </span>
  );
}

function ProjectMarkIcon(
  props: ProjectMarkDrawn & {
    readonly partition: PartitionIdentity;
    readonly icon: string;
  },
): ReactNode {
  const read = useProjectImageSource(props.partition, props.icon);
  const [broken, setBroken] = useState(false);
  if (read.failed || broken) return <ProjectMarkInitial {...props} />;
  const box = `project-mark project-mark-${props.size}`;
  if (read.src === undefined)
    return <span className={box} {...projectMarkSaid(props)} />;
  return (
    <span className={box}>
      <img
        src={read.src}
        alt={props.alone ? props.name : ""}
        decoding="async"
        onError={() => {
          setBroken(true);
        }}
      />
    </span>
  );
}

export function ProjectMark(props: {
  readonly partition: PartitionIdentity;
  readonly name: string;
  readonly icon: string | undefined;
  readonly size: ProjectMarkSize;
  readonly alone?: boolean;
}): ReactNode {
  const drawn = {
    name: props.name,
    size: props.size,
    alone: props.alone === true,
  };
  return props.icon === undefined ? (
    <ProjectMarkInitial {...drawn} />
  ) : (
    <ProjectMarkIcon
      key={props.icon}
      {...drawn}
      partition={props.partition}
      icon={props.icon}
    />
  );
}
