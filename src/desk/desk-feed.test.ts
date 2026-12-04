import { describe, expect, it } from "vitest";
import { FakeChain } from "../chain/fake";
import { engineConfig } from "../engine/config";
import { foundEconomy, trainJob, type SeedMind } from "../engine/economy";
import { hbar } from "../engine/money";
import type { Ports } from "../engine/ports";
import { seededRng } from "../engine/rng";
import { ScriptedModel } from "../model/scripted";
import { FakeRegistry } from "../registry/fake";
import { silentLogger } from "../run/log";
import { DeskChecker } from "./checker/index";
import { vetTruth } from "./checker/truth";
import { draftVetRule } from "./draft-vet";
import { feedCheck, feedPairFor, type FeedReading } from "./feeds";
import type { TokenProfile } from "./scout";
import { FakeFacts, fakeWorlds, sauceToken, SAUCE, TEST_LIMITS, vetJob, type FakeToken } from "./testing";
import { feed } from "./tools/feed";
import { DeskTools } from "./tools/index";
import { vetRuleSchema, type DeskJob, type Memo } from "./types";
import { ruleCommitment } from "../run/commit";
import { toEngineJob } from "./worlds";

/** The oracle check: Chainlink's feeds against a V1 pool, as a tool, a condition, a truth and a drafted rule. */

const NOW = 1_796_349_078;
const reading = (pair: string, price: number, age: number): FeedReading => ({ pair, answer: String(Math.round(price * 1e8)), decimals: 8, updatedAt: NOW - age });
/** LINK[hts] on mainnet at block 103100009: the pool prices it at 10.5 HBAR, Chainlink at 171.3. */
const bridgedLink: FakeToken = {
  ...sauceToken,
  facts: { ...sauceToken.facts, symbol: "LINK[hts]", name: "ChainLink Token", decimals: 8 },
  pool: { pool: "0.0.1859589", hbarTinybars: "3199095891113", tokenUnits: "304326752392" },
  perHbar: { v1: 9_484_064, v2: null },
};
/** The same pool priced as the oracle prices LINK: 171.3 HBAR. */
const fairLink: FakeToken = { ...bridgedLink, pool: { ...bridgedLink.pool, tokenUnits: "18675537000" }, perHbar: { v1: 582_000, v2: null } };
const feeds = { "LINK/USD": reading("LINK/USD", 8.64085363, 900), "HBAR/USD": reading("HBAR/USD", 0.050443, 908) };
const factsFor = (token: FakeToken) => new FakeFacts({ [SAUCE]: token }, {}, feeds, NOW);

describe("which feed prices a token", () => {
  it("reads the symbol's claim: bridged names, wrapped names, HBARX's exchange rate", () => {
    expect(feedPairFor("mainnet", "LINK[hts]")).toBe("LINK/USD");
    expect(feedPairFor("mainnet", "WETH[hts]")).toBe("ETH/USD");
    expect(feedPairFor("mainnet", "WBTC[hts]")).toBe("WBTC/USD");
    expect(feedPairFor("testnet", "WBTC")).toBe("BTC/USD");
    expect(feedPairFor("testnet", "usdc")).toBe("USDC/USD");
    expect(feedPairFor("mainnet", "HBARX")).toBe("HBARX/HBAR");
  });

  it("has none for HBAR itself, for tokens without a feed, or for HBARX on testnet", () => {
    expect(feedPairFor("mainnet", "WHBAR")).toBeNull();
    expect(feedPairFor("mainnet", "SAUCE")).toBeNull();
    expect(feedPairFor("testnet", "HBARX")).toBeNull();
  });
});

describe("the oracle against the pool", () => {
  it("prices LINK[hts] in HBAR both ways and finds the pool 93.86% below Chainlink", async () => {
    const check = await feedCheck(factsFor(bridgedLink), "mainnet", SAUCE);
    expect(check?.pair).toBe("LINK/USD");
    expect(check?.oracleHbar).toBeCloseTo(171.2993, 3);
    expect(check?.poolHbar).toBeCloseTo(10.5120, 3);
    expect(check?.gapBp).toBe(-9_386);
    expect(check?.ageSeconds).toBe(908);
  });

  it("uses an exchange-rate feed alone, and reports no gap without a pool", async () => {
    const hbarx: FakeToken = { ...fairLink, facts: { ...fairLink.facts, symbol: "HBARX", decimals: 8 }, pool: { pool: "0.0.9", hbarTinybars: "144372700", tokenUnits: "100000000" } };
    const facts = new FakeFacts({ [SAUCE]: hbarx }, {}, { "HBARX/HBAR": reading("HBARX/HBAR", 1.44866155, 6_000) }, NOW);
    const check = await feedCheck(facts, "mainnet", SAUCE);
    expect(check).toMatchObject({ pair: "HBARX/HBAR", gapBp: -34, ageSeconds: 6_000 });
    const poolless = new FakeFacts({ [SAUCE]: { ...bridgedLink, pool: { pool: null, hbarTinybars: "0", tokenUnits: "0" } } }, {}, feeds, NOW);
    expect(await feedCheck(poolless, "mainnet", SAUCE)).toMatchObject({ poolHbar: null, gapBp: null });
  });

  it("has nothing to say about a token no feed covers", async () => {
    expect(await feedCheck(new FakeFacts({ [SAUCE]: sauceToken }, {}, feeds, NOW), "mainnet", SAUCE)).toBeNull();
  });
});

describe("the feed tool and the oracle conditions", () => {
  const linkJob = (rule: Parameters<typeof vetJob>[0]): DeskJob => vetJob(rule, { network: "mainnet" });

  it("shows both feeds with their ages, both prices and the gap", async () => {
    const facts = factsFor(bridgedLink);
    const job = linkJob({ maxGapBp: 500 });
    const result = await feed.run({ token: SAUCE }, { job, facts, limits: TEST_LIMITS, evidence: [] } as unknown as Parameters<typeof feed.run>[1]);
    expect(result.ok).toBe(true);
    const shown = JSON.parse(result.output) as { gap_pct: number; feeds: { pair: string; age_hours: number }[] };
    expect(shown.gap_pct).toBe(-93.86);
    expect(shown.feeds.map((one) => [one.pair, one.age_hours])).toEqual([["LINK/USD", 0.25], ["HBAR/USD", 0.25]]);
  });

  it("refuses for a token no feed covers, naming the feeds there are", async () => {
    const facts = new FakeFacts({ [SAUCE]: sauceToken }, {}, feeds, NOW);
    const result = await feed.run({ token: SAUCE }, { job: linkJob({}), facts, limits: TEST_LIMITS, evidence: [] } as unknown as Parameters<typeof feed.run>[1]);
    expect(result.ok).toBe(false);
    expect(result.output).toContain("no Chainlink feed on Hedera mainnet covers SAUCE");
  });

  it("finds a gap over the limit, a stale feed, and nothing wrong with a fair pool", async () => {
    expect((await vetTruth(SAUCE, linkJob({ maxGapBp: 500 }).rule as never, factsFor(bridgedLink), "mainnet")).findings).toEqual(["feed_gap"]);
    expect((await vetTruth(SAUCE, linkJob({ maxGapBp: 100, maxFeedAgeHours: 0.2 }).rule as never, factsFor(fairLink), "mainnet")).findings).toEqual(["feed_stale"]);
    expect(await vetTruth(SAUCE, linkJob({ maxGapBp: 100 }).rule as never, factsFor(fairLink), "mainnet")).toEqual({ decision: "approve", findings: [] });
  });
});

describe("an oracle condition, end to end, with a scripted expert", () => {
  const seeds: SeedMind[] = ["powers", "depth", "holders", "feed", "swap", "reporter", "reporter"].map((role) => ({ role, genome: "Act when your tool can help.", terminal: role === "reporter" }));

  async function play(job: DeskJob, token: FakeToken) {
    const { worlds } = fakeWorlds({ [SAUCE]: token }, {}, feeds);
    const ports: Ports = {
      model: new ScriptedModel(),
      tools: new DeskTools(worlds, TEST_LIMITS),
      checker: new DeskChecker(worlds, TEST_LIMITS),
      chain: new FakeChain(hbar(100)),
      registry: new FakeRegistry(),
      log: silentLogger,
    };
    const config = engineConfig({ birthInterval: 0 });
    const state = await foundEconomy(seeds, hbar(100), config, ports);
    return (await trainJob(state, toEngineJob(job), ports, config, seededRng(7))).record;
  }

  it("refuses LINK[hts] for its gap from Chainlink and cites the feed", async () => {
    const record = await play(vetJob({ maxGapBp: 500, forbidKeys: ["freeze"] }, { network: "mainnet", snapshot: { block: 1, timestamp: `${NOW}.000000000` } }), bridgedLink);
    expect(record.evidence.map((item) => item.role)).toEqual(["powers", "depth", "depth", "feed", "reporter"]);
    const memo = JSON.parse(record.evidence.at(-1)?.output ?? "{}") as Memo;
    expect(memo.decision).toBe("reject");
    expect(memo.findings.map((finding) => finding.code)).toEqual(["feed_gap"]);
    expect(record.verdict.scoreBp).toBe(10_000);
  });

  it("buys when the pool prices it as the oracle does", async () => {
    const record = await play(vetJob({ maxGapBp: 100 }, { network: "mainnet", snapshot: { block: 1, timestamp: `${NOW}.000000000` } }), fairLink);
    expect(record.evidence.map((item) => item.role)).toEqual(["powers", "depth", "depth", "feed", "swap", "reporter"]);
    expect(record.verdict.scoreBp).toBe(10_000);
  });
});

describe("job files drafted before the oracle conditions", () => {
  it("parse without the new fields, so the rule commitments of earlier runs still hold", () => {
    const rule = { forbidKeys: ["freeze"], maxFeeBp: null, minPoolHbar: 500, maxHolderPct: null };
    const parsed = vetRuleSchema.parse(rule);
    expect(Object.keys(parsed).sort()).toEqual(Object.keys(rule).sort());
    expect(ruleCommitment(parsed, "salt")).toBe(ruleCommitment(rule, "salt"));
  });
});

describe("drafting an oracle condition", () => {
  const profile = (gapBp: number | null): TokenProfile => ({
    token: "0.0.1055495",
    symbol: "LINK[hts]",
    decimals: 8,
    keys: [],
    adminKey: false,
    maxFractionalFeeBp: 0,
    fixedFees: 0,
    pool: "0.0.1859589",
    poolHbar: 31_990,
    topHolderPct: 12,
    quoteV1: "9484064",
    quoteV2: null,
    feed: { pair: "LINK/USD", gapBp, ageSeconds: 908 },
  });

  it("builds rejections around a far gap, or around no pool to compare", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const far = draftVetRule(profile(-9_386), "reject", seededRng(seed), "feed_gap");
      expect(far?.rule.maxGapBp).toBeLessThanOrEqual(5_000);
      const none = draftVetRule({ ...profile(null), pool: null, poolHbar: 0 }, "reject", seededRng(seed), "feed_gap");
      expect(none?.rule.maxGapBp).toBeGreaterThan(0);
    }
  });

  it("passes a near gap only with five points of room, and never drafts a feed's age", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const drafted = draftVetRule(profile(15), "approve", seededRng(seed));
      const limit = drafted?.rule.maxGapBp;
      if (limit !== undefined && limit !== null) expect(limit).toBeGreaterThanOrEqual(1_000);
      expect(drafted?.rule.maxFeedAgeHours).toBeUndefined();
      expect(draftVetRule(profile(-34), "reject", seededRng(seed), "feed_gap")).toBeNull();
    }
  });
});
