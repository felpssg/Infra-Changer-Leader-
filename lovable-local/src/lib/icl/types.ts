// Domain model — mirrors the planned tables (environments, topology_versions,
// changes, blockchain_records, audit_logs) so the store can later be swapped
// for a real database without changing pages.

export type DeviceType = "router" | "switch" | "firewall" | "server" | "access_point" | "cloud" | "other";

export interface TopologyNode {
  id: string;
  name: string;
  type: DeviceType;
  description?: string;
  shape?: string;
  x?: number;
  y?: number;
  [key: string]: unknown;
}

export interface TopologyLink {
  id?: string;
  source: string;
  target: string;
  label?: string;
  style?: string;
  points?: { x: number; y: number }[];
}

export interface TopologyDocument {
  name: string;
  version: string;
  nodes: TopologyNode[];
  links: TopologyLink[];
}

export type IntegrityState = "valid" | "divergent" | "unverified";

export interface Environment {
  id: string;
  code: string; // non-sensitive public identifier used in on-chain metadata
  name: string;
  description: string;
  category: string;
  owner: string;
  createdAt: string;
  integrity: IntegrityState;
}

export type PublicationStatus = "local" | "ready" | "awaiting_signature" | "submitted" | "confirmed";

export interface TopologyVersion {
  id: string;
  environmentId: string;
  fileName: string;
  version: string;
  content: string; // original source text; never a serialized normalized topology
  originalBase64?: string | undefined; // lossless original bytes, including BOM
  normalized?: TopologyDocument | undefined;
  sourceFormat?: "json" | "drawio" | undefined;
  pageId?: string | undefined;
  pageName?: string | undefined;
  hash: string; // SHA-256 hex
  createdAt: string;
  createdBy: string;
  previousVersionId: string | null;
  publication: PublicationStatus;
  recordId: string | null;
  txId?: string | undefined;
  feeLovelace?: number | undefined;
}

export type ChangeType = "addition" | "removal" | "modification" | "update";
export type ChangeStatus = "local" | "draft" | "ready" | "awaiting_signature" | "submitted" | "confirmed";

export interface Change {
  id: string;
  title: string;
  description: string;
  technicalNotes: string;
  environmentId: string;
  type: ChangeType;
  owner: string;
  previousVersionId: string | null;
  newVersionId: string;
  createdAt: string;
  status: ChangeStatus;
  recordId: string | null;
}

export interface OnChainMetadata {
  change_id: string;
  env: string;
  version: string;
  sha256: string;
  ts: string;
  prev_tx?: string;
}

export interface BlockchainRecord {
  id: string;
  network: "preview";
  /** true = demonstration record; no real transaction exists on Cardano */
  isMock: boolean;
  txHash: string | null;
  metadataLabel: number;
  metadata: OnChainMetadata;
  status: ChangeStatus;
  createdAt: string;
  confirmedAt: string | null;
  changeId: string;
  versionId: string;
}

export type AuditKind =
  | "environment_created"
  | "topology_uploaded"
  | "version_created"
  | "change_created"
  | "publication_prepared"
  | "verification"
  | "divergence";

export interface AuditEntry {
  id: string;
  kind: AuditKind;
  description: string;
  actor: string;
  at: string;
  ref?: string;
  outcome: "ok" | "warning" | "error" | "pending";
  isMock: boolean;
}

export type VerificationResult = "MATCH" | "MISMATCH" | "NOT_FOUND" | "PENDING" | "ERROR";

export interface Verification {
  id: string;
  fileName: string;
  environmentId: string;
  versionId: string;
  registeredHash: string | null;
  computedHash: string;
  result: VerificationResult;
  at: string;
  recordId: string | null;
  referenceIsMock: boolean;
  source?: "cardano" | "local" | "mock" | undefined;
  block?: string | null | undefined;
}
