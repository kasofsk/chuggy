import { useEffect } from "react";
import type { ReactNode } from "react";

import "./CenteredPage.css";

function CenteredPageActions(props: {
  readonly primary?: ReactNode;
  readonly secondary?: ReactNode;
}): ReactNode {
  if (props.primary === undefined && props.secondary === undefined) return null;
  return (
    <div className="centered-page-actions">
      {props.primary}
      {props.secondary}
    </div>
  );
}

function useCenteredPageDocumentTitle(title: string, named: boolean): void {
  useEffect(() => {
    if (!named) return;
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title, named]);
}

export function CenteredPage(props: {
  readonly landmark: boolean;
  readonly title: string;
  readonly mark?: ReactNode;
  readonly children?: ReactNode;
  readonly primary?: ReactNode;
  readonly secondary?: ReactNode;
}): ReactNode {
  useCenteredPageDocumentTitle(props.title, props.landmark);
  const column = (
    <div className="centered-page-column">
      {props.mark === undefined ? null : (
        <div className="centered-page-mark">{props.mark}</div>
      )}
      <h1 className="centered-page-title">{props.title}</h1>
      {props.children === undefined ? null : (
        <div className="centered-page-body">{props.children}</div>
      )}
      <CenteredPageActions
        primary={props.primary}
        secondary={props.secondary}
      />
    </div>
  );
  if (props.landmark)
    return (
      <main className="centered-page centered-page-landmark">{column}</main>
    );
  return <div className="centered-page">{column}</div>;
}
