import type { TopologyVersion } from "./types";

const DATABASE_NAME = "icl-local-workspaces";
const DATABASE_VERSION = 1;
const VERSION_STORE = "versions";

interface StoredVersion {
  walletAddress: string;
  version: TopologyVersion;
}

function openWorkspaceDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined")
    return Promise.reject(
      new Error("Este navegador não oferece IndexedDB para guardar o histórico local."),
    );
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(VERSION_STORE)) {
        const store = database.createObjectStore(VERSION_STORE, {
          keyPath: ["walletAddress", "version.id"],
        });
        store.createIndex("walletAddress", "walletAddress", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Não foi possível abrir o armazenamento local."));
    request.onblocked = () =>
      reject(
        new Error(
          "O armazenamento local está ocupado por outra aba. Feche as outras abas da dashboard e tente novamente.",
        ),
      );
  });
}

export async function listWalletVersions(walletAddress: string): Promise<TopologyVersion[]> {
  const database = await openWorkspaceDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(VERSION_STORE, "readonly");
      const request = transaction
        .objectStore(VERSION_STORE)
        .index("walletAddress")
        .getAll(walletAddress);
      request.onsuccess = () => {
        const rows = request.result as StoredVersion[];
        resolve(
          rows.map((row) => row.version).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        );
      };
      request.onerror = () =>
        reject(request.error ?? new Error("Não foi possível ler o histórico desta carteira."));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error("A leitura do histórico local foi cancelada."));
    });
  } finally {
    database.close();
  }
}

export async function saveWalletVersion(
  walletAddress: string,
  version: TopologyVersion,
): Promise<void> {
  const database = await openWorkspaceDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(VERSION_STORE, "readwrite");
      transaction
        .objectStore(VERSION_STORE)
        .put({ walletAddress, version } satisfies StoredVersion);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error("Não foi possível guardar a versão localmente."));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error("O armazenamento local cancelou a gravação."));
    });
  } finally {
    database.close();
  }
}
