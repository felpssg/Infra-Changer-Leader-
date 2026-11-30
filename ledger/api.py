"""API local para autenticação de carteira e consulta privada de versões."""

from __future__ import annotations

import argparse
import binascii
import base64
import hashlib
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated

import uvicorn
from blockfrost import ApiUrls, BlockFrostApi
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from ledger import private_storage
from ledger.auth import AccessDenied, AuthManager, AuthenticationError, normalize_cardano_address
from ledger.chain import PREVIEW_EXPLORER_TX_URL, verify_registered_record_on_chain, _preview_context
from ledger.metadata import build_ledger_metadata, parse_ledger_metadata, METADATA_LABEL
from ledger.private_storage import (
    DEFAULT_PRIVATE_DIR,
    read_private_file,
    store_private_bytes,
)
from ledger.topology import TopologyImportError, parse_topology_file
from ledger.registry import (
    DEFAULT_INDEX_PATH,
    get_registered_record,
    get_registry_history,
    register_bytes,
)
from ledger.wallet import ENV_PATH
from pycardano import (
    Address, AlonzoMetadata, AuxiliaryData, Metadata, Transaction,
    Network, TransactionBuilder, TransactionOutput, TransactionWitnessSet, Value,
)


class ChallengeRequest(BaseModel):
    address: str = Field(min_length=20, max_length=120)


class VerifyRequest(BaseModel):
    challenge_id: str = Field(min_length=20, max_length=100)
    address: str = Field(min_length=20, max_length=120)
    signature: str = Field(min_length=2, max_length=8192)
    key: str = Field(min_length=2, max_length=8192)


class VersionChallengeRequest(BaseModel):
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    version: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,39}$")
    file_name: str = Field(min_length=1, max_length=255)
    page: str = Field(default="", max_length=200)


class WalletVersionUpload(BaseModel):
    file_name: str = Field(min_length=1, max_length=255)
    content_base64: str = Field(min_length=4, max_length=14_000_000)
    version: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,39}$")
    page: str = Field(default="", max_length=200)
    challenge_id: str = Field(min_length=20, max_length=100)
    signature: str = Field(min_length=2, max_length=8192)
    key: str = Field(min_length=2, max_length=8192)


class ChainPrepareRequest(BaseModel):
    address: str = Field(min_length=20, max_length=120, pattern=r"^(?:[0-9a-f]{2})+$")
    version_id: str = Field(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9._-]+$")
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    recorded_at: str = Field(min_length=20, max_length=32)
    previous_version_id: str | None = Field(default=None, max_length=80)


class ChainAssembleRequest(BaseModel):
    address: str = Field(min_length=20, max_length=120, pattern=r"^(?:[0-9a-f]{2})+$")
    transaction_cbor: str = Field(min_length=10, max_length=200_000, pattern=r"^(?:[0-9a-fA-F]{2})+$")
    witness_set_cbor: str = Field(min_length=2, max_length=100_000, pattern=r"^(?:[0-9a-fA-F]{2})+$")


def _csv_env(name: str) -> set[str]:
    return {value.strip() for value in os.environ.get(name, "").split(",") if value.strip()}


def create_app(
    authorized_addresses: set[str] | None = None,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    private_dir: str | Path = DEFAULT_PRIVATE_DIR,
    cors_origins: list[str] | None = None,
    wallet_data_dir: str | Path | None = None,
) -> FastAPI:
    load_dotenv(ENV_PATH, override=False)
    allowlist = authorized_addresses if authorized_addresses is not None else _csv_env(
        "AUTHORIZED_WALLET_ADDRESSES"
    )
    manager = AuthManager(allowlist, allow_unlisted=authorized_addresses is None)
    wallet_root = Path(wallet_data_dir) if wallet_data_dir is not None else Path(__file__).resolve().parent.parent / "data" / "wallets"
    app = FastAPI(
        title="Infrastructure Change & Topology Ledger API",
        version="2.3.0",
        description="Autenticação CIP-8/CIP-30, acesso a arquivos privados e importação de topologias Draw.io.",
    )
    origins = cors_origins if cors_origins is not None else [
        item.strip()
        for item in os.environ.get(
            "CORS_ORIGINS", "http://localhost:3000,http://localhost:5173"
        ).split(",")
        if item.strip()
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.state.auth_manager = manager

    def current_session(authorization: Annotated[str | None, Header()] = None):
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="token Bearer obrigatório")
        token = authorization.removeprefix("Bearer ").strip()
        if not token:
            raise HTTPException(status_code=401, detail="token Bearer obrigatório")
        try:
            return manager.get_session(token)
        except AccessDenied as error:
            raise HTTPException(status_code=401, detail=str(error)) from None

    def wallet_paths(session) -> tuple[Path, Path]:
        _, address_bytes = normalize_cardano_address(session.address)
        wallet_id = hashlib.sha256(address_bytes).hexdigest()
        root = wallet_root / wallet_id
        root.mkdir(parents=True, exist_ok=True, mode=0o700)
        root.chmod(0o700)
        return root / "registry.json", root / "private"

    def wallet_records(session) -> list[dict]:
        index_path, _ = wallet_paths(session)
        try:
            return get_registry_history(index_path)
        except (OSError, ValueError) as error:
            raise HTTPException(status_code=500, detail="histórico da carteira indisponível") from error

    def frontend_topology(parsed: dict, file_name: str, version: str) -> dict:
        nodes = []
        for device in parsed.get("devices", parsed.get("nodes", [])):
            if not isinstance(device, dict):
                continue
            raw_type = str(device.get("type", "other"))
            node_type = raw_type if raw_type in {"router", "switch", "firewall", "server", "access_point", "cloud", "other"} else "other"
            node = {
                "id": device.get("id"),
                "name": device.get("name") or device.get("label") or device.get("id"),
                "type": node_type,
            }
            for key in ("description", "shape", "x", "y"):
                if key in device:
                    node[key] = device[key]
            nodes.append(node)
        links = []
        for position, link in enumerate(parsed.get("links", []), start=1):
            if isinstance(link, dict):
                links.append({"id": link.get("id") or link.get("drawio_id") or f"link-{position}", "source": link.get("source"), "target": link.get("target"), **({"label": link["label"]} if link.get("label") else {})})
        return {"name": parsed.get("name") or file_name, "version": version, "nodes": nodes, "links": links}

    @app.get("/health")
    def health():
        return {"status": "ok", "network": "Cardano Preview", "authorized_wallets": len(allowlist)}

    @app.post("/chain/transactions/prepare")
    def prepare_chain_transaction(request: ChainPrepareRequest):
        """Build an unsigned Preview transaction; the wallet controls signing/submission."""
        try:
            address = Address.from_primitive(bytes.fromhex(request.address))
            if address.network != Network.TESTNET:
                raise ValueError("endereço fora da Cardano Preview")
            record = {
                "version_id": request.version_id,
                "sha256": request.sha256,
                "recorded_at": request.recorded_at,
                "previous_version_id": request.previous_version_id,
            }
            metadata = Metadata(build_ledger_metadata(record))
            auxiliary_data = AuxiliaryData(AlonzoMetadata(metadata=metadata))
            context = _preview_context()
            builder = TransactionBuilder(context, auxiliary_data=auxiliary_data)
            builder.add_input_address(address)
            # A normal payment returns 2 tADA to the submitting wallet; the fee is
            # shown to the user by the wallet before the user approves the tx.
            builder.add_output(TransactionOutput(address, Value(2_000_000)))
            body = builder.build(change_address=address)
            transaction = Transaction(body, TransactionWitnessSet(), True, auxiliary_data)
            return {
                "network": "preview",
                "transaction_cbor": transaction.to_cbor().hex(),
                "transaction_id": transaction.id.payload.hex(),
                "fee_lovelace": body.fee,
                "metadata_label": METADATA_LABEL,
            }
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        except Exception as error:
            status = getattr(error, "status_code", None)
            if status in (400, 403, 404):
                raise HTTPException(status_code=422, detail="não foi possível montar a transação; confira a rede e o saldo Preview") from None
            raise HTTPException(status_code=503, detail=f"Blockfrost Preview indisponível ({type(error).__name__})") from None

    @app.post("/chain/transactions/assemble")
    def assemble_chain_transaction(request: ChainAssembleRequest):
        """Combine the wallet-returned CIP-30 witness set with the unsigned tx."""
        try:
            expected = Address.from_primitive(bytes.fromhex(request.address))
            unsigned = Transaction.from_cbor(bytes.fromhex(request.transaction_cbor))
            witnesses = TransactionWitnessSet.from_cbor(bytes.fromhex(request.witness_set_cbor))
            candidates = list(witnesses.vkey_witnesses or [])
            expected_payment = getattr(expected.payment_part, "payload", b"")
            if not candidates or not any(
                witness.vkey.hash().payload == expected_payment for witness in candidates
            ):
                raise ValueError("a carteira não retornou uma assinatura correspondente ao endereço conectado")
            signed = Transaction(
                unsigned.transaction_body,
                witnesses,
                unsigned.valid,
                unsigned.auxiliary_data,
            )
            return {
                "transaction_cbor": signed.to_cbor().hex(),
                "transaction_id": signed.id.payload.hex(),
            }
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        except Exception:
            raise HTTPException(status_code=422, detail="transação ou assinatura CIP-30 inválida") from None

    @app.get("/chain/transactions/{tx_id}")
    def public_chain_transaction(tx_id: str):
        """Verify a transaction and its public ICTL metadata through Preview indexer."""
        if not re.fullmatch(r"[0-9a-f]{64}", tx_id):
            raise HTTPException(status_code=422, detail="Tx ID inválido")
        project_id = os.environ.get("BLOCKFROST_PROJECT_ID", "").strip()
        if not project_id:
            raise HTTPException(status_code=503, detail="BLOCKFROST_PROJECT_ID não configurado")
        try:
            api = BlockFrostApi(project_id=project_id, base_url=ApiUrls.preview.value)
            transaction = api.transaction(tx_id)
            rows = api.transaction_metadata(tx_id)
            metadata = parse_ledger_metadata(rows)
            actual_id = getattr(transaction, "hash", tx_id)
            if actual_id != tx_id:
                raise ValueError("Tx ID não corresponde à resposta da rede")
            return {
                "network": "preview",
                "confirmed": bool(getattr(transaction, "block", None)),
                "tx_id": tx_id,
                "block": getattr(transaction, "block", None),
                "metadata": metadata,
                "explorer_url": f"{PREVIEW_EXPLORER_TX_URL}{tx_id}",
            }
        except ValueError as error:
            if "metadado do app ausente" in str(error):
                raise HTTPException(status_code=404, detail="transação ainda não indexada com o metadado ICTL") from None
            raise HTTPException(status_code=422, detail=str(error)) from None
        except Exception as error:
            status = getattr(error, "status_code", None)
            if status == 404:
                raise HTTPException(status_code=404, detail="transação ainda não indexada na Cardano Preview") from None
            raise HTTPException(status_code=503, detail=f"não foi possível verificar na Preview ({type(error).__name__})") from None

    @app.get("/public/versions")
    def public_versions():
        try:
            records = get_registry_history(index_path)
        except (OSError, ValueError) as error:
            raise HTTPException(status_code=500, detail="índice público indisponível") from error
        versions = []
        for record in records:
            tx_id = record.get("tx_id")
            ipfs_cid = record.get("ipfs_metadata_cid")
            versions.append({
                "version_id": record.get("version_id"),
                "sha256": record.get("sha256"),
                "recorded_at": record.get("recorded_at"),
                "previous_version_id": record.get("previous_version_id"),
                "tx_id": tx_id,
                "publication_status": "tx_id_registrado" if tx_id else "pendente",
                "explorer_url": f"{PREVIEW_EXPLORER_TX_URL}{tx_id}" if tx_id else None,
                "ipfs_metadata_cid": ipfs_cid,
                "ipfs_metadata_url": (
                    f"https://gateway.pinata.cloud/ipfs/{ipfs_cid}"
                    if isinstance(ipfs_cid, str) and ipfs_cid
                    else None
                ),
            })
        return {"network": "Cardano Preview", "versions": versions}

    @app.get("/public/versions/{version_id}/evidence")
    def public_evidence(version_id: str):
        try:
            record = get_registered_record(index_path, version_id)
            evidence = dict(verify_registered_record_on_chain(record))
            evidence["checked_at"] = (
                datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
            )
            return evidence
        except ValueError as error:
            message = str(error)
            if "Tx ID" in message:
                status = 409
            elif "não encontrada no índice" in message or "não há versões registradas" in message:
                status = 404
            else:
                status = 502
            raise HTTPException(status_code=status, detail=message) from None
        except (OSError, RuntimeError) as error:
            raise HTTPException(status_code=503, detail=str(error)) from None

    @app.post("/auth/challenge")
    def issue_challenge(request: ChallengeRequest):
        try:
            challenge_id, payload, expires_at = manager.issue_challenge(request.address)
            canonical_address, raw_address = normalize_cardano_address(request.address)
        except AccessDenied as error:
            raise HTTPException(status_code=403, detail=str(error)) from None
        except AuthenticationError as error:
            raise HTTPException(status_code=400, detail=str(error)) from None
        return {
            "challenge_id": challenge_id,
            "payload": payload.hex(),
            "address": canonical_address,
            "signing_address": raw_address.hex(),
            "expires_at": expires_at,
            "encoding": "hex-utf8",
        }

    @app.post("/auth/verify")
    def verify_signature(request: VerifyRequest):
        try:
            token, expires_at = manager.verify_challenge(
                request.challenge_id,
                request.address,
                request.signature,
                request.key,
            )
        except AccessDenied as error:
            raise HTTPException(status_code=403, detail=str(error)) from None
        except AuthenticationError as error:
            raise HTTPException(status_code=401, detail=str(error)) from None
        return {"access_token": token, "token_type": "bearer", "expires_at": expires_at}

    @app.get("/auth/me")
    def who_am_i(session=Depends(current_session)):
        return {"address": session.address, "expires_at": session.expires_at, "scope": "wallet:read wallet:write"}

    @app.get("/wallet/versions")
    def get_wallet_versions(session=Depends(current_session)):
        records = wallet_records(session)
        index_path, private_dir = wallet_paths(session)
        versions = []
        for record in records:
            try:
                content = read_private_file(record["version_id"], index_path, private_dir)
                parsed = parse_topology_file(record["file_name"], content, record.get("page_id"))
            except (OSError, ValueError, TopologyImportError) as error:
                raise HTTPException(status_code=422, detail="uma topologia cifrada não pôde ser lida") from error
            version_label = record.get("version") or f"v{len(versions) + 1}.0"
            versions.append({
                "version_id": record["version_id"],
                "file_name": record["file_name"],
                "version": version_label,
                "source_format": "drawio" if record["file_name"].casefold().endswith(".drawio") else "json",
                "page_id": record.get("page_id"),
                "page_name": parsed.get("name"),
                "sha256": record["sha256"],
                "recorded_at": record["recorded_at"],
                "previous_version_id": record.get("previous_version_id"),
                "attested_address": record.get("attested_address"),
                "topology": frontend_topology(parsed, record["file_name"], version_label),
            })
        return {"wallet": session.address, "versions": versions}

    @app.post("/wallet/version-challenge")
    def issue_wallet_version_challenge(request: VersionChallengeRequest, session=Depends(current_session)):
        if Path(request.file_name).name != request.file_name or Path(request.file_name).suffix.casefold() not in {".drawio", ".json"}:
            raise HTTPException(status_code=422, detail="use um nome de arquivo .drawio ou .json")
        records = wallet_records(session)
        if any(item.get("version") == request.version for item in records):
            raise HTTPException(status_code=409, detail="identificador de versão já utilizado por esta carteira")
        previous = records[-1]["version_id"] if records else None
        try:
            challenge_id, payload, expires_at = manager.issue_version_challenge(
                session.address, request.sha256, previous, request.version, request.file_name, request.page
            )
        except AuthenticationError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        return {
            "challenge_id": challenge_id,
            "payload": payload.hex(),
            "previous_version_id": previous,
            "expires_at": expires_at,
            "encoding": "hex-utf8",
        }

    @app.post("/wallet/versions")
    def create_wallet_version(request: WalletVersionUpload, session=Depends(current_session)):
        if Path(request.file_name).name != request.file_name or Path(request.file_name).suffix.casefold() not in {".drawio", ".json"}:
            raise HTTPException(status_code=422, detail="use um arquivo .drawio ou .json sem caminho de pasta")
        try:
            content = base64.b64decode(request.content_base64, validate=True)
        except (ValueError, binascii.Error):
            raise HTTPException(status_code=422, detail="conteúdo Base64 inválido") from None
        if not content or len(content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="arquivo vazio ou maior que 10 MiB")
        digest = hashlib.sha256(content).hexdigest()
        index_path, private_dir = wallet_paths(session)
        records = wallet_records(session)
        expected_previous = records[-1]["version_id"] if records else None
        try:
            payload = manager.verify_version_challenge(
                request.challenge_id, session.address, request.signature, request.key
            )
        except AuthenticationError as error:
            raise HTTPException(status_code=401, detail=str(error)) from None
        try:
            signed_fields = dict(line.split("=", 1) for line in payload.decode("utf-8").splitlines()[1:])
        except (UnicodeDecodeError, ValueError):
            raise HTTPException(status_code=401, detail="assinatura não contém um desafio reconhecido") from None
        if (
            signed_fields.get("sha256") != digest
            or signed_fields.get("previous") != (expected_previous or "genesis")
            or signed_fields.get("version") != request.version
            or signed_fields.get("file_name") != request.file_name
            or signed_fields.get("page", "") != request.page
        ):
            raise HTTPException(status_code=409, detail="arquivo, versão ou histórico mudou após a assinatura; assine novamente")
        try:
            parsed = parse_topology_file(request.file_name, content, request.page or None)
            if any(item.get("version") == request.version for item in records):
                raise HTTPException(status_code=409, detail="identificador de versão já utilizado por esta carteira")
            private_storage._load_fernet()
            record = register_bytes(
                request.file_name,
                content,
                index_path,
                {
                    "version": request.version,
                    "page_id": request.page or None,
                    "attested_address": session.address,
                    "signature": request.signature,
                    "key": request.key,
                    "signed_payload": payload.hex(),
                },
            )
            store_private_bytes(content, record["version_id"], index_path, private_dir)
        except TopologyImportError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        except (OSError, ValueError) as error:
            raise HTTPException(status_code=503, detail=str(error)) from None
        return {
            "version_id": record["version_id"],
            "file_name": record["file_name"],
            "version": record["version"],
            "sha256": record["sha256"],
            "recorded_at": record["recorded_at"],
            "previous_version_id": record["previous_version_id"],
            "attested_address": session.address,
            "topology": frontend_topology(parsed, request.file_name, request.version),
        }

    @app.get("/private/versions/{version_id}")
    def get_private_version(version_id: str, session=Depends(current_session)):
        if session.address not in allowlist:
            raise HTTPException(status_code=403, detail="carteira fora da allowlist do arquivo legado")
        try:
            content = read_private_file(version_id, index_path, private_dir)
            record = get_registered_record(index_path, version_id)
        except FileNotFoundError:
            raise HTTPException(status_code=404, detail="versão privada não encontrada") from None
        except (OSError, ValueError) as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        media_type = "application/xml" if str(record.get("file_name", "")).casefold().endswith(".drawio") else "application/json"
        return Response(content=content, media_type=media_type, headers={
            "Cache-Control": "no-store",
            "X-Authenticated-Wallet": session.address,
        })

    @app.get("/private/versions/{version_id}/topology")
    def get_private_topology(
        version_id: str,
        page: str | None = Query(default=None, max_length=200),
        session=Depends(current_session),
    ):
        if session.address not in allowlist:
            raise HTTPException(status_code=403, detail="carteira fora da allowlist do arquivo legado")
        try:
            content = read_private_file(version_id, index_path, private_dir)
            record = get_registered_record(index_path, version_id)
            return parse_topology_file(str(record.get("file_name", "")), content, page)
        except FileNotFoundError:
            raise HTTPException(status_code=404, detail="versão privada não encontrada") from None
        except TopologyImportError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        except (OSError, ValueError) as error:
            raise HTTPException(status_code=422, detail=str(error)) from None

    return app


app = create_app()


def main() -> int:
    parser = argparse.ArgumentParser(description="Executar a API local do ledger na Preview")
    parser.add_argument("--host", default="127.0.0.1", help="padrão seguro: apenas acesso local")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if args.host not in {"127.0.0.1", "localhost", "::1"}:
        parser.error("por segurança, esta PoC só aceita bind local; use HTTPS/reverse proxy antes de expor")
    uvicorn.run("ledger.api:app", host=args.host, port=args.port, workers=1, access_log=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
