import type { BidScheme } from "./schemas";

/** A bid rule in the dashboard's words: a short name, where the rule comes from, and what it does. */
export interface BidRule {
  readonly name: string;
  readonly source: string;
  readonly does: string;
}

const RULES: Readonly<Record<BidScheme, BidRule>> = {
  max_plus_eps: {
    name: "highest + ε",
    source: "the paper's text",
    does: "A newcomer bids the highest bid present plus ε and keeps that bid for life.",
  },
  fixed: {
    name: "fixed",
    source: "the paper's released code",
    does: "A newcomer bids the base bid plus ε once, then the base bid like every other mind.",
  },
};

export const bidRule = (scheme: BidScheme): BidRule => RULES[scheme];
