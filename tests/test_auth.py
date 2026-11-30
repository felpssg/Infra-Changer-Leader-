import hashlib

import cbor2
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from pycardano import Address, Network, VerificationKeyHash

from ledger.auth import verify_cip8_signature


def make_wallet():
    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
    key_hash = hashlib.blake2b(public_key, digest_size=28).digest()
    address = Address(
        payment_part=VerificationKeyHash(key_hash),
        network=Network.TESTNET,
    )
    return private_key, public_key, address


def sign_payload(private_key, public_key, address, payload, hashed=False):
    protected = cbor2.dumps({1: -8, "address": address.to_primitive()})
    unprotected = {"hashed": hashed}
    signed_payload = hashlib.blake2b(payload, digest_size=28).digest() if hashed else payload
    sig_structure = cbor2.dumps(["Signature1", protected, b"", signed_payload])
    signature = private_key.sign(sig_structure)
    cose_key = cbor2.dumps({1: 1, 3: -8, -1: 6, -2: public_key})
    cose_sign1 = cbor2.dumps([protected, unprotected, signed_payload, signature])
    return cose_sign1.hex(), cose_key.hex()


def test_cip8_signature_checks_payload_and_address_key_binding():
    private_key, public_key, address = make_wallet()
    payload = b"ICTL-LOGIN-V1\nchallenge=one-use"
    signature, key = sign_payload(private_key, public_key, address, payload)

    assert verify_cip8_signature(str(address), payload, signature, key)
    assert not verify_cip8_signature(str(address), payload + b"-changed", signature, key)


def test_cip8_signature_supports_cip8_hashed_payload_flag():
    private_key, public_key, address = make_wallet()
    payload = b"ICTL-LOGIN-V1\nchallenge=hashed"
    signature, key = sign_payload(private_key, public_key, address, payload, hashed=True)

    assert verify_cip8_signature(str(address), payload, signature, key)


def test_cip8_signature_rejects_key_not_in_address():
    private_key, public_key, address = make_wallet()
    other_key = Ed25519PrivateKey.generate()
    other_public = other_key.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw
    )
    payload = b"ICTL-LOGIN-V1\nchallenge=wrong-key"
    signature, cose_key = sign_payload(private_key, other_public, address, payload)

    assert not verify_cip8_signature(str(address), payload, signature, cose_key)

