"""Armazenamento local criptografado para arquivos privados de topologia.

O índice e a blockchain continuam contendo apenas evidências públicas. Este
módulo mantém o arquivo da topologia cifrado fora da blockchain.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import tempfile
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv

from ledger.registry import DEFAULT_INDEX_PATH, get_registered_record
from ledger.wallet import ENV_PATH

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PRIVATE_DIR = PROJECT_ROOT / "data" / "private"
KEY_ENV_NAME = "PRIVATE_DATA_KEY"


def initialize_encryption_key(env_path: str | Path = ENV_PATH) -> None:
    """Cria uma chave Fernet no .env sem mostrá-la na saída do terminal."""
    target = Path(env_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    load_dotenv(target, override=False)
    if os.environ.get(KEY_ENV_NAME, "").strip():
        _load_fernet()
        return

    key = Fernet.generate_key().decode("ascii")
    existing = target.read_text(encoding="utf-8") if target.exists() else ""
    separator = "" if not existing or existing.endswith("\n") else "\n"
    with target.open("a", encoding="utf-8") as env_file:
        env_file.write(f"{separator}{KEY_ENV_NAME}={key}\n")
        env_file.flush()
        os.fsync(env_file.fileno())
    target.chmod(0o600)
    os.environ[KEY_ENV_NAME] = key


def _load_fernet() -> Fernet:
    load_dotenv(ENV_PATH, override=False)
    key = os.environ.get(KEY_ENV_NAME, "").strip()
    if not key:
        raise ValueError("chave ausente; execute: python -m ledger.private_storage init-key")
    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        raise ValueError(f"{KEY_ENV_NAME} não contém uma chave Fernet válida") from None


def _validate_version_id(version_id: str) -> None:
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", version_id):
        raise ValueError("version_id inválido; informe o UUID de uma versão registrada")


def _atomic_write(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    path.parent.chmod(0o700)
    temp_name: str | None = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".encrypted-", delete=False) as temp:
            temp_name = temp.name
            os.chmod(temp_name, 0o600)
            temp.write(content)
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp_name, path)
        path.chmod(0o600)
    except OSError:
        if temp_name is not None:
            try:
                os.unlink(temp_name)
            except FileNotFoundError:
                pass
        raise


def store_private_file(
    file_path: str | Path,
    version_id: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    private_dir: str | Path = DEFAULT_PRIVATE_DIR,
) -> Path:
    """Confere o hash registrado e salva o conteúdo cifrado em arquivo separado."""
    plaintext = Path(file_path).read_bytes()
    return store_private_bytes(plaintext, version_id, index_path, private_dir)


def store_private_bytes(
    plaintext: bytes,
    version_id: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    private_dir: str | Path = DEFAULT_PRIVATE_DIR,
) -> Path:
    """Confere e cifra bytes recebidos sem materializá-los em disco primeiro."""
    _validate_version_id(version_id)
    record = get_registered_record(index_path, version_id)
    actual_hash = hashlib.sha256(plaintext).hexdigest()
    if actual_hash != record.get("sha256"):
        raise ValueError("arquivo difere do hash registrado; conteúdo privado não foi salvo")
    ciphertext = _load_fernet().encrypt(plaintext)
    encrypted_path = Path(private_dir) / f"{version_id}.fernet"
    _atomic_write(encrypted_path, ciphertext)
    return encrypted_path


def read_private_file(
    version_id: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    private_dir: str | Path = DEFAULT_PRIVATE_DIR,
) -> bytes:
    """Decifra em memória e devolve bytes apenas se o hash registrado conferir."""
    _validate_version_id(version_id)
    record = get_registered_record(index_path, version_id)
    encrypted_path = Path(private_dir) / f"{version_id}.fernet"
    try:
        plaintext = _load_fernet().decrypt(encrypted_path.read_bytes())
    except InvalidToken:
        raise ValueError("arquivo cifrado inválido ou chave de descriptografia incorreta") from None
    actual_hash = hashlib.sha256(plaintext).hexdigest()
    if actual_hash != record.get("sha256"):
        raise ValueError("conteúdo decifrado não corresponde ao hash registrado")
    return plaintext


def verify_private_file(
    version_id: str,
    index_path: str | Path = DEFAULT_INDEX_PATH,
    private_dir: str | Path = DEFAULT_PRIVATE_DIR,
) -> dict[str, str]:
    """Decifra em memória e confere o conteúdo contra o registro público local."""
    record = get_registered_record(index_path, version_id)
    plaintext = read_private_file(version_id, index_path, private_dir)
    actual_hash = hashlib.sha256(plaintext).hexdigest()
    expected_hash = record.get("sha256")
    return {
        "status": "OK" if actual_hash == expected_hash else "DIVERGENTE",
        "expected_sha256": str(expected_hash),
        "decrypted_sha256": actual_hash,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Armazenamento criptografado de topologias privadas")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("init-key", help="cria PRIVATE_DATA_KEY no .env com permissão restrita")
    for command, description in (
        ("store", "confere e salva uma topologia cifrada"),
        ("verify", "confere a topologia cifrada sem exibir seu conteúdo"),
    ):
        sub = commands.add_parser(command, help=description)
        sub.add_argument("version_id", help="UUID da versão no índice")
        sub.add_argument("--index", type=Path, default=DEFAULT_INDEX_PATH)
        sub.add_argument("--private-dir", type=Path, default=DEFAULT_PRIVATE_DIR)
        if command == "store":
            sub.add_argument("arquivo", type=Path, help="arquivo que corresponde à versão registrada")

    args = parser.parse_args()
    try:
        if args.command == "init-key":
            initialize_encryption_key()
            print("Chave de criptografia configurada no .env (não exibida).")
            print("Mantenha uma cópia de segurança segura: sem essa chave, os arquivos não podem ser recuperados.")
        elif args.command == "store":
            path = store_private_file(args.arquivo, args.version_id, args.index, args.private_dir)
            print(f"Arquivo privado salvo cifrado: {path}")
            print("O conteúdo não foi enviado à blockchain nem exibido no terminal.")
        else:
            result = verify_private_file(args.version_id, args.index, args.private_dir)
            print(f"{result['status']} — conteúdo cifrado decifrado apenas em memória")
            print(f"SHA-256 registrado: {result['expected_sha256']}")
            print(f"SHA-256 recuperado: {result['decrypted_sha256']}")
            if result["status"] != "OK":
                return 1
    except (OSError, ValueError) as error:
        parser.error(str(error))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
