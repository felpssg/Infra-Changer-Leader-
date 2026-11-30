"""Publicação de uma evidência em metadados na rede Cardano Preview."""

from __future__ import annotations

import argparse
import os
from dataclasses import dataclass
from pathlib import Path

from blockfrost import ApiUrls, BlockFrostApi
from dotenv import load_dotenv
from pycardano import (
    Address,
    AlonzoMetadata,
    AuxiliaryData,
    BlockFrostChainContext,
    Metadata,
    Transaction,
    TransactionBuilder,
    TransactionOutput,
    Value,
)

from ledger.hashing import sha256_file
from ledger.metadata import (
    build_ledger_metadata,
    compare_ledger_evidence,
    parse_ledger_metadata,
)
from ledger.registry import (
    DEFAULT_INDEX_PATH,
    get_registered_record,
    save_transaction_id,
    verify_registered_file,
)
from ledger.wallet import ENV_PATH, load_wallet_from_env

PREVIEW_EXPLORER_TX_URL = "https://preview.cardanoscan.io/transaction/"
SELF_PAYMENT_LOVELACE = 2_000_000  # saída de 2 tADA para a própria carteira


@dataclass(frozen=True)
class PreparedPublication:
    transaction: Transaction
    version_id: str
    tx_id: str
    fee_lovelace: int


def _preview_context() -> BlockFrostChainContext:
    """Cria um contexto com URL explícita da Preview, sem fallback de rede."""
    load_dotenv(ENV_PATH, override=False)
    project_id = os.environ.get("BLOCKFROST_PROJECT_ID", "").strip()
    if not project_id:
        raise ValueError(f"BLOCKFROST_PROJECT_ID não configurado em {ENV_PATH}")
    try:
        # ApiUrls.preview é explícito; omitir `network` evita o argumento
        # obsoleto do PyCardano sem mudar a rede selecionada.
        return BlockFrostChainContext(
            project_id=project_id,
            base_url=ApiUrls.preview.value,
        )
    except Exception as error:
        status = getattr(error, "status_code", None)
        suffix = f" (HTTP {status})" if status is not None else f" ({type(error).__name__})"
        raise RuntimeError(f"não foi possível iniciar a conexão Blockfrost Preview{suffix}") from None


def prepare_publication(
    file_path: str | Path,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    version_id: str | None = None,
    context: BlockFrostChainContext | None = None,
) -> PreparedPublication:
    """Confere o arquivo e monta/assina, sem submeter, a transação Preview."""
    record = get_registered_record(index_path, version_id)
    if record.get("tx_id"):
        raise ValueError(f"a versão {record['version_id']} já tem Tx ID: {record['tx_id']}")

    check = verify_registered_file(file_path, index_path, record["version_id"])
    if check["status"] != "OK":
        raise ValueError("o arquivo foi alterado; registre a versão atual antes de publicar")

    wallet = load_wallet_from_env()
    address = Address.from_primitive(wallet.address)
    if not wallet.address.startswith("addr_test1"):
        raise ValueError("a carteira não tem endereço de testnet; publicação cancelada")
    network_context = context or _preview_context()

    metadata = Metadata(build_ledger_metadata(record))
    auxiliary_data = AuxiliaryData(AlonzoMetadata(metadata=metadata))
    builder = TransactionBuilder(network_context, auxiliary_data=auxiliary_data)
    builder.add_input_address(address)
    # Cardano exige que uma transação tenha saída; o ADA volta à própria carteira.
    builder.add_output(TransactionOutput(address, Value(SELF_PAYMENT_LOVELACE)))
    signed_transaction = builder.build_and_sign(
        [wallet.payment_signing_key],
        change_address=address,
    )
    tx_id = signed_transaction.id.payload.hex()
    return PreparedPublication(
        transaction=signed_transaction,
        version_id=record["version_id"],
        tx_id=tx_id,
        fee_lovelace=signed_transaction.transaction_body.fee,
    )


def publish_version(
    file_path: str | Path,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    version_id: str | None = None,
) -> PreparedPublication:
    """Submete a transação assinada na Preview e persiste o Tx ID localmente."""
    context = _preview_context()
    prepared = prepare_publication(file_path, index_path, version_id, context)
    try:
        context.submit_tx(prepared.transaction)
    except Exception as error:
        status = getattr(error, "status_code", None)
        if status is not None:
            raise RuntimeError(f"submissão à Blockfrost Preview falhou (HTTP {status})") from None
        raise RuntimeError(f"submissão à Blockfrost Preview falhou ({type(error).__name__})") from None

    try:
        save_transaction_id(prepared.version_id, prepared.tx_id, index_path)
    except (OSError, ValueError) as error:
        raise RuntimeError(
            f"a transação foi submetida; salve este Tx ID no índice: {prepared.tx_id} ({error})"
        ) from None
    return prepared


def verify_on_chain(
    file_path: str | Path,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    version_id: str | None = None,
) -> dict[str, object]:
    """Busca a transação na Blockfrost Preview e compara arquivo/índice/metadado."""
    record = get_registered_record(index_path, version_id)
    tx_id = record.get("tx_id")
    if not isinstance(tx_id, str) or len(tx_id) != 64:
        raise ValueError(f"a versão {record['version_id']} ainda não tem Tx ID registrado")

    load_dotenv(ENV_PATH, override=False)
    project_id = os.environ.get("BLOCKFROST_PROJECT_ID", "").strip()
    if not project_id:
        raise ValueError(f"BLOCKFROST_PROJECT_ID não configurado em {ENV_PATH}")

    try:
        api = BlockFrostApi(project_id=project_id, base_url=ApiUrls.preview.value)
        transaction = api.transaction(tx_id)
        metadata_rows = api.transaction_metadata(tx_id)
    except Exception as error:
        status = getattr(error, "status_code", None)
        if status == 404:
            raise RuntimeError(
                "transação ainda não encontrada na Blockfrost Preview; aguarde a indexação e tente novamente"
            ) from None
        if status is not None:
            raise RuntimeError(f"consulta à Blockfrost Preview falhou (HTTP {status})") from None
        raise RuntimeError(f"consulta à Blockfrost Preview falhou ({type(error).__name__})") from None

    on_chain_metadata = parse_ledger_metadata(metadata_rows)
    local_sha256 = sha256_file(file_path)
    comparison = compare_ledger_evidence(record, local_sha256, on_chain_metadata)
    actual_tx_id = getattr(transaction, "hash", tx_id)
    comparison["tx_id"] = tx_id
    comparison["tx_id_matches"] = actual_tx_id == tx_id
    comparison["status"] = (
        "OK"
        if comparison["status"] == "OK" and comparison["tx_id_matches"]
        else "DIVERGENTE"
    )
    comparison["version_id"] = record["version_id"]
    comparison["block"] = getattr(transaction, "block", None)
    comparison["explorer_url"] = f"{PREVIEW_EXPLORER_TX_URL}{tx_id}"
    return comparison


def verify_registered_record_on_chain(
    record: dict[str, object],
) -> dict[str, object]:
    """Confere a evidência pública do índice diretamente com Blockfrost Preview.

    Não lê nem retorna o arquivo da topologia. O hash do índice é comparado com
    o metadado on-chain para alimentar consultas públicas do dashboard.
    """
    tx_id = record.get("tx_id")
    if not isinstance(tx_id, str) or len(tx_id) != 64:
        raise ValueError("esta versão ainda não possui Tx ID publicado")

    load_dotenv(ENV_PATH, override=False)
    project_id = os.environ.get("BLOCKFROST_PROJECT_ID", "").strip()
    if not project_id:
        raise ValueError(f"BLOCKFROST_PROJECT_ID não configurado em {ENV_PATH}")

    try:
        api = BlockFrostApi(project_id=project_id, base_url=ApiUrls.preview.value)
        transaction = api.transaction(tx_id)
        metadata_rows = api.transaction_metadata(tx_id)
    except Exception as error:
        status = getattr(error, "status_code", None)
        if status == 404:
            raise RuntimeError("transação ainda não encontrada na Blockfrost Preview") from None
        if status is not None:
            raise RuntimeError(f"consulta à Blockfrost Preview falhou (HTTP {status})") from None
        raise RuntimeError(f"consulta à Blockfrost Preview falhou ({type(error).__name__})") from None

    on_chain_metadata = parse_ledger_metadata(metadata_rows)
    registered_hash = record.get("sha256")
    if not isinstance(registered_hash, str):
        raise ValueError("hash SHA-256 ausente no registro local")
    comparison = compare_ledger_evidence(record, registered_hash, on_chain_metadata)
    actual_tx_id = getattr(transaction, "hash", tx_id)
    tx_id_matches = actual_tx_id == tx_id
    return {
        "status": "OK" if comparison["status"] == "OK" and tx_id_matches else "DIVERGENTE",
        "version_id": record.get("version_id"),
        "tx_id": tx_id,
        "tx_id_matches": tx_id_matches,
        "block": getattr(transaction, "block", None),
        "registered_sha256": registered_hash,
        "on_chain_sha256": on_chain_metadata.get("sha256"),
        "explorer_url": f"{PREVIEW_EXPLORER_TX_URL}{tx_id}",
    }


def _format_publication(result: PreparedPublication, submitted: bool) -> None:
    label = "SUBMETIDA" if submitted else "PREPARADA (não submetida)"
    print(f"{label} — rede Cardano Preview")
    print(f"Versão: {result.version_id}")
    print(f"Tx ID: {result.tx_id}")
    print(f"Taxa estimada: {result.fee_lovelace / 1_000_000:.6f} tADA")
    print(f"Explorer Preview: {PREVIEW_EXPLORER_TX_URL}{result.tx_id}")


def _format_verification(result: dict[str, object]) -> None:
    print(f"{result['status']} — verificação na Cardano Preview")
    print(f"Versão: {result['version_id']}")
    print(f"Tx ID: {result['tx_id']}")
    print(f"Bloco: {result['block']}")
    print(f"SHA-256 local:  {result['local_sha256']}")
    print(f"SHA-256 on-chain: {result['on_chain_sha256']}")
    print(f"Arquivo vs. índice: {result['file_vs_registry']}")
    print(f"Arquivo vs. on-chain: {result['file_vs_chain']}")
    print(f"Metadado vs. índice: {result['metadata_vs_registry']}")
    print(f"Tx ID conferido: {'sim' if result['tx_id_matches'] else 'não'}")
    print(f"Explorer Preview: {result['explorer_url']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Publicar hash de topologia na Cardano Preview")
    parser.add_argument("command", choices=("prepare", "publish", "verify"))
    parser.add_argument("arquivo", type=Path, help="arquivo que foi registrado localmente")
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX_PATH)
    parser.add_argument("--version-id", help="UUID registrado (padrão: versão mais recente)")
    args = parser.parse_args()

    try:
        if args.command == "prepare":
            result = prepare_publication(args.arquivo, args.index, args.version_id)
            _format_publication(result, submitted=False)
        elif args.command == "publish":
            result = publish_version(args.arquivo, args.index, args.version_id)
            _format_publication(result, submitted=True)
        else:
            result = verify_on_chain(args.arquivo, args.index, args.version_id)
            _format_verification(result)
            if result["status"] != "OK":
                return 1
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
