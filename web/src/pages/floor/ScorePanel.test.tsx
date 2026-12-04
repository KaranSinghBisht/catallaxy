import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Evidence } from "../../data/schemas";
import { MemoView } from "./ScorePanel";

const memoItem = (input: unknown): Evidence => ({ n: 3, step: 3, mind: "m07", role: "reporter", input, output: "{}", ok: true, final: true });
const base = { findings: [], venue: null, tokens_out: null, text: "Within 2% impact." };

describe("the memo", () => {
  it("shows the answer to a question, with a neutral tag", () => {
    const html = renderToStaticMarkup(<MemoView evidence={memoItem({ ...base, decision: "report", answer_units: "87822742111" })} />);
    expect(html).toContain('<span class="tag">report</span>');
    expect(html).toContain('Answer: <span class="mono">87822742111</span> token units.');
  });

  it("tags a review's verdict: keep good, exit bad, reduce neutral", () => {
    const tag = (decision: string) => renderToStaticMarkup(<MemoView evidence={memoItem({ ...base, decision, answer_units: null })} />);
    expect(tag("keep")).toContain('<span class="tag tag--good">keep</span>');
    expect(tag("exit")).toContain('<span class="tag tag--bad">exit</span>');
    expect(tag("reduce")).toContain('<span class="tag">reduce</span>');
  });

  it("reads memos written before answers existed", () => {
    const html = renderToStaticMarkup(<MemoView evidence={memoItem({ ...base, decision: "reject" })} />);
    expect(html).toContain('<span class="tag tag--bad">reject</span>');
    expect(html).not.toContain("Answer:");
  });
});
