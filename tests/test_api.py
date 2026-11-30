import asyncio
import hashlib
from datetime import datetime
from pathlib import Path

import cbor2
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import httpx
from pycardano import Address, Network, Transaction, TransactionBody, VerificationKeyHash

from ledger import private_storage
from ledger import api as api_module
from ledger.api import create_app
from ledger.registry import (
    register_file,
    save_ipfs_metadata_cid,
    save_transaction_id,
)


def make_signed_challenge(private_key, public_key, address, payload):
    protected = cbor2.dumps({1: -8, "address": address.to_primitive()})
    unprotected = {"hashed": False}
    signature_structure = cbor2.dumps(["Signature1", protected, b"", payload])
    signature = private_key.sign(signature_structure)
    key = cbor2.dumps({1: 1, 3: -8, -1: 6, -2: public_key})
    signed = cbor2.dumps([protected, unprotected, payload, signature])
    return {"signature": signed.hex(), "key": key.hex()}


def test_wallet_authentication_gates_private_version_and_challenge_is_one_use(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    private_storage.initialize_encryption_key(env_path)

    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
    payment_hash = hashlib.blake2b(public_key, digest_size=28).digest()
    address = Address(
        payment_part=VerificationKeyHash(payment_hash),
        network=Network.TESTNET,
    )
    address_text = str(address)

    source = tmp_path / "private-topology.json"
    original = b'{"network":"restricted"}\n'
    source.write_bytes(original)
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    private_dir = tmp_path / "private"
    private_storage.store_private_file(source, record["version_id"], index, private_dir)
    app = create_app(
            authorized_addresses={address_text},
            index_path=index,
            private_dir=private_dir,
        )

    unauthorized = Address(
        payment_part=VerificationKeyHash(hashlib.blake2b(b"another", digest_size=28).digest()),
        network=Network.TESTNET,
    )
    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            assert (await client.post("/auth/challenge", json={"address": str(unauthorized)})).status_code == 403
            assert (await client.get(f"/private/versions/{record['version_id']}")).status_code == 401

            address_hex = address.to_primitive().hex()
            challenge_response = await client.post("/auth/challenge", json={"address": address_hex})
            assert challenge_response.status_code == 200
            challenge = challenge_response.json()
            assert challenge["address"] == address_text
            assert challenge["signing_address"] == address.to_primitive().hex()
            signature = make_signed_challenge(
                private_key,
                public_key,
                address,
                bytes.fromhex(challenge["payload"]),
            )
            login = await client.post(
                "/auth/verify",
                json={"challenge_id": challenge["challenge_id"], "address": address_hex, **signature},
            )
            assert login.status_code == 200
            token = login.json()["access_token"]

            private_response = await client.get(
                f"/private/versions/{record['version_id']}",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert private_response.status_code == 200
            assert private_response.content == original
            assert private_response.headers["cache-control"] == "no-store"
            me = await client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
            assert me.json()["address"] == address_text

            replay = await client.post(
                "/auth/verify",
                json={"challenge_id": challenge["challenge_id"], "address": address_hex, **signature},
            )
            assert replay.status_code == 401

    asyncio.run(scenario())


def test_private_drawio_is_hashable_and_normalized_only_after_wallet_auth(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    private_storage.initialize_encryption_key(env_path)

    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
    address = Address(
        payment_part=VerificationKeyHash(hashlib.blake2b(public_key, digest_size=28).digest()),
        network=Network.TESTNET,
    )
    source_bytes = (Path(__file__).parents[1] / "DRAWIO" / "v1.drawio").read_bytes()
    source = tmp_path / "v1.drawio"
    source.write_bytes(source_bytes)
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    private_dir = tmp_path / "private"
    private_storage.store_private_file(source, record["version_id"], index, private_dir)
    app = create_app(
        authorized_addresses={str(address)},
        index_path=index,
        private_dir=private_dir,
    )

    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            route = f"/private/versions/{record['version_id']}/topology"
            assert (await client.get(route)).status_code == 401

            challenge = (await client.post(
                "/auth/challenge", json={"address": address.to_primitive().hex()}
            )).json()
            signature = make_signed_challenge(
                private_key,
                public_key,
                address,
                bytes.fromhex(challenge["payload"]),
            )
            login = await client.post(
                "/auth/verify",
                json={"challenge_id": challenge["challenge_id"], "address": address.to_primitive().hex(), **signature},
            )
            token = login.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            raw = await client.get(f"/private/versions/{record['version_id']}", headers=headers)
            normalized = await client.get(route, headers=headers)
            assert raw.status_code == normalized.status_code == 200
            assert raw.content == source_bytes
            assert raw.headers["content-type"].startswith("application/xml")
            topology = normalized.json()
            assert topology["source_format"] == "drawio"
            assert len(topology["devices"]) == 11
        assert len(topology["links"]) == 11

    asyncio.run(scenario())


def test_invalid_signature_does_not_create_session(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    private_storage.initialize_encryption_key(env_path)
    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
    address = Address(
        payment_part=VerificationKeyHash(hashlib.blake2b(public_key, digest_size=28).digest()),
        network=Network.TESTNET,
    )
    app = create_app(authorized_addresses={str(address)})

    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            challenge = (await client.post("/auth/challenge", json={"address": str(address)})).json()
            signature = make_signed_challenge(
                private_key,
                public_key,
                address,
                b"not the server challenge",
            )
            response = await client.post(
                "/auth/verify",
                json={"challenge_id": challenge["challenge_id"], "address": str(address), **signature},
            )
            assert response.status_code == 401

    asyncio.run(scenario())


def test_public_history_exposes_chain_fields_without_private_file_details(tmp_path, monkeypatch):
    source = tmp_path / "sensitive-topology-name.json"
    source.write_text('{"sensitive":"topology content"}\n', encoding="utf-8")
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    tx_id = "a" * 64
    save_transaction_id(record["version_id"], tx_id, index)
    cid = "bafy" + "c" * 40
    save_ipfs_metadata_cid(record["version_id"], cid, index)
    app = create_app(authorized_addresses=set(), index_path=index)

    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/public/versions")
            assert response.status_code == 200
            body = response.json()
            assert body["network"] == "Cardano Preview"
            version = body["versions"][0]
            assert version["version_id"] == record["version_id"]
            assert version["sha256"] == record["sha256"]
            assert version["tx_id"] == tx_id
            assert version["publication_status"] == "tx_id_registrado"
            assert version["ipfs_metadata_cid"] == cid
            assert version["ipfs_metadata_url"] == f"https://gateway.pinata.cloud/ipfs/{cid}"
            assert "file_name" not in version
            assert "sensitive-topology-name.json" not in response.text
            assert "topology content" not in response.text

    asyncio.run(scenario())


def test_public_chain_evidence_route_uses_blockfrost_result(tmp_path, monkeypatch):
    source = tmp_path / "topology.json"
    source.write_text("{}\n", encoding="utf-8")
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    tx_id = "b" * 64
    save_transaction_id(record["version_id"], tx_id, index)
    expected = {
        "status": "OK",
        "version_id": record["version_id"],
        "tx_id": tx_id,
        "tx_id_matches": True,
        "block": "preview-block",
        "registered_sha256": record["sha256"],
        "on_chain_sha256": record["sha256"],
        "explorer_url": f"https://preview.cardanoscan.io/transaction/{tx_id}",
    }
    monkeypatch.setattr(api_module, "verify_registered_record_on_chain", lambda _record: expected)
    app = create_app(authorized_addresses=set(), index_path=index)

    async def scenario():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get(f"/public/versions/{record['version_id']}/evidence")
            assert response.status_code == 200
            body = response.json()
            assert {key: value for key, value in body.items() if key != "checked_at"} == expected
            datetime.fromisoformat(body["checked_at"].replace("Z", "+00:00"))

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
    app = create_app(authorized_addresses=set())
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
