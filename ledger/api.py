"""API local para montar e verificar transações da Cardano Preview."""

from __future__ import annotations

import argparse
import os
import re

import uvicorn
from blockfrost import ApiUrls, BlockFrostApi
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from ledger.chain import PREVIEW_EXPLORER_TX_URL, _preview_context
from ledger.metadata import build_ledger_metadata, parse_ledger_metadata, METADATA_LABEL
from ledger.wallet import ENV_PATH
from pycardano import (
    Address, AlonzoMetadata, AuxiliaryData, Metadata, Transaction,
    Network, TransactionBuilder, TransactionOutput, TransactionWitnessSet, Value,
)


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


def create_app(
    cors_origins: list[str] | None = None,
) -> FastAPI:
    load_dotenv(ENV_PATH, override=False)
    app = FastAPI(
        title="Infrastructure Change & Topology Ledger API",
        version="2.3.0",
        description="Preparação de transações Cardano Preview e verificação pública de metadados.",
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
    @app.get("/health")
    def health():
        return {"status": "ok", "network": "Cardano Preview"}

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
