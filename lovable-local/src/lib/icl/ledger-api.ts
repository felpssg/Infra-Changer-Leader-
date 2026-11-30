// Typed client for public ledger evidence and authenticated wallet endpoints.
// The browser holds only a short-lived bearer token and sends it to /wallet/*;
// server secrets remain private. Every response is validated before use.

import type { DeviceType, TopologyDocument, TopologyLink, TopologyNode } from "./types";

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

export type PublicationStatus = "tx_id_registrado" | "pendente";

export interface PublicVersion {
  version_id: string;
  sha256: string;
  recorded_at: string;
  previous_version_id: string | null;
  tx_id: string | null;
  publication_status: PublicationStatus;
  explorer_url: string | null;
}

export type EvidenceStatus = "OK" | "DIVERGENTE";

export interface VersionEvidence {
  status: EvidenceStatus;
  tx_id: string | null;
  bloco: string | number | null;
  registered_sha256: string | null;
  on_chain_sha256: string | null;
  explorer_url: string | null;
}

export interface HealthInfo {
  ok: true;
  /** network reported by the backend, if any */
  network: string | null;
  raw: unknown;
}

export interface WalletTopologyVersion {
  version_id: string;
  file_name: string;
  version: string;
  source_format: "drawio" | "json";
  page_id: string | null;
  page_name: string | null;
  sha256: string;
  recorded_at: string;
  previous_version_id: string | null;
  attested_address: string;
  topology: TopologyDocument;
}

export interface WalletChallenge {
  challenge_id: string;
  payload: string;
  previous_version_id: string | null;
  expires_at: number;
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

export function parseVersion(v: unknown, i = 0): PublicVersion {
  if (!isObj(v)) bad(`item ${i} não é um objeto`);
  const version_id = optStr(v["version_id"]) ?? bad(`item ${i} sem version_id`);
  const sha256 = optStr(v["sha256"]) ?? bad(`item ${i} sem sha256`);
  if (!HEX64.test(sha256)) bad(`sha256 de ${version_id} não é SHA-256 hex`);
  const recorded_at = optStr(v["recorded_at"]) ?? bad(`item ${i} sem recorded_at`);
  const ps = v["publication_status"];
  if (ps !== "tx_id_registrado" && ps !== "pendente") bad(`publication_status desconhecido em ${version_id}`);
  const tx_id = optStr(v["tx_id"]);
  // A "registered" status without a Tx ID is not evidence: treat as pending.
  const publication_status: PublicationStatus = ps === "tx_id_registrado" && tx_id ? "tx_id_registrado" : "pendente";
  return {
    version_id,
    sha256: sha256.toLowerCase(),
    recorded_at,
    previous_version_id: optStr(v["previous_version_id"]),
    tx_id: publication_status === "tx_id_registrado" ? tx_id : null,
    publication_status,
    explorer_url: publication_status === "tx_id_registrado" ? safeExplorerUrl(v["explorer_url"], tx_id) : null,
  };
}

export function parseVersionList(body: unknown): PublicVersion[] {
  const list = Array.isArray(body)
    ? body
    : isObj(body) && Array.isArray(body["versions"])
      ? body["versions"]
      : isObj(body) && Array.isArray(body["items"])
        ? body["items"]
        : bad("esperava uma lista de versões");
  return list.map((v, i) => parseVersion(v, i));
}

export function parseEvidence(body: unknown): VersionEvidence {
  if (!isObj(body)) bad("evidence não é um objeto");
  const status = body["status"];
  if (status !== "OK" && status !== "DIVERGENTE") bad("status de evidence deve ser OK ou DIVERGENTE");
  const tx_id = optStr(body["tx_id"]);
  const b = body["bloco"];
  const bloco = typeof b === "number" && Number.isFinite(b) ? b : optStr(b);
  return {
    status,
    tx_id,
    bloco,
    registered_sha256: optStr(body["registered_sha256"])?.toLowerCase() ?? null,
    on_chain_sha256: optStr(body["on_chain_sha256"])?.toLowerCase() ?? null,
    explorer_url: safeExplorerUrl(body["explorer_url"], tx_id),
  };
}

/**
 * Final reading of an evidence result. The UI only shows "íntegro" when the
 * backend says OK AND both hashes are present AND equal.
 */
export type EvidenceVerdict = "OK" | "DIVERGENTE" | "INCONSISTENTE";
export function evidenceVerdict(e: VersionEvidence): EvidenceVerdict {
  const both = e.registered_sha256 && e.on_chain_sha256;
  const equal = both && e.registered_sha256 === e.on_chain_sha256;
  if (e.status === "OK") return equal ? "OK" : "INCONSISTENTE";
  return "DIVERGENTE";
}

export function parseHealth(body: unknown): HealthInfo {
  const network = isObj(body) ? optStr(body["network"]) ?? optStr(body["cardano_network"]) : null;
  return { ok: true, network, raw: body };
}

// ---------- HTTP ----------

const TIMEOUT_MS = 30_000;

async function getJson(path: string, cfg: LedgerConfig = getLedgerConfig()): Promise<unknown> {
  if (cfg.kind !== "ok") throw new LedgerApiError("API do ledger não configurada", "not_configured");
  if (path.startsWith("/private")) throw new Error("Endpoints privados não são permitidos neste cliente");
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

async function postJson(path: string, body: unknown, token?: string, cfg: LedgerConfig = getLedgerConfig()): Promise<unknown> {
  if (cfg.kind !== "ok") throw new LedgerApiError("API do ledger não configurada", "not_configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${cfg.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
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

async function getWalletJson(path: string, token: string, cfg: LedgerConfig = getLedgerConfig()): Promise<unknown> {
  if (cfg.kind !== "ok") throw new LedgerApiError("API do ledger não configurada", "not_configured");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${cfg.baseUrl}${path}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      credentials: "omit",
      cache: "no-store",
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

const DEVICE_TYPES = new Set<DeviceType>(["router", "switch", "firewall", "server", "access_point", "cloud", "other"]);

function parseTopologyNode(raw: Record<string, unknown>, index: number): TopologyNode {
  const id = optStr(raw["id"]) ?? `node-${index + 1}`;
  const name = optStr(raw["name"]) ?? id;
  const rawType = raw["type"];
  const type: DeviceType = typeof rawType === "string" && DEVICE_TYPES.has(rawType as DeviceType) ? rawType as DeviceType : "other";
  return {
    id,
    name,
    type,
    ...(optStr(raw["description"]) ? { description: optStr(raw["description"])! } : {}),
    ...(optStr(raw["shape"]) ? { shape: optStr(raw["shape"])! } : {}),
    ...(typeof raw["x"] === "number" ? { x: raw["x"] } : {}),
    ...(typeof raw["y"] === "number" ? { y: raw["y"] } : {}),
  };
}

function parseTopologyLink(raw: Record<string, unknown>, index: number): TopologyLink {
  const source = optStr(raw["source"]);
  const target = optStr(raw["target"]);
  if (!source || !target) bad(`conexão ${index + 1} sem origem ou destino`);
  const points = Array.isArray(raw["points"])
    ? raw["points"].flatMap((point) => isObj(point) && typeof point["x"] === "number" && typeof point["y"] === "number" ? [{ x: point["x"], y: point["y"] }] : [])
    : undefined;
  return {
    ...(optStr(raw["id"]) ? { id: optStr(raw["id"])! } : {}),
    source,
    target,
    ...(optStr(raw["label"]) ? { label: optStr(raw["label"])! } : {}),
    ...(optStr(raw["style"]) ? { style: optStr(raw["style"])! } : {}),
    ...(points?.length ? { points } : {}),
  };
}

function parseWalletChallenge(raw: unknown): WalletChallenge {
  if (!isObj(raw)) bad("desafio da carteira inválido");
  return {
    challenge_id: requiredString(raw["challenge_id"], "challenge_id"),
    payload: requiredString(raw["payload"], "payload"),
    previous_version_id: optStr(raw["previous_version_id"]),
    expires_at: typeof raw["expires_at"] === "number" ? raw["expires_at"] : bad("expires_at inválido"),
  };
}

function parseWalletVersions(raw: unknown): WalletTopologyVersion[] {
  if (!isObj(raw) || !Array.isArray(raw["versions"])) bad("histórico autenticado inválido");
  return raw["versions"].map((entry, index) => {
    if (!isObj(entry) || !isObj(entry["topology"])) bad(`versão autenticada ${index} inválida`);
    const topology = entry["topology"];
    const rawNodes = topology["nodes"];
    const rawLinks = topology["links"];
    if (!Array.isArray(rawNodes) || !rawNodes.every(isObj) || !Array.isArray(rawLinks) || !rawLinks.every(isObj)) bad(`topologia da versão ${index} inválida`);
    const nodes = rawNodes.map(parseTopologyNode);
    const links = rawLinks.map(parseTopologyLink);
    const source_format = entry["source_format"];
    if (source_format !== "drawio" && source_format !== "json") bad(`formato da versão ${index} inválido`);
    const sha256 = requiredString(entry["sha256"], "sha256");
    if (!HEX64.test(sha256)) bad(`SHA-256 da versão ${index} inválido`);
    return {
      version_id: requiredString(entry["version_id"], "version_id"),
      file_name: requiredString(entry["file_name"], "file_name"),
      version: requiredString(entry["version"], "version"),
      source_format,
      page_id: optStr(entry["page_id"]),
      page_name: optStr(entry["page_name"]),
      sha256: sha256.toLowerCase(),
      recorded_at: requiredString(entry["recorded_at"], "recorded_at"),
      previous_version_id: optStr(entry["previous_version_id"]),
      attested_address: requiredString(entry["attested_address"], "attested_address"),
      topology: {
        name: requiredString(topology["name"], "topology.name"),
        version: requiredString(topology["version"], "topology.version"),
        nodes,
        links,
      },
    };
  });
}

export const ledgerApi = {
  health: async () => parseHealth(await getJson("/health")),
  versions: async () => parseVersionList(await getJson("/public/versions")),
  evidence: async (versionId: string) =>
    parseEvidence(await getJson(`/public/versions/${encodeURIComponent(versionId)}/evidence`)),
  loginChallenge: async (address: string) => parseWalletChallenge(await postJson("/auth/challenge", { address })),
  login: async (challengeId: string, address: string, signature: string, key: string) => {
    const result = await postJson("/auth/verify", { challenge_id: challengeId, address, signature, key });
    if (!isObj(result)) bad("resposta de autenticação inválida");
    return { token: requiredString(result["access_token"], "access_token"), expiresAt: typeof result["expires_at"] === "number" ? result["expires_at"] : 0 };
  },
  walletVersions: async (token: string) => parseWalletVersions(await getWalletJson("/wallet/versions", token)),
  validateWalletSession: async (token: string, address: string) => {
    const result = await getWalletJson("/auth/me", token);
    if (!isObj(result) || result["address"] !== address) throw new LedgerApiError("A API autenticou outro endereço de carteira", "http", 403);
  },
  versionChallenge: async (token: string, input: { sha256: string; version: string; file_name: string; page: string }) =>
    parseWalletChallenge(await postJson("/wallet/version-challenge", input, token)),
  uploadWalletVersion: async (token: string, input: { file_name: string; content_base64: string; version: string; page: string; challenge_id: string; signature: string; key: string }) => {
    await postJson("/wallet/versions", input, token);
    return parseWalletVersions(await getWalletJson("/wallet/versions", token));
  },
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
