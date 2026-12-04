import { z } from "zod";
import { tokenId } from "../types";
import { answer, defineTool, refuse } from "./tool";

type Key = { _type: string; key: string } | null;

/** A key's type and the start of its value: enough to see that it exists and whether two keys match. */
function brief(key: Key): Key {
  if (key === null) return null;
  return { _type: key._type, key: key.key.length > 16 ? `${key.key.slice(0, 16)}…` : key.key };
}

export const powers = defineTool({
  role: "powers",
  description:
    "Reads one Hedera token from the mirror node (GET /api/v1/tokens/{id}): its keys, custom fees, decimals, " +
    "total supply and treasury, in the mirror node's own format. A key that is null does not exist.",
  input: z.object({ token: tokenId }),
  async run(input, { facts }) {
    const token = await facts.token(input.token);
    if (token === null) return refuse(`no such token: ${input.token}`);
    return answer({
      token: token.token_id,
      name: token.name,
      symbol: token.symbol,
      type: token.type,
      decimals: token.decimals,
      total_supply: token.total_supply,
      treasury_account_id: token.treasury_account_id,
      freeze_default: token.freeze_default,
      pause_status: token.pause_status,
      admin_key: brief(token.admin_key),
      freeze_key: brief(token.freeze_key),
      wipe_key: brief(token.wipe_key),
      pause_key: brief(token.pause_key),
      kyc_key: brief(token.kyc_key),
      supply_key: brief(token.supply_key),
      fee_schedule_key: brief(token.fee_schedule_key),
      custom_fees: token.custom_fees,
    });
  },
});
