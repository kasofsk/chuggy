import { fireEvent, within } from "@testing-library/react";

import { turned } from "../screenHarness.tsx";
import type { DrawnStrict } from "../screenHarness.tsx";

export function inviteModesDrawn(dialog: HTMLElement): readonly string[] {
  return within(dialog)
    .queryAllByRole("radio")
    .filter((radio) => radio.closest('[aria-label="Invite by"]') !== null)
    .map(
      (radio) =>
        `${radio.textContent}${radio.getAttribute("aria-checked") === "true" ? "+" : ""}`,
    );
}

export function dialogFields(dialog: HTMLElement): readonly (string | null)[] {
  return within(dialog)
    .queryAllByRole<HTMLInputElement>("textbox")
    .map((box) => {
      const label = box.labels?.[0];
      return label === undefined
        ? box.getAttribute("aria-label")
        : (label.firstChild?.textContent ?? null);
    });
}

export function dialogActions(dialog: HTMLElement): readonly (string | null)[] {
  return within(dialog)
    .getAllByRole("button")
    .map((button) => button.textContent);
}

export async function inviteModeChosen(
  dialog: HTMLElement,
  mode: string,
): Promise<void> {
  await turned(() => {
    fireEvent.click(within(dialog).getByRole("radio", { name: mode }));
  });
}

export function pressedOutside(): void {
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
}

export function tokenHeldOutside(
  token: string,
  drawn: Pick<DrawnStrict, "sent" | "client">,
): readonly string[] {
  return [
    ...(document.body.textContent.includes(token) ? ["page"] : []),
    ...(JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes(
      token,
    )
      ? ["storage"]
      : []),
    ...(document.cookie.includes(token) ? ["cookie"] : []),
    ...(JSON.stringify(
      drawn.client
        .getQueryCache()
        .getAll()
        .map((one) => one.state.data),
    ).includes(token)
      ? ["read"]
      : []),
    ...(JSON.stringify(
      drawn.client
        .getMutationCache()
        .getAll()
        .map((one) => one.state.data),
    ).includes(token)
      ? ["write"]
      : []),
    ...(drawn.sent.some((request) => JSON.stringify(request).includes(token))
      ? ["request"]
      : []),
  ];
}
