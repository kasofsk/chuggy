import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { Input } from "../app/browser/ui/Input.tsx";
import { Panel } from "../app/browser/ui/Panel.tsx";
import { Textarea, textareaRowsLeast } from "../app/browser/ui/Textarea.tsx";
import { styleless } from "./styleless.ts";

afterEach(cleanup);

test("an input answers to its label, carries its unit and says it was refused", () => {
  const typed: string[] = [];
  render(
    <Input
      numeric
      label="Tokens"
      unit="tokens"
      value="500"
      placeholder="200000"
      invalid
      onChange={(value) => typed.push(value)}
    />,
  );
  const box = screen.getByLabelText<HTMLInputElement>("Tokens");
  expect(box.value).toBe("500");
  expect(box.placeholder).toBe("200000");
  expect(box.getAttribute("aria-invalid")).toBe("true");
  expect(box.getAttribute("inputmode")).toBe("numeric");
  expect(screen.getByText("tokens").classList.contains("input-unit")).toBe(
    true,
  );
  fireEvent.change(box, { target: { value: "600" } });
  expect(typed).toStrictEqual(["600"]);
  styleless();
});

test("a read-only input holds its value for a reader to select, and is one the browser types nothing into", () => {
  render(<Input readOnly label="Link" value="https://chuggy.example/x" />);
  const box = screen.getByLabelText<HTMLInputElement>("Link");
  expect(box.value).toBe("https://chuggy.example/x");
  expect(box.readOnly).toBe(true);
  expect(box.disabled).toBe(false);
  styleless();
});

test("an input that takes typing is not read only", () => {
  render(<Input label="Title" value="" onChange={() => undefined} />);
  expect(screen.getByLabelText<HTMLInputElement>("Title").readOnly).toBe(false);
});

test("an input with no unit and no numeric flag draws neither", () => {
  const { container } = render(
    <Input label="Title" value="" onChange={() => undefined} />,
  );
  expect(container.querySelector(".input-unit")).toBeNull();
  expect(container.querySelector(".input")?.hasAttribute("data-numeric")).toBe(
    false,
  );
  expect(screen.getByLabelText("Title").getAttribute("aria-invalid")).toBe(
    "false",
  );
});

test("an input told it takes nothing typed is disabled with what it holds, and any other is not", () => {
  render(
    <>
      <Input
        label="Held"
        value="northwind"
        disabled
        onChange={() => undefined}
      />
      <Input label="Open" value="" onChange={() => undefined} />
    </>,
  );
  const held = screen.getByLabelText<HTMLInputElement>("Held");
  expect(held.disabled).toBe(true);
  expect(held.value).toBe("northwind");
  expect(screen.getByLabelText<HTMLInputElement>("Open").disabled).toBe(false);
});

test("a textarea opens at the fallback height and marks its own face", () => {
  render(
    <Textarea
      mono
      label="Base prompt"
      value="choose the next ticket"
      onChange={() => undefined}
    />,
  );
  const box = screen.getByLabelText<HTMLTextAreaElement>("Base prompt");
  expect(box.rows).toBe(textareaRowsLeast);
  expect(box.hasAttribute("data-mono")).toBe(true);
  expect(box.value).toBe("choose the next ticket");
  styleless();
});

test("a proportional textarea is not marked as mono", () => {
  render(<Textarea label="North Star" value="" onChange={() => undefined} />);
  expect(screen.getByLabelText("North Star").hasAttribute("data-mono")).toBe(
    false,
  );
});

test("a section panel draws its about line and its foot", () => {
  const { container } = render(
    <Panel
      variant="section"
      title="Limits"
      about="What one decision may spend."
      foot={<button type="button">Save changes</button>}
    >
      <p>Tokens</p>
    </Panel>,
  );
  const region = screen.getByRole("region", { name: "Limits" });
  expect(region.classList.contains("rounded-2")).toBe(true);
  expect(screen.getByText("What one decision may spend.")).toBeDefined();
  expect(container.querySelector("footer.panel-foot")).not.toBeNull();
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDefined();
  styleless();
});

test("a panel given no about line and no foot draws neither", () => {
  const { container } = render(
    <Panel title="Provenance">
      <p>Stage 1</p>
    </Panel>,
  );
  expect(container.querySelector(".panel-about")).toBeNull();
  expect(container.querySelector("footer.panel-foot")).toBeNull();
});
