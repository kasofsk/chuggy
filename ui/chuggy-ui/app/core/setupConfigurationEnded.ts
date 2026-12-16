import type { Copy } from "./copy.ts";

export type SetupBlank = "Image" | "Test";

export type SetupConfigurationEnded =
  | {
      readonly ended: "Written";
      readonly path: string;
      readonly blanks: readonly {
        readonly blank: SetupBlank;
        readonly field: string;
      }[];
    }
  | { readonly ended: "Kept"; readonly paths: readonly string[] }
  | { readonly ended: "Outside" };

export interface SetupCheckFault {
  readonly path: string;
  readonly fault: Copy;
  readonly detail: string | undefined;
  readonly fields: readonly string[];
}

export type SetupCheckEnded =
  | { readonly ended: "Clean"; readonly paths: readonly string[] }
  | {
      readonly ended: "Refused";
      readonly faults: readonly SetupCheckFault[];
      readonly count: number;
    }
  | { readonly ended: "Absent"; readonly directory: string }
  | { readonly ended: "Outside" };

export type SetupImportAnswered =
  | { readonly answered: "Imported" }
  | {
      readonly answered: "Refused";
      readonly refusal: Copy;
      readonly faults: readonly SetupCheckFault[];
    };
