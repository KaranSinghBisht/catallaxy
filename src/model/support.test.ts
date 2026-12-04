import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { evidenceItem } from "../desk/testing";
import { DESK_TOOLS } from "../desk/tools/index";
import { limiter } from "./limit";
import { loadPrompts, renderEvidence } from "./prompts";
import { strictSchema } from "./schema";
import { costNano, daySpendFile, formatUsd, HAIKU_5_5, SpendMeter, usd } from "./spend";

describe("strict schemas", () => {
  const UNSUPPORTED = ["pattern", "minimum", "maximum", "exclusiveMinimum", "maxLength", "maxItems", "$schema"];

  it.each(DESK_TOOLS.map((tool) => [tool.role, tool] as const))("%s: a closed object with no unsupported keyword", (_role, tool) => {
    const schema = strictSchema(tool.input);
    const text = JSON.stringify(schema);
    for (const keyword of UNSUPPORTED) expect(text).not.toContain(`"${keyword}"`);
    const objects = text.split('"type":"object"').length - 1;
    const closed = text.split('"additionalProperties":false').length - 1;
    expect(objects).toBeGreaterThan(0);
    expect(closed).toBe(objects);
  });

  it("keeps enums and nullable fields", () => {
    const reporter = DESK_TOOLS.find((tool) => tool.role === "reporter");
    if (reporter === undefined) throw new Error("no reporter");
    const text = JSON.stringify(strictSchema(reporter.input));
    expect(text).toContain('"enum":["approve","reject","report","keep","reduce","exit","place"]');
    expect(text).toContain('{"type":"null"}');
  });
});

describe("prompts", () => {
  it("loads a frozen prompt for every role", () => {
    const book = loadPrompts(DESK_TOOLS.map((tool) => tool.role));
    expect(Object.keys(book.roles)).toEqual(["powers", "depth", "holders", "feed", "swap", "liquidity", "schedule", "calc", "history", "yields", "reporter"]);
    expect(book.generation0).toMatch(/^Act when/);
    expect(book.act).toContain("{{role}}");
  });

  it("numbers the evidence and marks failures", () => {
    const text = renderEvidence([evidenceItem(1, "powers", { token: "0.0.1" }), evidenceItem(2, "swap", { error: "refused" }, false)]);
    expect(text).toBe('E1 [powers by m01, step 1] input {} → {"token":"0.0.1"}\nE2 [swap by m04, step 2, FAILED] input {} → {"error":"refused"}');
    expect(renderEvidence([])).toBe("(none yet)");
  });
});

describe("the limiter", () => {
  it("never runs more than its limit at once, and runs everything", async () => {
    const limit = limiter(3);
    let running = 0;
    let peak = 0;
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        limit(async () => {
          running += 1;
          peak = Math.max(peak, running);
          await new Promise((resolve) => setTimeout(resolve, 2));
          running -= 1;
          return i;
        }),
      ),
    );
    expect(peak).toBe(3);
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("frees its slot when a task fails", async () => {
    const limit = limiter(1);
    await expect(limit(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await limit(async () => "next")).toBe("next");
  });
});

describe("the spend meter", () => {
  it("prices a call exactly", () => {
    // 130,000 tokens in and 2,000 out: the spec's estimate for one job.
    expect(costNano({ input_tokens: 130_000, output_tokens: 2_000 }, HAIKU_5_5)).toBe(usd(0.014));
    expect(costNano({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000, cache_creation_input_tokens: 1_000 }, HAIKU_5_5)).toBe(135_000);
    expect(formatUsd(usd(0.014))).toBe("$0.0140");
  });

  it("reports the run cap first, then the day cap", () => {
    const meter = new SpendMeter(HAIKU_5_5, usd(0.001), usd(0.0015), usd(0.0009));
    expect(meter.capReached()).toBeNull();
    meter.charge("wake", { input_tokens: 5_000, output_tokens: 0 }); // $0.0005
    expect(meter.capReached()).toBeNull();
    meter.charge("wake", { input_tokens: 1_000, output_tokens: 0 }); // today reaches $0.0015
    expect(meter.capReached()).toBe("day");
    meter.charge("act", { input_tokens: 4_000, output_tokens: 0 }); // the run reaches $0.001
    expect(meter.capReached()).toBe("run");
    expect(meter.todayNano).toBe(usd(0.0019));
  });

  it("adds interleaved charges from two meters sharing a file", () => {
    const path = join(mkdtempSync(join(tmpdir(), "catallaxy-spend-")), "spend.json");
    const meter = () => {
      const day = daySpendFile(path);
      return new SpendMeter(HAIKU_5_5, 10_000, 400, day.spentToday, day.save);
    };
    const a = meter();
    const b = meter();
    a.charge("wake", { input_tokens: 1, output_tokens: 0 });
    b.charge("wake", { input_tokens: 2, output_tokens: 0 });
    a.charge("act", { input_tokens: 1, output_tokens: 0 });
    expect(b.todayNano).toBe(300);
    expect(a.capReached()).toBe("day");
    expect(daySpendFile(path).spentToday).toBe(400);
  });

  it("retains charges when independent processes update the file together", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "catallaxy-spend-")), "spend.json");
    const writer = `
      import { daySpendFile } from "./src/model/spend.ts";
      const day = daySpendFile(process.argv[1]);
      for (let i = 0; i < 100; i++) day.save(1);
    `;
    const charge = () => promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", writer, path]);
    await Promise.all([charge(), charge()]);
    expect(daySpendFile(path).spentToday).toBe(200);
  });

  it("names a corrupt spend file on open and on charge", () => {
    const path = join(mkdtempSync(join(tmpdir(), "catallaxy-spend-")), "spend.json");
    const meter = daySpendFile(path);
    writeFileSync(path, "{broken");
    expect(() => daySpendFile(path)).toThrow(`spend file ${path} is not readable`);
    expect(() => meter.save(100)).toThrow(`spend file ${path} is not readable`);
  });

  it("carries the day's spend across runs and starts again on a new day", () => {
    const path = join(mkdtempSync(join(tmpdir(), "catallaxy-spend-")), "spend.json");
    const monday = new Date("2026-12-07T10:00:00Z");
    const first = daySpendFile(path, monday);
    expect(first.spentToday).toBe(0);
    first.save(1_234);
    expect(daySpendFile(path, monday).spentToday).toBe(1_234);
    expect(daySpendFile(path, new Date("2026-12-08T00:00:01Z")).spentToday).toBe(0);
    writeFileSync(path, '{"day":5}');
    expect(() => daySpendFile(path, monday)).toThrow("not readable");
  });
});
