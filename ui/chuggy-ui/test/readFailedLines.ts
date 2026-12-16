import { screen } from "@testing-library/react";

export function readFailedLines(
  within: ParentNode = document,
): readonly string[] {
  return [...within.querySelectorAll(".read-failed .notice")].map(
    (line) => line.textContent,
  );
}

export async function findReadFailedLine(word: string): Promise<string> {
  const drawn = await screen.findByText(word);
  const line = drawn.closest(".read-failed .notice");
  if (line === null) throw new Error(`${word} is not a failed read's word`);
  return line.textContent;
}
