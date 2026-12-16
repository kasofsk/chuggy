import {
  asConfigurationVersion,
  type ConfigurationVersion,
} from "../../interpreter/repositoryConfigurationIdentity.ts";
import { projectRowCounter } from "./rows.ts";

export interface ConfigurationVersionRow {
  readonly version_name: string | null;
  readonly version_number: string | null;
}

export function configurationVersionOf(
  row: ConfigurationVersionRow,
): ConfigurationVersion | undefined {
  if (row.version_name === null || row.version_number === null)
    return undefined;
  return asConfigurationVersion({
    name: row.version_name,
    number: projectRowCounter(row.version_number, "configuration version"),
  });
}
