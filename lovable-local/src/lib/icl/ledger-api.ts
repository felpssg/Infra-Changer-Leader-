// Typed client for public Cardano ledger evidence and transaction endpoints.

export const LEDGER_NETWORK = "preview" as const;
export const CARDANOSCAN_PREVIEW_HOST = "preview.cardanoscan.io";

export type LedgerConfig =
  | { kind: "missing" }
  | { kind: "invalid"; raw: string; reason: string }
  | { kind: "ok"; baseUrl: string; isLoopback: boolean };

const LOOPBACK = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "::1"]);

export function parseLedgerBaseUrl(raw: string | undefined | null): LedgerConfig {
  const value = (raw ?? "").trim();
  if (!value) return { kind: "missing" };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: "invalid", raw: value, reason: "URL inválida" };
  }
  const isLoopback = LOOPBACK.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback)) {
    return { kind: "invalid", raw: value, reason: "A API precisa usar HTTPS" };
  }
  if (url.username || url.password || url.search) {
    return { kind: "invalid", raw: value, reason: "A URL não pode conter credenciais nem parâmetros" };
  }
  const baseUrl = `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  return { kind: "ok", baseUrl, isLoopback };
}

export function getLedgerConfig(): LedgerConfig {
  return parseLedgerBaseUrl(import.meta.env.VITE_LEDGER_API_BASE_URL);
}

// ---------- Types ----------

export interface HealthInfo {
  ok: true;
  /** network reported by the backend, if any */
  network: string | null;
  raw: unknown;
}

export interface PreparedCardanoTransaction {
  network: "preview";
  transaction_cbor: string;
  transaction_id: string;
  fee_lovelace: number;
  metadata_label: number;
}

export interface AssembledCardanoTransaction {
  transaction_cbor: string;
  transaction_id: string;
}

export interface CardanoTransactionEvidence {
  network: "preview";
  confirmed: boolean;
  tx_id: string;
  block: string | null;
  explorer_url: string | null;
  metadata: { app: string; schema: number; version_id: string; sha256: string; recorded_at: string; previous_version_id: string | null };
}

export class LedgerApiError extends Error {
  constructor(
    message: string,
    readonly kind: "not_configured" | "network" | "http" | "invalid_response" | "timeout",
    readonly status?: number,
  ) {
    super(message);
    this.name = "LedgerApiError";
  }
}

// ---------- Validation ----------

const HEX64 = /^[0-9a-f]{64}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const optStr = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

function bad(msg: string): never {
  throw new LedgerApiError(`Resposta inválida da API: ${msg}`, "invalid_response");
}

function apiErrorDetail(body: unknown, status: number): string {
  if (isObj(body) && typeof body["detail"] === "string") return body["detail"];
  if (isObj(body) && Array.isArray(body["detail"])) {
    const messages = body["detail"].flatMap((issue) => {
      if (!isObj(issue) || typeof issue["msg"] !== "string") return [];
      const location = Array.isArray(issue["loc"]) ? issue["loc"].filter((part) => typeof part === "string" || typeof part === "number").join(" → ") : "";
      return [`${location ? `${location}: ` : ""}${issue["msg"]}`];
    });
    if (messages.length) return messages.join("; ");
  }
  return `A API respondeu HTTP ${status}`;
}

/** Only accept CardanoScan Preview links over HTTPS; otherwise drop them. */
export function safeExplorerUrl(url: unknown, txId: string | null): string | null {
  if (!txId) return null;
  const s = optStr(url);
  if (s) {
    try {
      const u = new URL(s);
      if (u.protocol === "https:" && u.hostname === CARDANOSCAN_PREVIEW_HOST) return u.toString();
    } catch {
      /* fall through */
    }
    return null;
  }
  return null;
}

export function parseHealth(body: unknown): HealthInfo {
  const network = isObj(body) ? optStr(body["network"]) ?? optStr(body["cardano_network"]) : null;
  return { ok: true, network, raw: body };
}

// ---------- HTTP ----------

const TIMEOUT_MS = 30_000;

async function getJson(path: string, cfg: LedgerConfig = getLedgerConfig()): Promise<unknown> {
  if (cfg.kind !== "ok") throw new LedgerApiError("API do ledger não configurada", "not_configured");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      signal: ctrl.signal,
    });
  } catch (e) {
    if (ctrl.signal.aborted) throw new LedgerApiError("Tempo de resposta esgotado", "timeout");
    throw new LedgerApiError(
      "Falha de rede ou bloqueio de CORS ao acessar a API",
      "network",
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new LedgerApiError(`A API respondeu HTTP ${res.status}`, "http", res.status);
  try {
    return await res.json();
  } catch {
    throw new LedgerApiError("Resposta inválida da API: corpo não é JSON", "invalid_response");
  }
}

async function postJson(path: string, body: unknown, cfg: LedgerConfig = getLedgerConfig()): Promise<unknown> {
  if (cfg.kind !== "ok") throw new LedgerApiError("API do ledger não configurada", "not_configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${cfg.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "omit",
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new LedgerApiError(apiErrorDetail(result, response.status), "http", response.status);
    }
    if (result === null) throw new LedgerApiError("Resposta inválida da API: corpo não é JSON", "invalid_response");
    return result;
  } catch (error) {
    if (error instanceof LedgerApiError) throw error;
    if (controller.signal.aborted) throw new LedgerApiError("Tempo de resposta esgotado", "timeout");
    throw new LedgerApiError("Falha de rede ou bloqueio de CORS ao acessar a API", "network");
  } finally {
    clearTimeout(timer);
  }
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value) bad(`campo ${field} ausente`);
  return value;
}

export const ledgerApi = {
  health: async () => parseHealth(await getJson("/health")),
  prepareCardanoTransaction: async (input: { address: string; version_id: string; sha256: string; recorded_at: string; previous_version_id: string | null }): Promise<PreparedCardanoTransaction> => {
    const result = await postJson("/chain/transactions/prepare", input);
    if (!isObj(result) || result["network"] !== "preview" || !/^(?:[0-9a-f]{2})+$/i.test(String(result["transaction_cbor"] ?? "")) || !/^[0-9a-f]{64}$/i.test(String(result["transaction_id"] ?? "")) || typeof result["fee_lovelace"] !== "number" || typeof result["metadata_label"] !== "number") bad("transação Cardano preparada inválida");
    return { network: "preview", transaction_cbor: String(result["transaction_cbor"]), transaction_id: String(result["transaction_id"]).toLowerCase(), fee_lovelace: result["fee_lovelace"], metadata_label: result["metadata_label"] };
  },
  assembleCardanoTransaction: async (input: { address: string; transaction_cbor: string; witness_set_cbor: string }): Promise<AssembledCardanoTransaction> => {
    const result = await postJson("/chain/transactions/assemble", input);
    if (!isObj(result) || !/^(?:[0-9a-f]{2})+$/i.test(String(result["transaction_cbor"] ?? "")) || !/^[0-9a-f]{64}$/i.test(String(result["transaction_id"] ?? ""))) bad("transação Cardano assinada inválida");
    return { transaction_cbor: String(result["transaction_cbor"]), transaction_id: String(result["transaction_id"]).toLowerCase() };
  },
  cardanoTransactionEvidence: async (txId: string): Promise<CardanoTransactionEvidence> => {
    const result = await getJson(`/chain/transactions/${encodeURIComponent(txId)}`);
    if (!isObj(result) || result["network"] !== "preview" || typeof result["confirmed"] !== "boolean" || result["tx_id"] !== txId || !isObj(result["metadata"])) bad("comprovante Cardano inválido");
    const metadata = result["metadata"];
    const sha256 = requiredString(metadata["sha256"], "metadata.sha256");
    if (!HEX64.test(sha256)) bad("hash do comprovante não é SHA-256");
    return {
      network: "preview", confirmed: result["confirmed"], tx_id: txId,
      block: optStr(result["block"]), explorer_url: safeExplorerUrl(result["explorer_url"], txId),
      metadata: {
        app: requiredString(metadata["app"], "metadata.app"),
        schema: typeof metadata["schema"] === "number" ? metadata["schema"] : bad("schema de metadados inválido"),
        version_id: requiredString(metadata["version_id"], "metadata.version_id"),
        sha256: sha256.toLowerCase(),
        recorded_at: requiredString(metadata["recorded_at"], "metadata.recorded_at"),
        previous_version_id: optStr(metadata["previous_version_id"]),
      },
    };
  },
};

export const ledgerKeys = {
  health: ["ledger", "health"] as const,
  versions: ["ledger", "versions"] as const,
  evidence: (id: string) => ["ledger", "evidence", id] as const,
};
