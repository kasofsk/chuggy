import { useMemo } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { creatorNamesOf } from "../core/labels.ts";
import { useProjectPeople } from "./settings/projectPermissionsResource.ts";

const creatorNamesNone: ReadonlyMap<string, string> = new Map();

export function useCreatorNames(
  partition: PartitionIdentity,
): ReadonlyMap<string, string> {
  const people = useProjectPeople(partition);
  return useMemo(
    () =>
      people.state === "Ready"
        ? creatorNamesOf(people.value.people)
        : creatorNamesNone,
    [people],
  );
}
