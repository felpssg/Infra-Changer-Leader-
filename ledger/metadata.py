"""Formato pequeno e verificável da evidência no metadado da transação."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

METADATA_LABEL = 2222  # Rótulo experimental próprio; não está reservado no CIP-10.
APP_ID = "ictl"
SCHEMA_VERSION = 1


def build_ledger_metadata(record: Mapping[str, Any]) -> dict[int, dict[str, Any]]:
    """Constrói o mapa Cardano com o hash e os campos mínimos da versão."""
    version_id = record.get("version_id")
    digest = record.get("sha256")
    recorded_at = record.get("recorded_at")
    previous = record.get("previous_version_id") or ""
    if not isinstance(version_id, str) or not isinstance(digest, str):
        raise ValueError("registro precisa conter version_id e sha256 textuais")
    if not re.fullmatch(r"[0-9a-f]{64}", digest):
        raise ValueError("sha256 deve ter 64 caracteres hexadecimais minúsculos")
    if not isinstance(recorded_at, str) or not isinstance(previous, str):
        raise ValueError("recorded_at e previous_version_id devem ser texto")

    payload = {
        "app": APP_ID,
        "schema": SCHEMA_VERSION,
        "version_id": version_id,
        "sha256": digest,
        "recorded_at": recorded_at,
        "previous_version_id": previous,
    }
    _validate_cardano_value(payload)
    return {METADATA_LABEL: payload}


def _validate_cardano_value(value: Any) -> None:
    """Aplica os limites de tamanho do metadado definidos pelo ledger."""
    if isinstance(value, str) and len(value.encode("utf-8")) > 64:
        raise ValueError("texto de metadado excede o limite de 64 bytes")
    if isinstance(value, bytes) and len(value) > 64:
        raise ValueError("bytes de metadado excedem o limite de 64 bytes")
    if isinstance(value, Mapping):
        for key, item in value.items():
            _validate_cardano_value(key)
            _validate_cardano_value(item)
    elif isinstance(value, Sequence) and not isinstance(value, (str, bytes, bytearray)):
        for item in value:
            _validate_cardano_value(item)


def _as_mapping(value: Any) -> Mapping[str, Any] | None:
    """Normaliza mapas e objetos Namespace retornados pelo SDK Blockfrost."""
    if isinstance(value, Mapping):
        return value
    model_dump = getattr(value, "model_dump", None)
    if callable(model_dump):
        result = model_dump()
        if isinstance(result, Mapping):
            return result
    if hasattr(value, "__dict__"):
        result = vars(value)
        if isinstance(result, Mapping):
            return result
    return None


def parse_ledger_metadata(transaction_metadata: Any) -> dict[str, Any]:
    """Extrai e valida a entrada do app em mapa PyCardano ou resposta Blockfrost."""
    payload = None
    if isinstance(transaction_metadata, Mapping):
        payload = transaction_metadata.get(METADATA_LABEL)
        if payload is None:
            payload = transaction_metadata.get(str(METADATA_LABEL))
    elif isinstance(transaction_metadata, Sequence) and not isinstance(
        transaction_metadata, (str, bytes, bytearray)
    ):
        for item in transaction_metadata:
            if isinstance(item, Mapping):
                label = item.get("label")
                body = item.get("json_metadata")
            else:
                label = getattr(item, "label", None)
                body = getattr(item, "json_metadata", None)
            if str(label) == str(METADATA_LABEL):
                payload = body
                break

    payload = _as_mapping(payload)
    if payload is None:
        raise ValueError(f"metadado do app ausente no rótulo {METADATA_LABEL}")
    required = {"app", "schema", "version_id", "sha256", "recorded_at", "previous_version_id"}
    if not required.issubset(payload):
        raise ValueError("metadado incompleto: faltam campos obrigatórios")
    if payload["app"] != APP_ID or payload["schema"] != SCHEMA_VERSION:
        raise ValueError("aplicativo ou versão de esquema desconhecida no metadado")
    if not isinstance(payload["sha256"], str) or not re.fullmatch(r"[0-9a-f]{64}", payload["sha256"]):
        raise ValueError("hash SHA-256 inválido no metadado")
    if not isinstance(payload["version_id"], str) or not isinstance(payload["recorded_at"], str):
        raise ValueError("version_id ou recorded_at inválido no metadado")
    previous = payload["previous_version_id"]
    if not isinstance(previous, str):
        raise ValueError("previous_version_id inválido no metadado")
    return {
        "app": APP_ID,
        "schema": SCHEMA_VERSION,
        "version_id": payload["version_id"],
        "sha256": payload["sha256"],
        "recorded_at": payload["recorded_at"],
        "previous_version_id": previous or None,
    }


def compare_ledger_evidence(
    record: Mapping[str, Any],
    local_sha256: str,
    on_chain_metadata: Mapping[str, Any],
) -> dict[str, Any]:
    """Compara arquivo, índice local e evidência já recuperada da blockchain."""
    registry_hash = record.get("sha256")
    if not isinstance(registry_hash, str) or not re.fullmatch(r"[0-9a-f]{64}", registry_hash):
        raise ValueError("hash SHA-256 inválido no registro local")
    if not re.fullmatch(r"[0-9a-f]{64}", local_sha256):
        raise ValueError("hash SHA-256 local inválido")

    file_vs_registry = local_sha256 == registry_hash
    file_vs_chain = local_sha256 == on_chain_metadata.get("sha256")
    metadata_matches_record = all(
        (
            on_chain_metadata.get("version_id") == record.get("version_id"),
            on_chain_metadata.get("sha256") == registry_hash,
            on_chain_metadata.get("recorded_at") == record.get("recorded_at"),
            on_chain_metadata.get("previous_version_id") == record.get("previous_version_id"),
        )
    )
    return {
        "status": "OK" if file_vs_registry and file_vs_chain and metadata_matches_record else "DIVERGENTE",
        "file_vs_registry": "OK" if file_vs_registry else "ALTERADO",
        "file_vs_chain": "OK" if file_vs_chain else "DIVERGENTE",
        "metadata_vs_registry": "OK" if metadata_matches_record else "DIVERGENTE",
        "expected_sha256": registry_hash,
        "local_sha256": local_sha256,
        "on_chain_sha256": on_chain_metadata.get("sha256"),
    }
