import type { VerificationResult } from "./types";

/** File callers pass the original ArrayBuffer, without decoding/re-encoding. */
export async function sha256Hex(input: string | ArrayBuffer): Promise<string> {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function compareHashes(
  registered: string | null | undefined,
  computed: string | null | undefined,
): VerificationResult {
  if (!computed) return "ERROR";
  if (!registered) return "NOT_FOUND";
  return registered.toLowerCase() === computed.toLowerCase() ? "MATCH" : "MISMATCH";
}

export const EXPLORER_BASE = "https://preview.cardanoscan.io/transaction/";
export const explorerUrl = (txHash: string) => `${EXPLORER_BASE}${txHash}`;
