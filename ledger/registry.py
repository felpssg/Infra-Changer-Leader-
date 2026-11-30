"""Registro local de versões em um índice JSON."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ledger.hashing import sha256_file

SCHEMA_VERSION = 1
DEFAULT_INDEX_PATH = Path("data/registry.json")
PREVIEW_EXPLORER_TX_URL = "https://preview.cardanoscan.io/transaction/"


def _load_index(index_path: Path) -> dict[str, Any]:
    """Carrega um índice existente ou devolve a estrutura inicial."""
    if not index_path.exists():
        return {"schema_version": SCHEMA_VERSION, "versions": []}

    try:
        data = json.loads(index_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ValueError(f"não foi possível ler o índice JSON {index_path}: {error}") from error

    if (
        not isinstance(data, dict)
        or data.get("schema_version") != SCHEMA_VERSION
        or not isinstance(data.get("versions"), list)
    ):
        raise ValueError(f"formato inválido de índice JSON: {index_path}")
    return data


def _write_index_atomically(index_path: Path, data: dict[str, Any]) -> None:
    """Escreve em arquivo temporário e troca o índice em uma única operação."""
    index_path.parent.mkdir(parents=True, exist_ok=True)
    temp_name: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=index_path.parent,
            prefix=f".{index_path.name}.",
            suffix=".tmp",
            delete=False,
        ) as temp_file:
            temp_name = temp_file.name
            json.dump(data, temp_file, ensure_ascii=False, indent=2)
            temp_file.write("\n")
            temp_file.flush()
            os.fsync(temp_file.fileno())
        os.replace(temp_name, index_path)
    except OSError:
        if temp_name is not None:
            try:
                os.unlink(temp_name)
            except FileNotFoundError:
                pass
        raise


def register_file(file_path: str | Path, index_path: str | Path = DEFAULT_INDEX_PATH) -> dict[str, Any]:
    """Calcula o hash e acrescenta uma versão ao índice local.

    O índice registra somente o nome do arquivo, não seu caminho completo nem
    seu conteúdo. Cada nova versão aponta para o ID da versão anterior.
    """
    source = Path(file_path)
    content = source.read_bytes()
    if source.suffix.casefold() == ".drawio":
        from ledger.topology import parse_drawio

        parse_drawio(content)
    return register_bytes(source.name, content, index_path)


def register_bytes(
    file_name: str,
    content: bytes,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Registra bytes validados pelo chamador sem criar arquivo temporário."""
    source = Path(file_name)
    if not file_name or source.name != file_name or source.suffix.casefold() not in {".drawio", ".json"}:
        raise ValueError("nome/formato de arquivo inválido; use .drawio ou .json")
    if not content:
        raise ValueError("arquivo vazio")
    digest = hashlib.sha256(content).hexdigest()
    target_index = Path(index_path)
    data = _load_index(target_index)
    versions = data["versions"]

    previous_version_id = None
    if versions:
        last_version = versions[-1]
        if not isinstance(last_version, dict) or not isinstance(last_version.get("version_id"), str):
            raise ValueError(f"último registro inválido no índice: {target_index}")
        previous_version_id = last_version["version_id"]

    record = {
        "version_id": str(uuid.uuid4()),
        "file_name": source.name,
        "sha256": digest,
        "recorded_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "previous_version_id": previous_version_id,
    }
    if metadata:
        record.update(metadata)
    versions.append(record)
    _write_index_atomically(target_index, data)
    return record


def verify_registered_file(
    file_path: str | Path,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    version_id: str | None = None,
) -> dict[str, Any]:
    """Compara o arquivo atual com uma versão do índice.

    Se ``version_id`` não for informado, usa o registro mais recente. O retorno
    inclui status, hash esperado, hash atual e os dados da versão comparada.
    """
    target_index = Path(index_path)
    data = _load_index(target_index)
    versions = data["versions"]
    if not versions:
        raise ValueError(f"não há versões registradas no índice: {target_index}")

    if version_id is None:
        record = versions[-1]
    else:
        record = next(
            (item for item in versions if isinstance(item, dict) and item.get("version_id") == version_id),
            None,
        )
        if record is None:
            raise ValueError(f"versão não encontrada no índice: {version_id}")

    if not isinstance(record, dict) or not isinstance(record.get("sha256"), str):
        raise ValueError(f"registro de versão inválido no índice: {target_index}")

    actual_hash = sha256_file(file_path)
    expected_hash = record["sha256"]
    if not re.fullmatch(r"[0-9a-fA-F]{64}", expected_hash):
        raise ValueError(f"hash SHA-256 inválido na versão {record.get('version_id')}")
    matches = actual_hash == expected_hash.lower()
    return {
        "status": "OK" if matches else "ALTERADO",
        "expected_sha256": expected_hash,
        "actual_sha256": actual_hash,
        "version": record,
    }


def get_registered_record(
    index_path: str | Path = DEFAULT_INDEX_PATH,
    version_id: str | None = None,
) -> dict[str, Any]:
    """Retorna uma versão pelo UUID ou a mais recente quando não especificada."""
    target_index = Path(index_path)
    versions = _load_index(target_index)["versions"]
    if not versions:
        raise ValueError(f"não há versões registradas no índice: {target_index}")
    if version_id is None:
        record = versions[-1]
    else:
        record = next(
            (item for item in versions if isinstance(item, dict) and item.get("version_id") == version_id),
            None,
        )
    if not isinstance(record, dict):
        raise ValueError(f"versão não encontrada no índice: {version_id}")
    return record


def save_transaction_id(
    version_id: str,
    tx_id: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
) -> dict[str, Any]:
    """Associa o Tx ID confirmado localmente ao registro da versão."""
    if not re.fullmatch(r"[0-9a-fA-F]{64}", tx_id):
        raise ValueError("tx_id deve conter 64 caracteres hexadecimais")
    target_index = Path(index_path)
    data = _load_index(target_index)
    record = next(
        (
            item
            for item in data["versions"]
            if isinstance(item, dict) and item.get("version_id") == version_id
        ),
        None,
    )
    if record is None:
        raise ValueError(f"versão não encontrada no índice: {version_id}")
    existing_tx_id = record.get("tx_id")
    if existing_tx_id and existing_tx_id.lower() != tx_id.lower():
        raise ValueError(f"a versão {version_id} já possui outro Tx ID")
    record["tx_id"] = tx_id.lower()
    _write_index_atomically(target_index, data)
    return record


def save_ipfs_metadata_cid(
    version_id: str,
    cid: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
) -> dict[str, Any]:
    """Associa ao registro o CID do manifesto público fixado no IPFS."""
    if not isinstance(cid, str) or not re.fullmatch(r"[A-Za-z0-9]{20,120}", cid):
        raise ValueError("CID IPFS inválido")
    target_index = Path(index_path)
    data = _load_index(target_index)
    record = next(
        (item for item in data["versions"] if isinstance(item, dict) and item.get("version_id") == version_id),
        None,
    )
    if record is None:
        raise ValueError(f"versão não encontrada no índice: {version_id}")
    existing_cid = record.get("ipfs_metadata_cid")
    if existing_cid and existing_cid != cid:
        raise ValueError(f"a versão {version_id} já possui outro CID IPFS")
    record["ipfs_metadata_cid"] = cid
    _write_index_atomically(target_index, data)
    return record


def get_registry_history(index_path: str | Path = DEFAULT_INDEX_PATH) -> list[dict[str, Any]]:
    """Retorna as versões na ordem de registro, da mais antiga à mais nova."""
    versions = _load_index(Path(index_path))["versions"]
    if any(not isinstance(item, dict) for item in versions):
        raise ValueError(f"há registros inválidos no índice: {index_path}")
    return versions


def main() -> int:
    parser = argparse.ArgumentParser(description="Registrar uma versão local de topologia JSON ou Draw.io")
    subparsers = parser.add_subparsers(dest="command", required=True)
    register_parser = subparsers.add_parser("register", help="calcula o hash e salva no índice JSON")
    register_parser.add_argument("arquivo", type=Path, help="arquivo JSON ou .drawio da topologia")
    register_parser.add_argument(
        "--index",
        type=Path,
        default=DEFAULT_INDEX_PATH,
        help=f"caminho do índice (padrão: {DEFAULT_INDEX_PATH})",
    )
    verify_parser = subparsers.add_parser("verify", help="compara o arquivo com uma versão registrada")
    verify_parser.add_argument("arquivo", type=Path, help="arquivo JSON ou .drawio da topologia")
    verify_parser.add_argument(
        "--index",
        type=Path,
        default=DEFAULT_INDEX_PATH,
        help=f"caminho do índice (padrão: {DEFAULT_INDEX_PATH})",
    )
    verify_parser.add_argument(
        "--version-id",
        help="UUID da versão a comparar (padrão: versão mais recente)",
    )
    history_parser = subparsers.add_parser("history", help="exibe o histórico local de versões")
    history_parser.add_argument(
        "--index",
        type=Path,
        default=DEFAULT_INDEX_PATH,
        help=f"caminho do índice (padrão: {DEFAULT_INDEX_PATH})",
    )
    args = parser.parse_args()

    if args.command == "history":
        try:
            versions = get_registry_history(args.index)
        except (OSError, ValueError) as error:
            parser.error(str(error))
        print(f"Histórico — {len(versions)} versão(ões)")
        for position, record in enumerate(versions, start=1):
            print(f"\n{position}. {record.get('version_id', 'ID ausente')}")
            print(f"   Arquivo: {record.get('file_name', 'desconhecido')}")
            print(f"   SHA-256: {record.get('sha256', 'ausente')}")
            print(f"   Registrado em (UTC): {record.get('recorded_at', 'ausente')}")
            print(f"   Versão anterior: {record.get('previous_version_id') or 'nenhuma'}")
            tx_id = record.get("tx_id")
            print(f"   Tx ID: {tx_id or 'pendente'}")
            if tx_id:
                print(f"   Explorer Preview: {PREVIEW_EXPLORER_TX_URL}{tx_id}")
        return 0

    try:
        if args.command == "register":
            record = register_file(args.arquivo, args.index)
        else:
            result = verify_registered_file(args.arquivo, args.index, args.version_id)
    except (OSError, ValueError) as error:
        parser.error(str(error))

    if args.command == "register":
        print(f"Versão registrada: {record['version_id']}")
        print(f"Arquivo: {record['file_name']}")
        print(f"SHA-256: {record['sha256']}")
        print(f"Registrado em (UTC): {record['recorded_at']}")
        print(f"Versão anterior: {record['previous_version_id'] or 'nenhuma'}")
        print(f"Índice: {args.index}")
    else:
        print(f"{result['status']} — versão {result['version']['version_id']}")
        print(f"SHA-256 esperado: {result['expected_sha256']}")
        print(f"SHA-256 atual:    {result['actual_sha256']}")
        if result["status"] == "ALTERADO":
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
