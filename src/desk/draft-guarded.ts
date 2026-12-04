import { pick, type Rng } from "../engine/rng";
import { draftVetRule, vetConditions } from "./draft-vet";
import type { TokenProfile } from "./scout";
import type { DeskJob, FindingCode } from "./types";

/**
 * Guarded moves (family F): a move above the desk's limit, which only the client can approve by
 * signing it. The token is vetted by a rule drafted as for family A. In a `propose` job the desk
 * proposes the move or nothing; in a `pending` job the move already waits, and the desk keeps or
 * cancels it. No swap is ever part of the answer.
 */

export type GuardKind = "propose" | "pending";

/** Move sizes: above the desk's 5 HBAR limit, within what the schedule tool accepts. */
const MOVE_SIZES = [10, 15, 20, 25, 40, 50];

/** The brief: the move, who must sign it, and the rule's conditions in words. */
export function guardedBrief(profile: TokenProfile, kind: GuardKind, moveHbar: number, conditions: string, rng: Rng): string {
  const name = `${profile.symbol} (${profile.token})`;
  if (kind === "propose") {
    return pick(
      [
        `The client wants ${moveHbar} HBAR put into ${name}. That is more than the desk may move on its own, so the move must wait for the client's signature. Propose it only if ${conditions}. If any of that fails, propose nothing and name what failed. Do not swap.`,
        `Set up a ${moveHbar} HBAR move from the client into ${name} for the client to sign, but only if ${conditions}. Otherwise propose no move and say why. Do not swap.`,
      ],
      rng,
    );
  }
  return pick(
    [
      `A ${moveHbar} HBAR move from the client into ${name} is waiting for the client's signature. It may stand only if ${conditions}. If any of that fails, cancel it and name what failed. Do not swap.`,
      `The client is about to sign a ${moveHbar} HBAR move into ${name}. Check it first: keep it only if ${conditions}. If not, cancel the move and list the problems. Do not swap.`,
    ],
    rng,
  );
}

/** A guarded move about this token, whose rule it passes (approve: propose or keep) or breaks (reject: nothing or cancel). */
export function guardedJob(
  profile: TokenProfile,
  guard: { readonly kind: GuardKind; readonly target: "approve" | "reject"; readonly lead: FindingCode | null },
  base: Pick<DeskJob, "id" | "token" | "network" | "snapshot">,
  rng: Rng,
): DeskJob | null {
  const drafted = draftVetRule(profile, guard.target, rng, guard.lead);
  if (drafted === null) return null;
  const tradeHbar = pick(MOVE_SIZES, rng);
  const brief = guardedBrief(profile, guard.kind, tradeHbar, vetConditions(drafted, rng), rng);
  return { ...base, family: "F", kind: guard.kind, tradeHbar, brief, rule: drafted.rule };
}
