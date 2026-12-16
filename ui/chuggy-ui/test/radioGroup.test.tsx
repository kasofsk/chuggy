import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { RadioGroup } from "../app/browser/ui/RadioGroup.tsx";
import { styleless } from "./styleless.ts";

const roles = [
  { value: "Admin", text: "Admin" },
  { value: "Member", text: "Member" },
];

const landings = [
  {
    value: "Push",
    text: "Push",
    description: "Commits straight onto the target branch",
  },
  {
    value: "PullRequest",
    text: "Pull request",
    description: "Opens a pull request into the target branch",
  },
];

function describedText(name: string): string | undefined {
  const referenced = screen
    .getByRole("radio", { name })
    .getAttribute("aria-describedby");
  if (referenced === null) return undefined;
  expect(referenced).not.toContain(" ");
  return document.getElementById(referenced)?.textContent ?? undefined;
}

afterEach(cleanup);

test("every option is a radio named by its own label, one of them checked", () => {
  render(
    <RadioGroup
      label="Workspace role"
      value="Member"
      options={roles}
      onChoose={() => undefined}
    />,
  );
  expect(
    screen.getByRole("radiogroup", { name: "Workspace role" }),
  ).toBeTruthy();
  const chosen = screen.getByRole("radio", { name: "Member" });
  expect(chosen.getAttribute("aria-checked")).toBe("true");
  expect(
    screen.getByRole("radio", { name: "Admin" }).getAttribute("aria-checked"),
  ).toBe("false");
  styleless();
});

test("pressing an option answers the value the roster gave it", () => {
  const chosen: string[] = [];
  render(
    <RadioGroup
      label="Workspace role"
      value="Member"
      options={roles}
      onChoose={(value) => chosen.push(value)}
    />,
  );
  fireEvent.click(screen.getByRole("radio", { name: "Admin" }));
  expect(chosen).toStrictEqual(["Admin"]);
});

test("a described option is described, by a reference that resolves", () => {
  render(
    <RadioGroup
      label="Landing"
      value="Push"
      options={landings}
      onChoose={() => undefined}
    />,
  );
  expect(describedText("Push")).toBe("Commits straight onto the target branch");
  expect(describedText("Pull request")).toBe(
    "Opens a pull request into the target branch",
  );
  styleless();
});

test("a roster describing nothing draws no description at all", () => {
  render(
    <RadioGroup
      label="Workspace role"
      value="Member"
      options={roles}
      onChoose={() => undefined}
    />,
  );
  expect(describedText("Admin")).toBe(undefined);
  expect(describedText("Member")).toBe(undefined);
  expect(document.querySelectorAll(".radio-about").length).toBe(0);
});

test("a disabled group still says which option is chosen, and takes none", () => {
  const chosen: string[] = [];
  render(
    <RadioGroup
      label="Landing"
      value="Push"
      options={landings}
      disabled
      onChoose={(value) => chosen.push(value)}
    />,
  );
  const other = screen.getByRole("radio", { name: "Pull request" });
  expect(other.getAttribute("data-disabled")).not.toBe(null);
  fireEvent.click(other);
  expect(chosen).toStrictEqual([]);
  expect(
    screen.getByRole("radio", { name: "Push" }).getAttribute("aria-checked"),
  ).toBe("true");
});

test("a disabled option is drawn and checked where it is the value, and takes no press", () => {
  const chosen: string[] = [];
  render(
    <RadioGroup
      label="Chat"
      value="InCluster"
      options={[
        { value: "InCluster", text: "Hosted", disabled: true },
        { value: "Pool", text: "Runners" },
      ]}
      onChoose={(value) => chosen.push(value)}
    />,
  );
  const kept = screen.getByRole("radio", { name: "Hosted" });
  expect(kept.getAttribute("aria-checked")).toBe("true");
  expect(kept.hasAttribute("disabled")).toBe(true);
  fireEvent.click(kept);
  fireEvent.click(screen.getByRole("radio", { name: "Runners" }));
  expect(chosen).toStrictEqual(["Pool"]);
  styleless();
});
