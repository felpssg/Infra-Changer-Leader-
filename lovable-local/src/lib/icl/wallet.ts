/** Browser-injected CIP-30 only. No persistence, transaction or server calls. */
export interface Cip30Api {
  getUsedAddresses(): Promise<string[]>;
  getNetworkId(): Promise<number>;
  signData(address: string, payload: string): Promise<{ signature: string; key: string }>;
  signTx(transaction: string, partialSign?: boolean): Promise<string>;
  submitTx(transaction: string): Promise<string>;
}

export interface WalletProvider {
  id: string;
  name: string;
  enable(): Promise<unknown>;
}

export class WalletError extends Error {}

const WALLET_REQUEST_TIMEOUT_MS = 25_000;

async function withWalletTimeout<T>(request: Promise<T>, action: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new WalletError(
                `A carteira não respondeu ao pedido de ${action} em 25 segundos. Feche o painel da Lace e tente novamente.`,
              ),
            ),
          WALLET_REQUEST_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function detectWallets(cardano: unknown): WalletProvider[] {
  if (!object(cardano)) return [];
  return Object.entries(cardano).flatMap(([id, provider]) => {
    if (
      !object(provider) ||
      typeof provider["enable"] !== "function" ||
      typeof provider["apiVersion"] !== "string"
    )
      return [];
    return [
      {
        id,
        name: typeof provider["name"] === "string" ? provider["name"] : id,
        enable: () => (provider["enable"] as () => Promise<unknown>).call(provider),
      },
    ];
  });
}

export function walletErrorMessage(error: unknown): string {
  if (error instanceof WalletError) return error.message;
  if (object(error)) {
    if (error["code"] === 2)
      return "A solicitação da carteira foi recusada. Aprove a conexão na extensão e tente novamente.";
    if (error["code"] === 3)
      return "A conta da carteira mudou durante a conexão. Atualize a página e conecte novamente.";
    if (typeof error["info"] === "string" && error["info"].trim())
      return `A carteira recusou a solicitação: ${error["info"]}`;
    if (typeof error["message"] === "string" && error["message"].trim()) return error["message"];
  }
  if (error instanceof Error && error.message) return error.message;
  return "Não foi possível concluir a solicitação CIP-30. Verifique a carteira e tente novamente.";
}

export interface WalletSession {
  provider: WalletProvider;
  api: Cip30Api;
  address: string;
}

export async function connectWallet(
  provider: WalletProvider,
  onStage?: (stage: string) => void,
): Promise<WalletSession> {
  onStage?.("Aguardando permissão de conexão na Lace…");
  const enabled = await withWalletTimeout(provider.enable(), "conexão");
  if (
    !object(enabled) ||
    typeof enabled["getUsedAddresses"] !== "function" ||
    typeof enabled["getNetworkId"] !== "function" ||
    typeof enabled["signData"] !== "function" ||
    typeof enabled["signTx"] !== "function" ||
    typeof enabled["submitTx"] !== "function"
  ) {
    throw new WalletError(
      "O provedor não disponibiliza os métodos CIP-30 necessários (endereços, rede e assinatura de mensagem).",
    );
  }
  const api = enabled as unknown as Cip30Api;
  onStage?.("Conferindo se a carteira está na Preview…");
  if ((await withWalletTimeout(api.getNetworkId(), "rede da carteira")) !== 0)
    throw new WalletError(
      "Carteira fora da Preview. Selecione Cardano Preview na carteira antes de conectar.",
    );
  onStage?.("Lendo o endereço da carteira…");
  const addresses = await withWalletTimeout(api.getUsedAddresses(), "endereço da carteira");
  const address = Array.isArray(addresses)
    ? addresses.find((a) => typeof a === "string" && /^(?:[0-9a-f]{2})+$/i.test(a))
    : undefined;
  if (!address)
    throw new WalletError(
      "A carteira não retornou um endereço usado válido. Nenhuma assinatura foi solicitada.",
    );
  return { provider, api, address };
}

/** Re-enable the already-authorized extension after a page reload (API objects stay in memory only). */
export async function restoreWalletSession(identity: {
  provider: Pick<WalletProvider, "id" | "name">;
  address: string;
}): Promise<WalletSession> {
  const injected = window as unknown as { cardano?: unknown };
  const provider = detectWallets(injected.cardano).find((item) => item.id === identity.provider.id);
  if (!provider) throw new WalletError("A carteira conectada não foi encontrada. Reconecte-a para publicar na Preview.");
  const session = await connectWallet(provider);
  if (session.address !== identity.address) {
    throw new WalletError("O endereço ativo mudou. Reconecte a carteira antes de publicar.");
  }
  return session;
}

export async function signCardanoTransaction(session: WalletSession, transactionCbor: string): Promise<string> {
  if ((await withWalletTimeout(session.api.getNetworkId(), "rede da carteira")) !== 0)
    throw new WalletError("A carteira saiu da Preview. Selecione Cardano Preview e tente novamente.");
  const addresses = await withWalletTimeout(session.api.getUsedAddresses(), "endereço da carteira");
  if (!addresses.includes(session.address)) throw new WalletError("O endereço ativo mudou. Conecte novamente.");
  const signedWitnesses = await withWalletTimeout(
    session.api.signTx(transactionCbor, false),
    "assinatura da transação Cardano",
  );
  if (typeof signedWitnesses !== "string" || !/^(?:[0-9a-f]{2})+$/i.test(signedWitnesses))
    throw new WalletError("A carteira retornou uma assinatura de transação inválida.");
  return signedWitnesses;
}

export async function submitCardanoTransaction(session: WalletSession, transactionCbor: string): Promise<string> {
  const txId = await withWalletTimeout(session.api.submitTx(transactionCbor), "envio da transação à Cardano Preview");
  if (typeof txId !== "string" || !/^[0-9a-f]{64}$/i.test(txId))
    throw new WalletError("A carteira retornou um Tx ID inválido.");
  return txId.toLowerCase();
}

export const MESSAGE_PURPOSE =
  "ICTL PoC — demonstração local de assinatura de mensagem. Não autoriza transação, pagamento ou acesso ao backend.";

export function messagePayload(message: string): string {
  return Array.from(new TextEncoder().encode(message), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function signWalletMessage(session: WalletSession, message: string) {
  return signWalletPayload(session, messagePayload(message));
}

export async function signWalletPayload(session: WalletSession, payloadHex: string) {
  if ((await withWalletTimeout(session.api.getNetworkId(), "rede da carteira")) !== 0)
    throw new WalletError("A rede da carteira mudou. Selecione Cardano Preview antes de assinar.");
  const addresses = await withWalletTimeout(session.api.getUsedAddresses(), "endereço da carteira");
  if (!addresses.includes(session.address))
    throw new WalletError("O endereço da carteira mudou. Desconecte e conecte novamente.");
  if (!/^(?:[0-9a-f]{2})+$/i.test(payloadHex))
    throw new WalletError("O desafio retornado pela API está inválido.");
  const result = await withWalletTimeout(
    session.api.signData(session.address, payloadHex),
    "assinatura de mensagem",
  );
  if (
    !result ||
    typeof result.signature !== "string" ||
    !result.signature ||
    typeof result.key !== "string" ||
    !result.key
  ) {
    throw new WalletError("A carteira retornou uma assinatura de mensagem inválida.");
  }
  return result;
}
