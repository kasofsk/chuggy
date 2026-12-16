import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

import { useViewportColumnAside } from "./viewport.ts";

export const shellSlotNames = ["topBar", "details"] as const;

export type ShellSlotName = (typeof shellSlotNames)[number];

export type ShellSlotFilled = ShellSlotName;

type ShellSlotNodes = Readonly<Record<ShellSlotName, HTMLElement | null>>;

type ShellSlotHolders = Readonly<
  Record<ShellSlotName, (node: HTMLElement | null) => void>
>;

interface ShellSlotsFilled {
  readonly topBar: boolean;
  readonly details: boolean;
  readonly detailsOpen: boolean;
}

interface ShellSlotsHeld {
  readonly nodes: ShellSlotNodes;
  readonly holders: ShellSlotHolders;
  readonly filled: ShellSlotsFilled;
  readonly fill: (
    name: ShellSlotFilled,
    filled: boolean,
    openFirst: boolean,
  ) => void;
  readonly detailsShow: (open: boolean) => void;
}

const shellSlotsContext = createContext<ShellSlotsHeld | undefined>(undefined);

const shellSlotsUnfilled: ShellSlotsFilled = {
  topBar: false,
  details: false,
  detailsOpen: false,
};

function useShellSlotsHeld(): ShellSlotsHeld {
  const held = useContext(shellSlotsContext);
  if (held === undefined)
    throw new Error("a shell slot was drawn outside the shell");
  return held;
}

export function ShellSlots(props: { readonly children: ReactNode }): ReactNode {
  const [nodes, setNodes] = useState<ShellSlotNodes>({
    topBar: null,
    details: null,
  });
  const [filled, setFilled] = useState<ShellSlotsFilled>(shellSlotsUnfilled);
  const holders = useMemo<ShellSlotHolders>(() => {
    const holder =
      (name: ShellSlotName) =>
      (node: HTMLElement | null): void => {
        setNodes((held) =>
          held[name] === node ? held : { ...held, [name]: node },
        );
      };
    return {
      topBar: holder("topBar"),
      details: holder("details"),
    };
  }, []);
  const fill = useCallback(
    (name: ShellSlotFilled, taken: boolean, openFirst: boolean) => {
      setFilled((held) =>
        name === "topBar"
          ? { ...held, topBar: taken }
          : { ...held, details: taken, detailsOpen: taken && openFirst },
      );
    },
    [],
  );
  const detailsShow = useCallback((open: boolean) => {
    setFilled((held) => ({ ...held, detailsOpen: open }));
  }, []);
  const held = useMemo<ShellSlotsHeld>(
    () => ({ nodes, holders, filled, fill, detailsShow }),
    [nodes, holders, filled, fill, detailsShow],
  );
  return (
    <shellSlotsContext.Provider value={held}>
      {props.children}
    </shellSlotsContext.Provider>
  );
}

export function useShellSlotsOffered(): boolean {
  return useContext(shellSlotsContext) !== undefined;
}

export function useShellSlotsFilled(): ShellSlotsFilled {
  return useShellSlotsHeld().filled;
}

export function useShellSlotHolder(
  name: ShellSlotName,
): (node: HTMLElement | null) => void {
  return useShellSlotsHeld().holders[name];
}

export function useShellDetailsShow(): (open: boolean) => void {
  return useShellSlotsHeld().detailsShow;
}

function ShellSlotFill(props: {
  readonly name: ShellSlotFilled;
  readonly openFirst: boolean;
}): null {
  const fill = useShellSlotsHeld().fill;
  const name = props.name;
  const openFirst = props.openFirst;
  useEffect(() => {
    fill(name, true, openFirst);
    return () => {
      fill(name, false, openFirst);
    };
  }, [fill, name, openFirst]);
  return null;
}

function ShellSlotPortal(props: {
  readonly name: ShellSlotName;
  readonly children: ReactNode;
}): ReactNode {
  const node = useShellSlotsHeld().nodes[props.name];
  return node === null ? null : createPortal(props.children, node);
}

export function TopBarSlot(props: { readonly children: ReactNode }): ReactNode {
  return (
    <>
      <ShellSlotFill name="topBar" openFirst={false} />
      <ShellSlotPortal name="topBar">{props.children}</ShellSlotPortal>
    </>
  );
}

export function ScreenTitle(props: {
  readonly children: ReactNode;
}): ReactNode {
  return <h1 className="visually-hidden">{props.children}</h1>;
}

export function DetailsSlot(props: {
  readonly children: ReactNode;
  readonly openFirst?: boolean | undefined;
}): ReactNode {
  const beside = useViewportColumnAside();
  const [openFirst, decided] = useState<boolean>();
  if (openFirst === undefined && beside !== undefined)
    decided(props.openFirst === true && beside);
  return (
    <>
      <ShellSlotFill name="details" openFirst={openFirst === true} />
      <ShellSlotPortal name="details">{props.children}</ShellSlotPortal>
    </>
  );
}
