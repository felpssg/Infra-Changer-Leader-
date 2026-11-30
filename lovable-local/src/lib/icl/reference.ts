import { compareHashes } from "./hash";
import type { BlockchainRecord, TopologyVersion, VerificationResult } from "./types";

export interface ResolvedReference {
  registeredHash: string | null;
  record: BlockchainRecord | null;
  /** Where the registered hash came from */
  source: "mock-record" | "cardano" | "none";
  reason?: string;
}

/**
 * Resolve the hash registered on-chain for a version. Only the record's
 * on-chain metadata is trusted — never the locally stored version hash.
 * Real (non-mock) records need a Blockfrost lookup, not available in V1.
 */
export function resolveReference(
  version: TopologyVersion | undefined,
  records: BlockchainRecord[],
): ResolvedReference {
  if (!version) return { registeredHash: null, record: null, source: "none", reason: "Versão não encontrada." };
  const record = records.find((r) => r.id === version.recordId) ?? null;
  if (!record || !record.txHash) {
    return {
      registeredHash: null,
      record,
      source: "none",
      reason: "Esta versão ainda não possui transação registrada na Cardano.",
    };
  }
  if (record.isMock) {
    return { registeredHash: record.metadata.sha256, record, source: "mock-record" };
  }
  return {
    registeredHash: null,
    record,
    source: "cardano",
    reason: "Consulta à Cardano indisponível: integração Blockfrost ainda não configurada.",
  };
}

export function verify(computedHash: string, ref: ResolvedReference): VerificationResult {
  if (ref.source === "cardano" && !ref.registeredHash) return "ERROR";
  return compareHashes(ref.registeredHash, computedHash);
}
