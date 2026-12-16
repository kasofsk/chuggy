import { useCallback } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { ProjectImage } from "../ProjectImage.tsx";

export function useThreadImage(
  partition: PartitionIdentity,
): (artifact: string) => ReactNode {
  const text = useCopyText();
  const { tenant, project } = partition;
  return useCallback(
    (artifact: string) => (
      <ProjectImage
        partition={{ tenant, project }}
        artifact={artifact}
        alt={text({ id: "chat-image-sent" })}
        className="rounded-2 block max-h-(--height-clip) max-w-full"
        opens
      />
    ),
    [tenant, project, text],
  );
}
