import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { useCopyHeld } from "./copyHeld.tsx";

import "./CopyButton.css";

export const copySaidMilliseconds = 2000;

function CopyMark(props: { readonly copied: boolean }): ReactNode {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="copy-mark">
      {props.copied ? (
        <path d="M3 8.5 L6.5 12 L13 4.5" />
      ) : (
        <>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 3.5 V3 A1.5 1.5 0 0 0 9 1.5 H3 A1.5 1.5 0 0 0 1.5 3 V9 A1.5 1.5 0 0 0 3 10.5 H3.5" />
        </>
      )}
    </svg>
  );
}

export interface CopyPress {
  readonly copied: boolean;
  readonly press: (text: string) => void;
}

export function useCopyPress(): CopyPress | undefined {
  const write = useCopyHeld();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  if (write === undefined) return undefined;
  return {
    copied,
    press: (text) => {
      void write(text).then((written) => {
        if (!written) return;
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          setCopied(false);
        }, copySaidMilliseconds);
      });
    },
  };
}

export function CopySaid(props: {
  readonly copied: boolean;
  readonly worded?: boolean;
}): ReactNode {
  const text = useCopyText();
  return (
    <span
      role="status"
      className={props.worded === true ? "copy-said" : "visually-hidden"}
    >
      {props.copied ? text({ id: "ui-copied" }) : ""}
    </span>
  );
}

function CopyButtonWord(props: {
  readonly copied: boolean;
  readonly label: string;
}): ReactNode {
  const text = useCopyText();
  const said = text({ id: "ui-copied" });
  return (
    <span className="copy-word" aria-hidden="true">
      <span className={props.copied ? "copy-word-unshown" : undefined}>
        {props.label}
      </span>
      <span className={props.copied ? undefined : "copy-word-unshown"}>
        {said}
      </span>
    </span>
  );
}

export function CopyButton(props: {
  readonly text: string;
  readonly label: string;
  readonly worded?: boolean;
  readonly labelled?: boolean;
}): ReactNode {
  const copy = useCopyPress();
  if (copy === undefined) return null;
  const labelled = props.labelled === true;
  return (
    <span className="copy">
      <CopySaid
        copied={copy.copied}
        worded={props.worded === true && !labelled}
      />
      <button
        type="button"
        className={
          labelled ? "copy-button copy-button-labelled" : "copy-button"
        }
        aria-label={props.label}
        onClick={() => {
          copy.press(props.text);
        }}
      >
        <CopyMark copied={copy.copied} />
        {labelled ? (
          <CopyButtonWord copied={copy.copied} label={props.label} />
        ) : null}
      </button>
    </span>
  );
}
