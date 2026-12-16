import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";
import { copyOrDataText } from "../core/copy.ts";
import { sessionChangedReason } from "../core/sessionHolder.ts";
import { currentPath, reloadLocation } from "./ports.ts";
import { useSessionHolder, useSessionSnapshot } from "./session.tsx";
import { Button } from "./ui/Button.tsx";
import { CenteredPage } from "./ui/CenteredPage.tsx";
import { Locomotive } from "./ui/Locomotive.tsx";

export function SessionCard(props: {
  readonly title: string;
  readonly detail: string;
  readonly next?: string | undefined;
  readonly notes?: ReactNode;
  readonly media?: ReactNode;
  readonly action?: ReactNode;
}): ReactNode {
  return (
    <CenteredPage
      landmark
      title={props.title}
      mark={props.media}
      primary={props.action}
    >
      <p>{props.detail}</p>
      {props.next === undefined ? null : <p>{props.next}</p>}
      {props.notes === undefined ? null : (
        <div className="grid gap-1 text-sm text-ink-3">{props.notes}</div>
      )}
    </CenteredPage>
  );
}

export function SessionOpeningCard(): ReactNode {
  const text = useCopyText();
  return (
    <SessionCard
      title={text({ id: "session-opening" })}
      detail={text({ id: "session-loading" })}
      media={<Locomotive />}
    />
  );
}

export function SignedOutCard(): ReactNode {
  const holder = useSessionHolder();
  const snapshot = useSessionSnapshot();
  const text = useCopyText();
  const changed = snapshot.reason === sessionChangedReason;
  const ended = snapshot.reason !== undefined;
  return (
    <SessionCard
      title={text(
        changed
          ? { id: "session-changed-title" }
          : { id: "session-sign-in-title" },
      )}
      detail={copyOrDataText(
        text,
        snapshot.reason ?? { id: "session-signed-out" },
      )}
      next={
        changed
          ? text({ id: "session-changed-next" })
          : ended
            ? text({ id: "session-signed-out-next" })
            : undefined
      }
      action={
        <Button
          variant="primary"
          onClick={() => {
            if (changed) reloadLocation();
            else void holder.signIn(currentPath());
          }}
        >
          {text(changed ? { id: "session-reload" } : { id: "session-sign-in" })}
        </Button>
      }
    />
  );
}
