import { useMutation, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { useApiPorts } from "../app/browser/api.ts";
import { apiOrThrow, apiRead, apiSend } from "../app/core/apiRequest.ts";

export const agreementRoutedReadPath = "/api/v1/installation";
export const agreementRoutedWritePath = "/api/v1/appearance/choice";
export const agreementRoutedContent = "Installation read";

export function AgreementRouted(): ReactNode {
  const ports = useApiPorts();
  const read = useQuery({
    queryKey: ["agreementRouted"],
    queryFn: async ({ signal }) =>
      apiOrThrow(
        await apiRead(
          ports,
          { method: "GET", path: agreementRoutedReadPath, signal },
          () => agreementRoutedContent,
        ),
        (failure) => failure.outcome,
      ),
    staleTime: Infinity,
  });
  const write = useMutation({
    mutationFn: () =>
      apiSend(ports, {
        method: "PUT",
        path: agreementRoutedWritePath,
        body: {},
      }),
  });
  return (
    <div>
      <p>Routed</p>
      <p>{read.isError ? "Read failed" : (read.data ?? "Reading")}</p>
      <button
        type="button"
        onClick={() => {
          void read.refetch();
        }}
      >
        Read again
      </button>
      <button
        type="button"
        onClick={() => {
          write.mutate();
        }}
      >
        Write
      </button>
    </div>
  );
}
