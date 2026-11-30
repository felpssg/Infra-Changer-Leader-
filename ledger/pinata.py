"""Publicação de manifesto mínimo de uma versão no IPFS via Pinata."""

from __future__ import annotations

import argparse
import os
import re
from typing import Any

import httpx
from dotenv import load_dotenv

from ledger.registry import (
    DEFAULT_INDEX_PATH,
    get_registered_record,
    save_ipfs_metadata_cid,
)
from ledger.wallet import ENV_PATH

PIN_JSON_URL = "https://api.pinata.cloud/pinning/pinJSONToIPFS"
IPFS_GATEWAY_URL = "https://gateway.pinata.cloud/ipfs/"


def build_public_manifest(record: dict[str, Any]) -> dict[str, Any]:
    """Constrói JSON público; nunca inclui nome de arquivo ou topologia privada."""
    version_id = record.get("version_id")
    digest = record.get("sha256")
    recorded_at = record.get("recorded_at")
    previous = record.get("previous_version_id")
    if not isinstance(version_id, str) or not isinstance(recorded_at, str):
        raise ValueError("registro precisa conter version_id e recorded_at textuais")
    if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
        raise ValueError("registro precisa conter SHA-256 válido")
    if previous is not None and not isinstance(previous, str):
        raise ValueError("previous_version_id deve ser texto ou nulo")
    return {
        "app": "ictl",
        "schema": 1,
        "name": f"Infrastructure Change Ledger — {version_id}",
        "description": (
            "Manifesto público de integridade de uma versão de topologia. "
            "Não contém a configuração privada nem comprova sua correção."
        ),
        "network": "Cardano Preview",
        "version_id": version_id,
        "sha256": digest,
        "recorded_at": recorded_at,
        "previous_version_id": previous,
    }


def pin_json(
    content: dict[str, Any],
    jwt: str,
    client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Envia JSON público ao Pinata e devolve somente os dados do CID."""
    token = jwt.strip()
    if not token:
        raise ValueError("PINATA_JWT não configurado")
    payload = {
        "pinataContent": content,
        "pinataMetadata": {"name": f"ictl-{content['version_id']}.json"},
        "pinataOptions": {"cidVersion": 1},
    }
    owns_client = client is None
    http = client or httpx.Client(timeout=30.0)
    try:
        response = http.post(
            PIN_JSON_URL,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json=payload,
        )
        if response.is_error:
            raise RuntimeError(f"Pinata rejeitou o upload (HTTP {response.status_code})")
        try:
            result = response.json()
        except ValueError:
            raise RuntimeError("Pinata retornou uma resposta JSON inválida") from None
        cid = result.get("IpfsHash") if isinstance(result, dict) else None
        pin_size = result.get("PinSize") if isinstance(result, dict) else None
        if not isinstance(cid, str) or not re.fullmatch(r"[A-Za-z0-9]{20,120}", cid):
            raise RuntimeError("Pinata não retornou um CID IPFS válido")
        return {"cid": cid, "pin_size": pin_size, "gateway_url": f"{IPFS_GATEWAY_URL}{cid}"}
    except httpx.HTTPError as error:
        # Evita incluir detalhes da requisição/headers na mensagem de erro.
        raise RuntimeError(f"falha de comunicação com Pinata ({type(error).__name__})") from None
    finally:
        if owns_client:
            http.close()


def pin_version(
    version_id: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Fixa o manifesto de uma versão no Pinata e registra o CID localmente."""
    load_dotenv(ENV_PATH, override=False)
    jwt = os.environ.get("PINATA_JWT", "").strip()
    if not jwt:
        raise ValueError(f"PINATA_JWT não configurado em {ENV_PATH}")
    record = get_registered_record(index_path, version_id)
    if record.get("ipfs_metadata_cid"):
        raise ValueError("esta versão já possui manifesto IPFS; upload duplicado cancelado")
    manifest = build_public_manifest(record)
    uploaded = pin_json(manifest, jwt, client)
    updated = save_ipfs_metadata_cid(version_id, uploaded["cid"], index_path)
    return {
        "version_id": version_id,
        "cid": uploaded["cid"],
        "gateway_url": uploaded["gateway_url"],
        "pin_size": uploaded["pin_size"],
        "manifest": manifest,
        "record": updated,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Publicar manifesto público no IPFS via Pinata")
    parser.add_argument("version_id", help="UUID da versão já registrada localmente")
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX_PATH)
    args = parser.parse_args()
    try:
        result = pin_version(args.version_id, args.index)
    except (OSError, RuntimeError, ValueError) as error:
        parser.error(str(error))
    print(f"Manifesto fixado no IPFS: {result['cid']}")
    print(f"Gateway: {result['gateway_url']}")
    print("O CID foi salvo no índice local; o arquivo Draw.io não foi enviado.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
