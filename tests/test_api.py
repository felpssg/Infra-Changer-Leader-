import asyncio
import hashlib

import httpx
from pycardano import Address, Network, Transaction, TransactionBody, VerificationKeyHash

from ledger import api as api_module
from ledger.api import create_app


def test_health_reports_preview_network():
    app = create_app()
    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/health")
            assert response.status_code == 200
            assert response.json() == {"status": "ok", "network": "Cardano Preview"}

    asyncio.run(scenario())


def test_preview_prepare_builds_unsigned_wallet_transaction_and_assemble_requires_wallet_witness(monkeypatch):
    address = Address(
        payment_part=VerificationKeyHash(hashlib.blake2b(b"wallet", digest_size=28).digest()),
        network=Network.TESTNET,
    )

    class FakeBuilder:
        def __init__(self, context, auxiliary_data):
            self.auxiliary_data = auxiliary_data
            self.outputs = []

        def add_input_address(self, _address):
            pass

        def add_output(self, output):
            self.outputs.append(output)

        def build(self, change_address):
            assert str(change_address).startswith("addr_test1")
            return TransactionBody(
                inputs=[],
                outputs=self.outputs,
                fee=180_000,
                auxiliary_data_hash=self.auxiliary_data.hash(),
            )

    monkeypatch.setattr(api_module, "_preview_context", lambda: object())
    monkeypatch.setattr(api_module, "TransactionBuilder", FakeBuilder)
    app = create_app()
    request_data = {
        "address": address.to_primitive().hex(),
        "version_id": "ver-12345678",
        "sha256": "a" * 64,
        "recorded_at": "2026-11-23T22:00:00Z",
        "previous_version_id": None,
    }

    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.post("/chain/transactions/prepare", json=request_data)
            assert response.status_code == 200, response.text
            body = response.json()
            transaction = Transaction.from_cbor(bytes.fromhex(body["transaction_cbor"]))
            assert body["network"] == "preview"
            assert body["fee_lovelace"] == 180_000
            assert body["metadata_label"] == 2222
            assert body["transaction_id"] == transaction.id.payload.hex()
            assert transaction.transaction_witness_set.vkey_witnesses is None
            assert transaction.auxiliary_data is not None

            rejected = await client.post(
                "/chain/transactions/assemble",
                json={
                    "address": address.to_primitive().hex(),
                    "transaction_cbor": body["transaction_cbor"],
                    "witness_set_cbor": "a0",
                },
            )
            assert rejected.status_code == 422
            assert "assinatura" in rejected.json()["detail"]

    asyncio.run(scenario())
