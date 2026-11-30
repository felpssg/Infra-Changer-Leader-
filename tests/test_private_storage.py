import os
import stat

import pytest

from ledger import private_storage
from ledger.registry import register_file


def test_encrypted_storage_round_trip_does_not_store_plaintext(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    initialize = private_storage.initialize_encryption_key
    initialize(env_path)

    source = tmp_path / "topologia.json"
    source.write_text('{"private": "conteudo de teste"}\n', encoding="utf-8")
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    private_dir = tmp_path / "private"

    encrypted_path = private_storage.store_private_file(
        source, record["version_id"], index, private_dir
    )

    assert source.read_bytes() not in encrypted_path.read_bytes()
    assert stat.S_IMODE(encrypted_path.stat().st_mode) == 0o600
    assert stat.S_IMODE(private_dir.stat().st_mode) == 0o700
    assert private_storage.verify_private_file(record["version_id"], index, private_dir)["status"] == "OK"


def test_store_rejects_file_that_differs_from_registered_hash(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    private_storage.initialize_encryption_key(env_path)
    source = tmp_path / "topologia.json"
    source.write_text("original", encoding="utf-8")
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    source.write_text("alterado", encoding="utf-8")

    with pytest.raises(ValueError, match="difere do hash registrado"):
        private_storage.store_private_file(source, record["version_id"], index, tmp_path / "private")


def test_wrong_key_cannot_decrypt_private_file(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    private_storage.initialize_encryption_key(env_path)
    source = tmp_path / "topologia.json"
    source.write_text("conteudo", encoding="utf-8")
    index = tmp_path / "registry.json"
    record = register_file(source, index)
    private_dir = tmp_path / "private"
    private_storage.store_private_file(source, record["version_id"], index, private_dir)

    monkeypatch.setenv(private_storage.KEY_ENV_NAME, private_storage.Fernet.generate_key().decode())
    with pytest.raises(ValueError, match="chave de descriptografia incorreta"):
        private_storage.verify_private_file(record["version_id"], index, private_dir)


def test_init_key_does_not_replace_existing_key(tmp_path, monkeypatch):
    env_path = tmp_path / ".env"
    monkeypatch.setattr(private_storage, "ENV_PATH", env_path)
    monkeypatch.delenv(private_storage.KEY_ENV_NAME, raising=False)
    private_storage.initialize_encryption_key(env_path)
    first_key = os.environ[private_storage.KEY_ENV_NAME]

    private_storage.initialize_encryption_key(env_path)

    assert os.environ[private_storage.KEY_ENV_NAME] == first_key
    assert env_path.read_text(encoding="utf-8").count(private_storage.KEY_ENV_NAME) == 1
