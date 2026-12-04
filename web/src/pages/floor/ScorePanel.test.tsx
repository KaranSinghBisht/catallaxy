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

  it("shows a placement's plan as a table of pools and shares, with the cited evidence", () => {
    const allocation = [
      { pool: "25280848-1b55-488e-b9af-925c8330e8de", pct: 70, evidence: [1] },
      { pool: "cash", pct: 30, evidence: [] },
    ];
    const html = renderToStaticMarkup(<MemoView evidence={memoItem({ ...base, decision: "place", allocation })} />);
    expect(html).toContain('<span class="tag">place</span>');
    expect(html).toContain("Placement plan, 100% of the cash");
    expect(html).toContain('title="25280848-1b55-488e-b9af-925c8330e8de">25280848…</td>');
    expect(html).toContain('<td class="num mono">70%</td>');
    expect(html).toContain("E1");
    expect(html).not.toContain("No broken conditions reported.");
  });

  it("reads memos written before answers existed", () => {
    const html = renderToStaticMarkup(<MemoView evidence={memoItem({ ...base, decision: "reject" })} />);
    expect(html).toContain('<span class="tag tag--bad">reject</span>');
    expect(html).not.toContain("Answer:");
  });
});
