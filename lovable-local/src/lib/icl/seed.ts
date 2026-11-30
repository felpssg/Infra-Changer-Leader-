import { SEED_HASHES } from "./seed-hashes";
import { seedContent, type SeedKey } from "./seed-topologies";
import type {
  AuditEntry,
  BlockchainRecord,
  Change,
  Environment,
  TopologyVersion,
  Verification,
} from "./types";

// Everything here is demonstration data (MOCK). Records carry isMock: true and
// their tx hashes do not exist on Cardano.

export const SEED_ENVIRONMENTS: Environment[] = [
  {
    id: "env-lab",
    code: "ENV-LAB-01",
    name: "Laboratório de Redes",
    description: "Bancadas de ensino e testes de roteamento, firewall e Wi-Fi.",
    category: "Laboratório",
    owner: "Felipe Gomes",
    createdAt: "2026-08-04T13:00:00Z",
    integrity: "valid",
  },
  {
    id: "env-dc",
    code: "ENV-DC-01",
    name: "Datacenter Principal",
    description: "Core de rede, servidores de aplicação, banco de dados e backup.",
    category: "Datacenter",
    owner: "Ana Ribeiro",
    createdAt: "2026-08-12T10:30:00Z",
    integrity: "divergent",
  },
  {
    id: "env-hml",
    code: "ENV-HML-01",
    name: "Ambiente de Homologação",
    description: "Réplica reduzida para validação antes de produção.",
    category: "Homologação",
    owner: "Carlos Lima",
    createdAt: "2026-09-02T17:45:00Z",
    integrity: "unverified",
  },
];

const v = (
  id: string,
  environmentId: string,
  key: SeedKey,
  version: string,
  createdAt: string,
  createdBy: string,
  previousVersionId: string | null,
  publication: TopologyVersion["publication"],
  recordId: string | null,
): TopologyVersion => ({
  id,
  environmentId,
  fileName: `${key}.json`,
  version,
  content: seedContent(key),
  hash: SEED_HASHES[key],
  createdAt,
  createdBy,
  previousVersionId,
  publication,
  recordId,
});

export const SEED_VERSIONS: TopologyVersion[] = [
  v("ver-lab-1", "env-lab", "lab-v1", "v1.0", "2026-08-04T13:10:00Z", "Felipe Gomes", null, "confirmed", "REC-0001"),
  v("ver-lab-2", "env-lab", "lab-v2", "v2.0", "2026-09-10T15:20:00Z", "Felipe Gomes", "ver-lab-1", "confirmed", "REC-0002"),
  v("ver-lab-3", "env-lab", "lab-v3", "v3.0", "2026-10-21T19:05:00Z", "Felipe Gomes", "ver-lab-2", "confirmed", "REC-0003"),
  v("ver-dc-1", "env-dc", "dc-v1", "v1.0", "2026-08-12T11:00:00Z", "Ana Ribeiro", null, "confirmed", "REC-0004"),
  v("ver-hml-1", "env-hml", "hml-v1", "v1.0", "2026-09-02T18:00:00Z", "Carlos Lima", null, "local", null),
];

export const SEED_CHANGES = [
  {
    id: "CHG-0001",
    title: "Topologia inicial do laboratório",
    description: "Registro da linha de base: roteador, switch, servidor e AP.",
    technicalNotes: "Baseline coletada manualmente das bancadas.",
    environmentId: "env-lab",
    type: "addition",
    owner: "Felipe Gomes",
    previousVersionId: null,
    newVersionId: "ver-lab-1",
    createdAt: "2026-08-04T13:10:00Z",
    status: "confirmed",
    recordId: "REC-0001",
  },
  {
    id: "CHG-0002",
    title: "Inclusão de firewall perimetral",
    description: "Firewall inserido entre roteador e switch; link ISP documentado.",
    technicalNotes: "FW1 em modo roteado, NAT na borda.",
    environmentId: "env-lab",
    type: "addition",
    owner: "Felipe Gomes",
    previousVersionId: "ver-lab-1",
    newVersionId: "ver-lab-2",
    createdAt: "2026-09-10T15:20:00Z",
    status: "confirmed",
    recordId: "REC-0002",
  },
  {
    id: "CHG-0003",
    title: "Implementação de redundância",
    description: "Segundo roteador e switch redundante com LACP.",
    technicalNotes: "VRRP entre R1/R2; uplinks 10G para o firewall.",
    environmentId: "env-lab",
    type: "modification",
    owner: "Felipe Gomes",
    previousVersionId: "ver-lab-2",
    newVersionId: "ver-lab-3",
    createdAt: "2026-10-21T19:05:00Z",
    status: "confirmed",
    recordId: "REC-0003",
  },
  {
    id: "CHG-0004",
    title: "Baseline do datacenter",
    description: "Core, firewall e servidores principais.",
    technicalNotes: "",
    environmentId: "env-dc",
    type: "addition",
    owner: "Ana Ribeiro",
    previousVersionId: null,
    newVersionId: "ver-dc-1",
    createdAt: "2026-08-12T11:00:00Z",
    status: "confirmed",
    recordId: "REC-0004",
  },
  {
    id: "CHG-0005",
    title: "Baseline da homologação",
    description: "Ambiente reduzido para validação.",
    technicalNotes: "",
    environmentId: "env-hml",
    type: "addition",
    owner: "Carlos Lima",
    previousVersionId: null,
    newVersionId: "ver-hml-1",
    createdAt: "2026-09-02T18:00:00Z",
    status: "draft",
    recordId: null,
  },
] satisfies Change[] as [Change, Change, Change, Change, Change];

const mockRecord = (
  id: string,
  change: Change,
  envCode: string,
  versionKey: SeedKey,
  version: string,
  createdAt: string,
  fakeTx: string,
  prevTx?: string,
): BlockchainRecord => ({
  id,
  network: "preview",
  isMock: true,
  txHash: fakeTx,
  metadataLabel: 1694,
  metadata: {
    change_id: change.id,
    env: envCode,
    version,
    sha256: SEED_HASHES[versionKey],
    ts: createdAt,
    ...(prevTx ? { prev_tx: prevTx } : {}),
  },
  status: "confirmed",
  createdAt,
  confirmedAt: createdAt,
  changeId: change.id,
  versionId: change.newVersionId,
});

const TX1 = "3f1a9c0e5b7d2a4c8e6f0b1d3a5c7e9f2b4d6a8c0e1f3a5b7c9d1e3f5a7b9c0d";
const TX2 = "8a2c4e6f0b1d3e5a7c9f1b3d5e7a9c2e4f6b8d0a1c3e5f7a9b1d3f5a7c9e2b4d";
const TX3 = "c4e6a8b0d2f4a6c8e0b2d4f6a8c0e2b4d6f8a0c2e4b6d8f0a2c4e6b8d0f2a4c6";
const TX4 = "1e3a5c7e9b0d2f4a6c8e0a2c4e6b8d0f2a4c6e8b0d2f4a6c8e0b2d4f6a8c0e2b";

export const SEED_RECORDS: BlockchainRecord[] = [
  mockRecord("REC-0001", SEED_CHANGES[0], "ENV-LAB-01", "lab-v1", "v1.0", "2026-08-04T13:12:00Z", TX1),
  mockRecord("REC-0002", SEED_CHANGES[1], "ENV-LAB-01", "lab-v2", "v2.0", "2026-09-10T15:24:00Z", TX2, TX1),
  mockRecord("REC-0003", SEED_CHANGES[2], "ENV-LAB-01", "lab-v3", "v3.0", "2026-10-21T19:09:00Z", TX3, TX2),
  mockRecord("REC-0004", SEED_CHANGES[3], "ENV-DC-01", "dc-v1", "v1.0", "2026-08-12T11:03:00Z", TX4),
];

export const SEED_VERIFICATIONS: Verification[] = [
  {
    id: "VER-0001",
    fileName: "lab-v3.json",
    environmentId: "env-lab",
    versionId: "ver-lab-3",
    registeredHash: SEED_HASHES["lab-v3"],
    computedHash: SEED_HASHES["lab-v3"],
    result: "MATCH",
    at: "2026-10-25T09:00:00Z",
    recordId: "REC-0003",
    referenceIsMock: true,
  },
  {
    id: "VER-0002",
    fileName: "dc-core-export.json",
    environmentId: "env-dc",
    versionId: "ver-dc-1",
    registeredHash: SEED_HASHES["dc-v1"],
    computedHash: "5d0b9a7e3c1f8e6d4b2a0c9e7f5d3b1a9c8e6f4d2b0a8c6e4f2d0b9a7c5e3f1d",
    result: "MISMATCH",
    at: "2026-10-28T14:30:00Z",
    recordId: "REC-0004",
    referenceIsMock: true,
  },
];

export const SEED_AUDIT: AuditEntry[] = [
  { id: "AUD-0001", kind: "environment_created", description: "Ambiente Laboratório de Redes cadastrado", actor: "Felipe Gomes", at: "2026-08-04T13:00:00Z", ref: "ENV-LAB-01", outcome: "ok", isMock: true },
  { id: "AUD-0002", kind: "topology_uploaded", description: "Topologia lab-v1.json enviada (v1.0)", actor: "Felipe Gomes", at: "2026-08-04T13:10:00Z", ref: "CHG-0001", outcome: "ok", isMock: true },
  { id: "AUD-0003", kind: "environment_created", description: "Ambiente Datacenter Principal cadastrado", actor: "Ana Ribeiro", at: "2026-08-12T10:30:00Z", ref: "ENV-DC-01", outcome: "ok", isMock: true },
  { id: "AUD-0004", kind: "version_created", description: "Nova versão v2.0 — inclusão de firewall", actor: "Felipe Gomes", at: "2026-09-10T15:20:00Z", ref: "CHG-0002", outcome: "ok", isMock: true },
  { id: "AUD-0005", kind: "version_created", description: "Nova versão v3.0 — redundância", actor: "Felipe Gomes", at: "2026-10-21T19:05:00Z", ref: "CHG-0003", outcome: "ok", isMock: true },
  { id: "AUD-0006", kind: "verification", description: "Verificação lab-v3.json: MATCH", actor: "Auditor", at: "2026-10-25T09:00:00Z", ref: "VER-0001", outcome: "ok", isMock: true },
  { id: "AUD-0007", kind: "divergence", description: "Divergência em dc-core-export.json (Datacenter)", actor: "Auditor", at: "2026-10-28T14:30:00Z", ref: "VER-0002", outcome: "error", isMock: true },
];
