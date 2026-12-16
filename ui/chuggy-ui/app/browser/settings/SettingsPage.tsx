import { useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ScreenTitle, useShellSlotsOffered } from "../shell/slots.tsx";
import { PageHeader } from "../ui/PageHeader.tsx";

export function useSettingsTenant(): string {
  const tenant = useParams({ strict: false }).tenant;
  if (tenant === undefined)
    throw new Error("a settings page was drawn at an address of no workspace");
  return tenant;
}

export function SettingsPage(props: {
  readonly title: string;
  readonly chips?: ReactNode;
  readonly headed?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const shelled = useShellSlotsOffered();
  if (props.headed === true)
    return (
      <div className="grid min-w-0 gap-4">
        <PageHeader title={props.title} status={props.chips} />
        {props.children}
      </div>
    );
  const titled = (
    <>
      <h1 className="text-md font-strong text-ink-1 truncate">{props.title}</h1>
      {props.chips}
    </>
  );
  return (
    <div className="grid min-w-0 gap-4">
      {shelled ? (
        <>
          <ScreenTitle>{props.title}</ScreenTitle>
          {props.chips === undefined ? null : (
            <div className="flex min-w-0 items-center gap-2">{props.chips}</div>
          )}
        </>
      ) : (
        <div className="flex min-w-0 items-center gap-2">{titled}</div>
      )}
      {props.children}
    </div>
  );
}
