import { useBlocker } from "@tanstack/react-router";
import { Component, useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";
import { persistentStore } from "../ports.ts";

function useUnloadGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("beforeunload", guard);
    };
  }, [dirty]);
}

export function useAuthoringGuards(
  dirty: boolean,
  question: Copy = { id: "ticket-authoring-leave-question" },
): {
  readonly release: () => void;
} {
  const held = useRef(dirty);
  const text = useCopyText();
  useEffect(() => {
    held.current = dirty;
  }, [dirty]);
  useUnloadGuard(dirty);
  useBlocker({
    shouldBlockFn: () => held.current && !window.confirm(text(question)),
    enableBeforeUnload: false,
  });
  return {
    release: () => {
      held.current = false;
    },
  };
}

export function ticketYamlStoreKey(
  partition: PartitionIdentity,
  ticket: number | undefined,
): string {
  return `chug.ticket-yaml.${partition.tenant}/${partition.project}/${ticket === undefined ? "new" : String(ticket)}`;
}

export function ticketYamlDuplicateStoreKey(
  partition: PartitionIdentity,
  from: number,
): string {
  return `chug.ticket-yaml.${partition.tenant}/${partition.project}/duplicate/${String(from)}`;
}

export function ticketYamlStored(key: string): string | undefined {
  return persistentStore.read(key) ?? undefined;
}

export function ticketYamlKept(key: string, text: string): void {
  persistentStore.write(key, text);
}

function ticketYamlImagesStoreKey(key: string): string {
  return `${key}.images`;
}

export function ticketYamlImagesStored(key: string): readonly string[] {
  const stored = ticketYamlStored(ticketYamlImagesStoreKey(key));
  if (stored === undefined) return [];
  try {
    const read: unknown = JSON.parse(stored);
    return Array.isArray(read)
      ? read.filter((one): one is string => typeof one === "string")
      : [];
  } catch {
    return [];
  }
}

export function ticketYamlImagesKept(
  key: string,
  images: readonly string[],
): void {
  ticketYamlKept(ticketYamlImagesStoreKey(key), JSON.stringify(images));
}

function ticketYamlVersionStoreKey(key: string): string {
  return `${key}.version`;
}

export function ticketYamlVersionStored(key: string): number | undefined {
  const stored = ticketYamlStored(ticketYamlVersionStoreKey(key));
  if (stored === undefined || !/^[0-9]+$/u.test(stored)) return undefined;
  const version = Number(stored);
  return Number.isSafeInteger(version) ? version : undefined;
}

export function ticketYamlVersionKept(key: string, version: number): void {
  ticketYamlKept(ticketYamlVersionStoreKey(key), String(version));
}

export function ticketYamlForgotten(key: string): void {
  persistentStore.remove(key);
  persistentStore.remove(ticketYamlImagesStoreKey(key));
  persistentStore.remove(ticketYamlVersionStoreKey(key));
}

function ticketConfigurationStoreKey(partition: PartitionIdentity): string {
  return `chug.ticket-configuration.${partition.tenant}/${partition.project}`;
}

export function ticketConfigurationStored(
  partition: PartitionIdentity,
): string | undefined {
  return ticketYamlStored(ticketConfigurationStoreKey(partition));
}

export function ticketConfigurationKept(
  partition: PartitionIdentity,
  name: string,
): void {
  ticketYamlKept(ticketConfigurationStoreKey(partition), name);
}

export class EditorBoundary extends Component<
  { readonly fallback: ReactNode; readonly children: ReactNode },
  { readonly failed: boolean }
> {
  constructor(props: {
    readonly fallback: ReactNode;
    readonly children: ReactNode;
  }) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
