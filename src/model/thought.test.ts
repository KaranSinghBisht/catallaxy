import { describe, expect, it } from "vitest";
import { strictSchema } from "./schema";
import { decideReplySchema, decideSchema, MAX_THOUGHT_CHARS, oneLineThought } from "./thought";

describe("the decide tool's input", () => {
  it("asks for the thought first and the decision second, with no length keyword a strict tool would refuse", () => {
    const schema = strictSchema(decideSchema);
    expect(Object.keys(schema.properties as object)).toEqual(["thought", "act"]);
    expect(schema.required).toEqual(["thought", "act"]);
    expect(JSON.stringify(schema)).not.toMatch(/maxLength|minLength/);
  });

  it("is read back by its decision alone", () => {
    expect(decideReplySchema.safeParse({ act: true }).success).toBe(true);
    expect(decideReplySchema.safeParse({ thought: 3, act: false }).success).toBe(true);
    expect(decideReplySchema.safeParse({ thought: "A quote is needed." }).success).toBe(false);
    expect(decideReplySchema.safeParse({ thought: "A quote is needed.", act: "yes" }).success).toBe(false);
  });
});

describe("a stored thought", () => {
  it("is one trimmed line", () => {
    expect(oneLineThought("  Needs\r\n a quote;\tmine\u0000gives it.  ")).toBe("Needs a quote; mine gives it.");
  });

  it("is absent when the reply holds no text", () => {
    for (const raw of [undefined, null, 12, {}, "", " \n\t "]) expect(oneLineThought(raw)).toBeNull();
  });

  it("keeps a thought of the cap as it is and cuts a longer one with an ellipsis", () => {
    const exact = "a".repeat(MAX_THOUGHT_CHARS);
    expect(oneLineThought(exact)).toBe(exact);
    expect(oneLineThought("a".repeat(MAX_THOUGHT_CHARS + 1))).toBe(`${"a".repeat(MAX_THOUGHT_CHARS - 1)}…`);
    // No space is left before the ellipsis.
    expect(oneLineThought(`${"a".repeat(MAX_THOUGHT_CHARS - 2)} bcd`)).toBe(`${"a".repeat(MAX_THOUGHT_CHARS - 2)}…`);
  });

  it("counts characters, so a cut never splits one in two", () => {
    const cut = oneLineThought("📈".repeat(MAX_THOUGHT_CHARS + 5)) ?? "";
    expect(Array.from(cut)).toHaveLength(MAX_THOUGHT_CHARS);
    expect(cut.endsWith("📈…")).toBe(true);
  });
});
