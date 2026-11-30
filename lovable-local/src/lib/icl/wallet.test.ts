import { describe, expect, it, vi } from "vitest";
import {
  connectWallet,
  detectWallets,
  messagePayload,
  signWalletMessage,
  walletErrorMessage,
  type WalletProvider,
} from "./wallet";

const setup = () => {
  const api = {
    getNetworkId: vi.fn().mockResolvedValue(0),
    getUsedAddresses: vi.fn().mockResolvedValue(["aa11"]),
    signData: vi.fn().mockResolvedValue({ signature: "aabb", key: "ccdd" }),
    signTx: vi.fn().mockResolvedValue("a100"),
    submitTx: vi.fn().mockResolvedValue("a".repeat(64)),
  };
  const provider: WalletProvider = {
    id: "test",
    name: "Test",
    enable: vi.fn().mockResolvedValue(api),
  };
  return { api, provider };
};

describe("CIP-30 PoC adapter", () => {
  it("detects multiple CIP-30 providers, not just Lace", () => {
    const { provider } = setup();
    expect(
      detectWallets({
        lace: { ...provider, apiVersion: "1" },
        other: { ...provider, apiVersion: "1" },
        legacy: { name: "Legacy" },
      }).map((p) => p.id),
    ).toEqual(["lace", "other"]);
    expect(detectWallets(undefined)).toEqual([]);
  });
  it("enables the selected provider and reads used addresses", async () => {
    const { provider, api } = setup();
    expect((await connectWallet(provider)).address).toBe("aa11");
    expect(provider.enable).toHaveBeenCalledTimes(1);
    expect(api.getUsedAddresses).toHaveBeenCalledTimes(1);
  });
  it("rejects non-Preview networks before login completes", async () => {
    const { provider, api } = setup();
    api.getNetworkId.mockResolvedValue(1);
    await expect(connectWallet(provider)).rejects.toThrow("Cardano Preview");
    expect(api.signData).not.toHaveBeenCalled();
  });
  it("rejects missing CIP-30 methods", async () => {
    const { provider } = setup();
    provider.enable = vi.fn().mockResolvedValue({});
    await expect(connectWallet(provider)).rejects.toThrow("CIP-30");
  });
  it("handles no used addresses without signing", async () => {
    const { provider, api } = setup();
    api.getUsedAddresses.mockResolvedValue([]);
    await expect(connectWallet(provider)).rejects.toThrow("endereço usado");
    expect(api.signData).not.toHaveBeenCalled();
  });
  it("signs only a UTF-8 message with signData, never a transaction", async () => {
    const { provider, api } = setup();
    const session = await connectWallet(provider);
    await signWalletMessage(session, "PoC");
    expect(api.signData).toHaveBeenCalledWith("aa11", "506f43");
    expect(messagePayload("á")).toBe("c3a1");
  });
  it("rejects a network change before signData", async () => {
    const { provider, api } = setup();
    const session = await connectWallet(provider);
    api.getNetworkId.mockResolvedValue(1);
    await expect(signWalletMessage(session, "PoC")).rejects.toThrow("rede");
    expect(api.signData).not.toHaveBeenCalled();
  });
  it("reports connection and signing refusals clearly", () => {
    expect(walletErrorMessage({ code: 2 })).toContain("recusada");
    expect(walletErrorMessage({ code: 3 })).toContain("mudou");
    expect(walletErrorMessage(new Error("unknown"))).toBe("unknown");
  });
});
