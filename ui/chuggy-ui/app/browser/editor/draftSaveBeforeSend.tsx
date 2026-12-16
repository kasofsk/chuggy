import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import type { DraftResponse } from "../../../../../src/contract/responses.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { draftRevisionSchema } from "../../../../../src/contract/requests.ts";
import type { z } from "zod";

import type { ApiPorts } from "../../core/apiRequest.ts";
import type { Copy } from "../../core/copy.ts";
import type { CreationFault } from "../../core/ticketCreation.ts";
import { draftRevisionSaved } from "../../core/ticketCreationRun.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";

export type DraftSaved = "Saved" | "Refused";

type DraftSave = () => Promise<DraftSaved>;

class DraftSaveHolder {
  #save: DraftSave | undefined;

  offered(save: DraftSave): () => void {
    this.#save = save;
    return () => {
      if (this.#save === save) this.#save = undefined;
    };
  }

  saved(): true | Promise<boolean> {
    const save = this.#save;
    if (save === undefined) return true;
    return save().then((saved) => saved === "Saved");
  }
}

const DraftSaves = createContext(new DraftSaveHolder());

export function DraftSaveHeld(props: {
  readonly children: ReactNode;
}): ReactNode {
  const [held] = useState(() => new DraftSaveHolder());
  return (
    <DraftSaves.Provider value={held}>{props.children}</DraftSaves.Provider>
  );
}

export function useDraftSavedBeforeSend(): () => true | Promise<boolean> {
  const held = useContext(DraftSaves);
  return useCallback(() => held.saved(), [held]);
}

export function draftSaveAttempt<Drawn extends { readonly attempt: string }>(
  refusal: string | undefined,
  attempt: Drawn,
):
  | Drawn
  | {
      readonly attempt: "Failed";
      readonly reason: string;
      readonly held: undefined;
    } {
  return refusal === undefined
    ? attempt
    : { attempt: "Failed", reason: refusal, held: undefined };
}

export type DraftSaveAssembled =
  | {
      readonly assembled: "Body";
      readonly revision: z.infer<typeof draftRevisionSchema>;
    }
  | { readonly assembled: "Faults"; readonly faults: readonly CreationFault[] };

export const draftSaveFaultsSentence: Copy = {
  id: "ticket-authoring-draft-unsaved",
};

export interface DraftSaveOffer {
  readonly ports: ApiPorts;
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly offered: boolean;
  readonly assemble: () => DraftSaveAssembled;
  readonly onFaults: (faults: readonly CreationFault[]) => void;
  readonly onSaved: (draft: DraftResponse) => void;
}

export interface DraftSaving {
  readonly refusal: string | undefined;
  readonly cleared: () => void;
}

export function useDraftSaveOffered(offer: DraftSaveOffer): DraftSaving {
  const held = useContext(DraftSaves);
  const [refusal, setRefusal] = useState<string>();
  const text = useCopyText();
  const latest = useRef(offer);
  useEffect(() => {
    latest.current = offer;
  });
  const { offered } = offer;
  useEffect(() => {
    if (!offered) return undefined;
    const save: DraftSave = async () => {
      const now = latest.current;
      const assembled = now.assemble();
      if (assembled.assembled === "Faults") {
        now.onFaults(assembled.faults);
        setRefusal(text(draftSaveFaultsSentence));
        return "Refused";
      }
      const ended = await draftRevisionSaved(
        now.ports,
        now.partition,
        now.ticket,
        assembled.revision,
        text,
      );
      if (ended.saved === "Refused") {
        setRefusal(ended.reason);
        return "Refused";
      }
      setRefusal(undefined);
      now.onSaved(ended.draft);
      return "Saved";
    };
    return held.offered(save);
  }, [held, offered, text]);
  return {
    refusal,
    cleared: () => {
      setRefusal(undefined);
    },
  };
}
