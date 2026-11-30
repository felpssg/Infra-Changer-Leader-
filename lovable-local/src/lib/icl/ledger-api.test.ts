import { afterEach, describe, expect, it, vi } from "vitest";
import {
  evidenceVerdict,
  ledgerApi,
  parseEvidence,
  parseLedgerBaseUrl,
  parseVersion,
  safeExplorerUrl,
} from "./ledger-api";

const H1 = "a".repeat(64);
const H2 = "b".repeat(64);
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

describe("public versions", () => {
  it("treats tx_id_registrado without tx_id as pendente and drops the link", () => {
    const v = parseVersion({
      version_id: "v1", sha256: H1, recorded_at: "2026-10-01T00:00:00Z",
      previous_version_id: null, tx_id: null, publication_status: "tx_id_registrado",
      explorer_url: "https://preview.cardanoscan.io/transaction/x",
    });
    expect(v.publication_status).toBe("pendente");
    expect(v.explorer_url).toBeNull();
  });
  it("rejects a non SHA-256 hash", () => {
    expect(() => parseVersion({ version_id: "v1", sha256: "xyz", recorded_at: "t", publication_status: "pendente" })).toThrow();
  });
  it("only keeps CardanoScan Preview links over https", () => {
    expect(safeExplorerUrl("https://cardanoscan.io/transaction/" + TX, TX)).toBeNull();
    expect(safeExplorerUrl("http://preview.cardanoscan.io/transaction/" + TX, TX)).toBeNull();
    expect(safeExplorerUrl("https://preview.cardanoscan.io/transaction/" + TX, TX)).toBe(
      "https://preview.cardanoscan.io/transaction/" + TX,
    );
  });
});

describe("evidence verdict", () => {
  const base = { tx_id: TX, bloco: 123, explorer_url: null };
  it("is OK only when status OK and both hashes match", () => {
    expect(evidenceVerdict(parseEvidence({ ...base, status: "OK", registered_sha256: H1, on_chain_sha256: H1 }))).toBe("OK");
  });
  it("is INCONSISTENTE when backend says OK but hashes differ", () => {
    expect(evidenceVerdict(parseEvidence({ ...base, status: "OK", registered_sha256: H1, on_chain_sha256: H2 }))).toBe("INCONSISTENTE");
  });
  it("is DIVERGENTE when backend says DIVERGENTE", () => {
    expect(evidenceVerdict(parseEvidence({ ...base, status: "DIVERGENTE", registered_sha256: H1, on_chain_sha256: H2 }))).toBe("DIVERGENTE");
  });
});

describe("client", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("does not call the network when unconfigured", async () => {
    vi.stubEnv("VITE_LEDGER_API_BASE_URL", "");
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(ledgerApi.versions()).rejects.toMatchObject({ kind: "not_configured" });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
