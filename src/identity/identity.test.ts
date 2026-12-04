import { describe, expect, it } from "vitest";
import { agentContext, agentRegistrationKey, interopAddress, REGISTRY_INTEROP } from "./ensip25";
import { AGENT_REGISTRY, agentUri, readAgentUri, registrationFile, type AgentMind } from "./erc8004";

const mind: AgentMind = { id: "m64", serial: 64, run: "run-2", role: "holders", generation: 3, account: "0.0.11720001", alive: true, ens: "m64.run-2.catallaxy.eth" };

describe("ERC-7930 interoperable addresses", () => {
  it("reproduce ENSIP-25's example for ERC-8004 on Ethereum mainnet", () => {
    expect(interopAddress(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432")).toBe("0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432");
  });

  it("write a chain ID above 255 in the fewest bytes, as CAIP-350's Sepolia example does", () => {
    // Version 0001, chain type 0000, length 03, chain ID aa36a7, address length 14, address.
    expect(interopAddress(11_155_111, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432")).toBe("0x0001000003aa36a7148004a169fb4a3325136eb29fa0ceb6d2e539a432");
    expect(REGISTRY_INTEROP).toBe("0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e");
  });

  it("refuse what is not a chain ID or an address", () => {
    expect(() => interopAddress(0, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432")).toThrow("not an EIP-155 chain ID");
    expect(() => interopAddress(296, "0x1234")).toThrow("not an EVM address");
  });
});

describe("a mind's ENSIP-25 record", () => {
  it("names the registry by its interoperable address and the agent by its id", () => {
    expect(agentRegistrationKey(167n)).toBe("agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][167]");
    expect(agentContext("A mind.", 167)).toContain("ERC-8004 agent 167");
  });
});

describe("a mind's ERC-8004 registration file", () => {
  it("lists the ENS name and the account, and names its own registry entry", () => {
    const file = registrationFile(mind, 167);
    expect(file.name).toBe("m64.run-2.catallaxy.eth");
    expect(file.services).toEqual([
      { name: "ENS", endpoint: "m64.run-2.catallaxy.eth", version: "v1" },
      { name: "web", endpoint: "https://hashscan.io/testnet/account/0.0.11720001" },
    ]);
    expect(file.registrations).toEqual([{ agentId: 167, agentRegistry: "eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e" }]);
    expect(AGENT_REGISTRY).toBe("eip155:296:0x8004A818BFB912233c491871b3d84c89A494BD9e");
    expect(file.active).toBe(true);
  });

  it("marks a dead mind inactive, and does without ENS for a run that had none", () => {
    const file = registrationFile({ ...mind, alive: false, ens: null }, 9);
    expect(file.active).toBe(false);
    expect(file.name).toBe("catallaxy run-2 m64");
    expect(file.services.map((service) => service.name)).toEqual(["web"]);
    expect(file.description).toContain("went bankrupt");
  });

  it("round-trips through a base64 data URI", () => {
    const file = registrationFile(mind, 167);
    const uri = agentUri(file);
    expect(uri.startsWith("data:application/json;base64,")).toBe(true);
    expect(readAgentUri(uri)).toEqual(file);
    expect(readAgentUri("ipfs://x")).toBeNull();
  });
});
