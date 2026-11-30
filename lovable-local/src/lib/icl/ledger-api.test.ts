import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ledgerApi,
  parseLedgerBaseUrl,
  safeExplorerUrl,
} from "./ledger-api";

const TX = "f".repeat(64);

describe("ledger base URL", () => {
  it("is 'missing' when not configured", () => {
    expect(parseLedgerBaseUrl(undefined).kind).toBe("missing");
    expect(parseLedgerBaseUrl("  ").kind).toBe("missing");
  });
  it("rejects plain http on a public host", () => {
    expect(parseLedgerBaseUrl("http://api.example.com").kind).toBe("invalid");
  });
  it("accepts https and strips trailing slash", () => {
    expect(parseLedgerBaseUrl("https://api.example.com/v1/")).toEqual({
      kind: "ok",
      baseUrl: "https://api.example.com/v1",
      isLoopback: false,
    });
  });
  it("flags 127.0.0.1 as loopback", () => {
    const c = parseLedgerBaseUrl("http://127.0.0.1:8000");
    expect(c.kind === "ok" && c.isLoopback).toBe(true);
  });
});

describe("CardanoScan Preview links", () => {
  it("only keeps CardanoScan Preview links over https", () => {
    expect(safeExplorerUrl("https://cardanoscan.io/transaction/" + TX, TX)).toBeNull();
    expect(safeExplorerUrl("http://preview.cardanoscan.io/transaction/" + TX, TX)).toBeNull();
    expect(safeExplorerUrl("https://preview.cardanoscan.io/transaction/" + TX, TX)).toBe(
      "https://preview.cardanoscan.io/transaction/" + TX,
    );
  });
});

describe("client", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("does not call the network when unconfigured", async () => {
    vi.stubEnv("VITE_LEDGER_API_BASE_URL", "");
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(ledgerApi.health()).rejects.toMatchObject({ kind: "not_configured" });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
