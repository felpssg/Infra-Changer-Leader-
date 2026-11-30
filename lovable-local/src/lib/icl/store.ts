import { create } from "zustand";
import type {
  AuditEntry,
  BlockchainRecord,
  Change,
  Environment,
  TopologyVersion,
  Verification,
} from "./types";

interface State {
  environments: Environment[];
  versions: TopologyVersion[];
  changes: Change[];
  records: BlockchainRecord[];
  verifications: Verification[];
  audit: AuditEntry[];
  addVerification: (verification: Omit<Verification, "id">) => Verification;
  loadWalletHistory: (address: string, versions: TopologyVersion[]) => void;
  clearWalletHistory: () => void;
}

const empty = () => ({
  environments: [],
  versions: [],
  changes: [],
  records: [],
  verifications: [],
  audit: [],
});

export const useIcl = create<State>()((set, get) => ({
  ...empty(),

  loadWalletHistory: (address, walletVersions) => {
    const environmentId = "wallet-topologies";
    const environment: Environment = {
      id: environmentId,
      code: "WALLET",
      name: "Minhas topologias",
      description: "Versões e hashes guardados localmente para a carteira conectada.",
      category: "Carteira",
      owner: address,
      createdAt: walletVersions[0]?.createdAt ?? new Date().toISOString(),
      integrity: "unverified",
    };
    const versions = walletVersions.map((item) => ({ ...item, environmentId }));
    const changes: Change[] = versions.map((version, index) => ({
      id: `CHG-${String(index + 1).padStart(4, "0")}`,
      title: `${index === 0 ? "Versão inicial" : "Atualização"}: ${version.fileName}`,
      description: "",
      technicalNotes: `Espaço local da carteira ${address}`,
      environmentId,
      type: index === 0 ? "addition" : "modification",
      owner: address,
      previousVersionId: version.previousVersionId,
      newVersionId: version.id,
      createdAt: version.createdAt,
      status: version.publication,
      recordId: null,
    }));
    const audit: AuditEntry[] = walletVersions.map((item, index) => ({
      id: `AUD-${String(index + 1).padStart(4, "0")}`,
      kind: "version_created",
      description: `Versão ${item.version} importada: ${item.fileName}`,
      actor: address,
      at: item.createdAt,
      ref: item.id,
      outcome: "ok",
      isMock: false,
    }));
    const records: BlockchainRecord[] = versions.flatMap((version, index) => version.txId ? [{
      id: version.recordId ?? version.txId,
      network: "preview" as const,
      isMock: false,
      txHash: version.txId,
      metadataLabel: 2222,
      metadata: {
        change_id: `CHG-${String(index + 1).padStart(4, "0")}`,
        env: "WALLET",
        version: version.version,
        sha256: version.hash,
        ts: version.createdAt,
        ...(version.previousVersionId ? { prev_tx: version.previousVersionId } : {}),
      },
      status: version.publication,
      createdAt: version.createdAt,
      confirmedAt: version.publication === "confirmed" ? version.createdAt : null,
      changeId: `CHG-${String(index + 1).padStart(4, "0")}`,
      versionId: version.id,
    }] : []);
    set({
      environments: walletVersions.length ? [environment] : [],
      versions,
      changes,
      records,
      verifications: [],
      audit,
    });
  },

  clearWalletHistory: () => set(empty()),

  addVerification: (input) => {
    const verification: Verification = {
      ...input,
      id: `VER-${String(get().verifications.length + 1).padStart(4, "0")}`,
    };
    set((state) => ({
      verifications: [...state.verifications, verification],
      environments: state.environments.map((environment) =>
        environment.id === input.environmentId &&
        (input.result === "MATCH" || input.result === "MISMATCH")
          ? { ...environment, integrity: input.result === "MATCH" ? "valid" : "divergent" }
          : environment,
      ),
      audit: [
        ...state.audit,
        {
          id: `AUD-${String(state.audit.length + 1).padStart(4, "0")}`,
          kind: input.result === "MISMATCH" ? "divergence" : "verification",
          description: `Verificação ${input.fileName}: ${input.result}`,
          actor:
            state.environments.find((environment) => environment.id === input.environmentId)
              ?.owner ?? "Carteira",
          at: input.at,
          ref: verification.id,
          outcome:
            input.result === "MATCH" ? "ok" : input.result === "MISMATCH" ? "error" : "warning",
          isMock: false,
        },
      ],
    }));
    return verification;
  },
}));

export function latestVersion(versions: TopologyVersion[], envId: string) {
  return versions
    .filter((version) => version.environmentId === envId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
}
