"""CIP-8/CIP-30 authentication and short-lived in-memory sessions."""

from __future__ import annotations

import hashlib
import re
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Any

import cbor2
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from pycardano import Address, VerificationKeyHash

CHALLENGE_TTL_SECONDS = 300
SESSION_TTL_SECONDS = 900
MAX_COSE_HEX_LENGTH = 8192


class AuthenticationError(ValueError):
    """Challenge or signed wallet message could not be authenticated."""


class AccessDenied(PermissionError):
    """Wallet is not present in the configured read allowlist."""


@dataclass(frozen=True)
class Challenge:
    address: str
    payload: bytes
    expires_at: int


@dataclass(frozen=True)
class Session:
    address: str
    expires_at: int


def normalize_cardano_address(value: str) -> tuple[str, bytes]:
    """Normaliza endereço Bech32 ou bytes hexadecimais da API CIP-30."""
    try:
        if value and len(value) % 2 == 0 and all(char in "0123456789abcdefABCDEF" for char in value):
            address = Address.from_primitive(bytes.fromhex(value))
        else:
            address = Address.from_primitive(value)
    except Exception:
        raise AuthenticationError("endereço Cardano inválido") from None
    bech32 = str(address)
    if not bech32.startswith(("addr_test1", "stake_test1")):
        raise AuthenticationError("esta PoC aceita apenas endereços Cardano testnet")
    return bech32, address.to_primitive()


def _decode_hex(value: str, field_name: str) -> bytes:
    if not value or len(value) > MAX_COSE_HEX_LENGTH or len(value) % 2:
        raise AuthenticationError(f"campo {field_name} vazio ou maior que o limite permitido")
    try:
        return bytes.fromhex(value)
    except ValueError:
        raise AuthenticationError(f"campo {field_name} deve ser hexadecimal") from None


def verify_cip8_signature(
    address_text: str,
    payload: bytes,
    signature_hex: str,
    key_hex: str,
) -> bool:
    """Valida assinatura CIP-8, mensagem, endereço protegido e credencial da chave.

    A implementação aceita endereços Shelley testnet (Preview/Preprod usam o
    mesmo HRP) e assinaturas Ed25519 com payload anexado ou detached.
    """
    try:
        _, address_bytes = normalize_cardano_address(address_text)
        address = Address.from_primitive(address_bytes)
    except Exception:
        return False

    try:
        signed = cbor2.loads(_decode_hex(signature_hex, "signature"))
        cose_key = cbor2.loads(_decode_hex(key_hex, "key"))
        if isinstance(signed, cbor2.CBORTag):
            if signed.tag != 18:
                return False
            signed = signed.value
    except (AuthenticationError, cbor2.CBORDecodeError, ValueError, TypeError):
        return False

    if not isinstance(signed, list) or len(signed) != 4:
        return False
    protected_bytes, unprotected, signed_payload, signature = signed
    if not isinstance(protected_bytes, bytes) or not isinstance(unprotected, dict):
        return False
    if not isinstance(signature, bytes) or len(signature) != 64:
        return False
    try:
        protected = cbor2.loads(protected_bytes) if protected_bytes else {}
    except (cbor2.CBORDecodeError, ValueError, TypeError):
        return False
    if not isinstance(protected, dict) or set(protected).intersection(unprotected):
        return False
    if protected.get(1) != -8:  # COSE alg: EdDSA
        return False
    if protected.get("address") != address.to_primitive():
        return False

    if not isinstance(cose_key, dict):
        return False
    if (
        cose_key.get(1) != 1  # COSE kty: OKP
        or cose_key.get(3) != -8  # EdDSA
        or cose_key.get(-1) != 6  # Ed25519 curve
        or any(label in cose_key for label in (-4, -5, -6))
    ):
        return False
    public_key = cose_key.get(-2)
    if not isinstance(public_key, bytes) or len(public_key) != 32:
        return False

    # A signature alone is insufficient: bind the COSE key to the payment or
    # staking verification-key credential inside the supplied Cardano address.
    key_hash = hashlib.blake2b(public_key, digest_size=28).digest()
    address_credentials = (
        part.payload
        for part in (address.payment_part, address.staking_part)
        if isinstance(part, VerificationKeyHash)
    )
    if key_hash not in address_credentials:
        return False

    hashed = unprotected.get("hashed")
    if not isinstance(hashed, bool):
        return False
    expected_signed_payload = (
        hashlib.blake2b(payload, digest_size=28).digest() if hashed else payload
    )
    if signed_payload is not None and signed_payload != expected_signed_payload:
        return False

    sig_structure = cbor2.dumps(
        ["Signature1", protected_bytes, b"", expected_signed_payload]
    )
    try:
        Ed25519PublicKey.from_public_bytes(public_key).verify(signature, sig_structure)
    except (InvalidSignature, ValueError):
        return False
    return True


class AuthManager:
    """Keeps one-use challenges and bearer sessions in process memory."""

    def __init__(
        self,
        authorized_addresses: set[str] | frozenset[str],
        challenge_ttl: int = CHALLENGE_TTL_SECONDS,
        session_ttl: int = SESSION_TTL_SECONDS,
        allow_unlisted: bool = False,
    ) -> None:
        normalized_addresses: set[str] = set()
        for address in authorized_addresses:
            _, raw_address = normalize_cardano_address(address)
            normalized_addresses.add(raw_address.hex())
        self.authorized_addresses = frozenset(normalized_addresses)
        self.allow_unlisted = allow_unlisted
        self.challenge_ttl = challenge_ttl
        self.session_ttl = session_ttl
        self._challenges: dict[str, Challenge] = {}
        self._sessions: dict[str, Session] = {}
        self._lock = threading.Lock()

    def _purge_expired(self, now: int) -> None:
        self._challenges = {
            key: value for key, value in self._challenges.items() if value.expires_at > now
        }
        self._sessions = {
            key: value for key, value in self._sessions.items() if value.expires_at > now
        }

    def issue_challenge(self, address: str) -> tuple[str, bytes, int]:
        canonical_address, raw_address = normalize_cardano_address(address)
        if not self.allow_unlisted and raw_address.hex() not in self.authorized_addresses:
            raise AccessDenied("carteira não autorizada")

        now = int(time.time())
        challenge_id = secrets.token_urlsafe(32)
        expires_at = now + self.challenge_ttl
        payload = (
            "ICTL-LOGIN-V1\n"
            f"challenge={challenge_id}\n"
            f"address={canonical_address}\n"
            f"expires={expires_at}"
        ).encode("utf-8")
        with self._lock:
            self._purge_expired(now)
            self._challenges[challenge_id] = Challenge(canonical_address, payload, expires_at)
        return challenge_id, payload, expires_at

    def issue_version_challenge(
        self,
        address: str,
        sha256: str,
        previous_version_id: str | None,
        version: str,
        file_name: str,
        page: str,
    ) -> tuple[str, bytes, int]:
        """Cria desafio CIP-8 que vincula a carteira ao hash e à versão anterior."""
        canonical_address, _ = normalize_cardano_address(address)
        if not re.fullmatch(r"[0-9a-f]{64}", sha256):
            raise AuthenticationError("SHA-256 inválido")
        if any("\n" in value or "\r" in value for value in (version, file_name, page)):
            raise AuthenticationError("versão, nome do arquivo e página não podem conter quebras de linha")
        now = int(time.time())
        challenge_id = secrets.token_urlsafe(32)
        expires_at = now + self.challenge_ttl
        payload = (
            "ICTL-TOPOLOGY-V1\n"
            f"challenge={challenge_id}\n"
            f"address={canonical_address}\n"
            f"sha256={sha256}\n"
            f"previous={previous_version_id or 'genesis'}\n"
            f"version={version}\n"
            f"file_name={file_name}\n"
            f"page={page}\n"
            f"expires={expires_at}"
        ).encode("utf-8")
        with self._lock:
            self._purge_expired(now)
            self._challenges[challenge_id] = Challenge(canonical_address, payload, expires_at)
        return challenge_id, payload, expires_at

    def verify_version_challenge(
        self,
        challenge_id: str,
        address: str,
        signature_hex: str,
        key_hex: str,
    ) -> bytes:
        """Consome um desafio de versão após validar sua assinatura CIP-8."""
        now = int(time.time())
        try:
            canonical_address, _ = normalize_cardano_address(address)
        except AuthenticationError:
            raise AuthenticationError("endereço da carteira inválido") from None
        with self._lock:
            self._purge_expired(now)
            challenge = self._challenges.pop(challenge_id, None)
        if challenge is None or challenge.address != canonical_address:
            raise AuthenticationError("desafio de versão inexistente, expirado ou já utilizado")
        if not verify_cip8_signature(canonical_address, challenge.payload, signature_hex, key_hex):
            raise AuthenticationError("assinatura da versão inválida")
        return challenge.payload

    def verify_challenge(
        self,
        challenge_id: str,
        address: str,
        signature_hex: str,
        key_hex: str,
    ) -> tuple[str, int]:
        now = int(time.time())
        try:
            canonical_address, raw_address = normalize_cardano_address(address)
        except AuthenticationError:
            raise AuthenticationError("endereço Cardano inválido") from None
        with self._lock:
            self._purge_expired(now)
            challenge = self._challenges.pop(challenge_id, None)
        if challenge is None or challenge.expires_at <= now or challenge.address != canonical_address:
            raise AuthenticationError("desafio inexistente, expirado ou já utilizado")
        if not self.allow_unlisted and raw_address.hex() not in self.authorized_addresses:
            raise AccessDenied("carteira não autorizada")
        if not verify_cip8_signature(canonical_address, challenge.payload, signature_hex, key_hex):
            raise AuthenticationError("assinatura CIP-8 inválida para este desafio/endereço")

        token = secrets.token_urlsafe(32)
        expires_at = now + self.session_ttl
        with self._lock:
            self._purge_expired(now)
            self._sessions[token] = Session(canonical_address, expires_at)
        return token, expires_at

    def get_session(self, token: str) -> Session:
        now = int(time.time())
        with self._lock:
            self._purge_expired(now)
            session = self._sessions.get(token)
        if session is None:
            raise AccessDenied("sessão ausente, expirada ou carteira sem permissão")
        try:
            _, raw_address = normalize_cardano_address(session.address)
        except AuthenticationError:
            raise AccessDenied("sessão ausente, expirada ou carteira sem permissão") from None
        if not self.allow_unlisted and raw_address.hex() not in self.authorized_addresses:
            raise AccessDenied("sessão ausente, expirada ou carteira sem permissão")
        return session

