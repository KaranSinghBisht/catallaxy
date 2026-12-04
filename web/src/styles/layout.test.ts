import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

it("isolates bidirectional text and wraps unbroken strings in a text block", () => {
  const css = readFileSync(new URL("./layout.css", import.meta.url), "utf8");
  const block = /\.text-block\s*\{([^}]+)\}/.exec(css)?.[1];
  expect(block).toContain("unicode-bidi: isolate;");
  expect(block).toContain("overflow-wrap: anywhere;");
});
