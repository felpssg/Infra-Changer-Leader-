import hashlib

import pytest

from ledger.hashing import sha256_file, verify_file


def test_sha256_file_matches_known_digest(tmp_path):
    file_path = tmp_path / "topologia.json"
    content = b'{"router": "r1"}\n'
    file_path.write_bytes(content)

    assert sha256_file(file_path) == hashlib.sha256(content).hexdigest()


def test_sha256_file_reads_in_multiple_chunks(tmp_path):
    file_path = tmp_path / "large.bin"
    content = b"abc" * 10
    file_path.write_bytes(content)

    assert sha256_file(file_path, chunk_size=4) == hashlib.sha256(content).hexdigest()


def test_verify_file_reports_matching_hash(tmp_path):
    file_path = tmp_path / "topologia.json"
    file_path.write_text('{"router": "r1"}\n', encoding="utf-8")
    expected = sha256_file(file_path).upper()

    assert verify_file(file_path, expected) is True


def test_verify_file_reports_changed_content(tmp_path):
    file_path = tmp_path / "topologia.json"
    file_path.write_text('{"router": "r1"}\n', encoding="utf-8")
    expected = sha256_file(file_path)
    file_path.write_text('{"router": "r1", "firewall": "fw1"}\n', encoding="utf-8")

    assert verify_file(file_path, expected) is False


def test_rejects_invalid_expected_hash(tmp_path):
    file_path = tmp_path / "topologia.json"
    file_path.write_text("{}", encoding="utf-8")

    with pytest.raises(ValueError, match="64 caracteres hexadecimais"):
        verify_file(file_path, "not-a-hash")
