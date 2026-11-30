import json
from datetime import datetime
from pathlib import Path

import pytest

from ledger.hashing import sha256_file
from ledger.registry import (
    get_registry_history,
    register_file,
    save_ipfs_metadata_cid,
    save_transaction_id,
    verify_registered_file,
)


def test_register_file_creates_first_version(tmp_path):
    topology = tmp_path / "topologia-v1.json"
    topology.write_text('{"router": "r1"}\n', encoding="utf-8")
    index_path = tmp_path / "data" / "registry.json"

    record = register_file(topology, index_path)

    assert record["file_name"] == "topologia-v1.json"
    assert record["sha256"] == sha256_file(topology)
    assert record["previous_version_id"] is None
    assert len(record["version_id"]) == 36
    assert record["recorded_at"].endswith("Z")
    datetime.fromisoformat(record["recorded_at"].replace("Z", "+00:00"))

    saved = json.loads(index_path.read_text(encoding="utf-8"))
    assert saved == {"schema_version": 1, "versions": [record]}


def test_register_drawio_hashes_exact_original_file_after_validation(tmp_path):
    source = Path(__file__).parents[1] / "DRAWIO" / "v1.drawio"
    index = tmp_path / "registry.json"

    record = register_file(source, index)

    assert record["file_name"] == "v1.drawio"
    assert record["sha256"] == sha256_file(source)
    assert json.loads(index.read_text(encoding="utf-8"))["versions"] == [record]


def test_register_drawio_rejects_invalid_file_without_changing_index(tmp_path):
    source = tmp_path / "invalido.drawio"
    source.write_text("<mxfile><diagram>invalid</diagram></mxfile>", encoding="utf-8")
    index = tmp_path / "registry.json"
    index.write_text('{"schema_version":1,"versions":[]}', encoding="utf-8")

    with pytest.raises(ValueError, match="compactada inválido"):
        register_file(source, index)

    assert json.loads(index.read_text(encoding="utf-8"))["versions"] == []


def test_register_file_links_to_previous_version(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text('{"router": "r1"}\n', encoding="utf-8")
    first = register_file(topology, index_path)

    topology.write_text('{"router": "r1", "firewall": "fw1"}\n', encoding="utf-8")
    second = register_file(topology, index_path)

    assert second["version_id"] != first["version_id"]
    assert second["previous_version_id"] == first["version_id"]
    assert second["sha256"] != first["sha256"]

    saved = json.loads(index_path.read_text(encoding="utf-8"))
    assert [item["version_id"] for item in saved["versions"]] == [
        first["version_id"],
        second["version_id"],
    ]


def test_verify_registered_file_reports_ok_for_unchanged_file(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text('{"router": "r1"}\n', encoding="utf-8")
    record = register_file(topology, index_path)

    result = verify_registered_file(topology, index_path)

    assert result["status"] == "OK"
    assert result["version"]["version_id"] == record["version_id"]
    assert result["expected_sha256"] == result["actual_sha256"]


def test_verify_registered_file_reports_changed_content(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text('{"router": "r1"}\n', encoding="utf-8")
    record = register_file(topology, index_path)
    topology.write_text('{"router": "r1", "firewall": "fw1"}\n', encoding="utf-8")

    result = verify_registered_file(topology, index_path, record["version_id"])

    assert result["status"] == "ALTERADO"
    assert result["expected_sha256"] != result["actual_sha256"]


def test_verify_registered_file_rejects_unknown_version(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text("{}", encoding="utf-8")
    register_file(topology, index_path)

    with pytest.raises(ValueError, match="versão não encontrada"):
        verify_registered_file(topology, index_path, "unknown-version")


def test_save_transaction_id_updates_registered_version(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text("{}", encoding="utf-8")
    record = register_file(topology, index_path)

    updated = save_transaction_id(record["version_id"], "a" * 64, index_path)

    assert updated["tx_id"] == "a" * 64
    saved = json.loads(index_path.read_text(encoding="utf-8"))
    assert saved["versions"][0]["tx_id"] == "a" * 64


def test_save_transaction_id_rejects_malformed_hash(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text("{}", encoding="utf-8")
    record = register_file(topology, index_path)

    with pytest.raises(ValueError, match="64 caracteres hexadecimais"):
        save_transaction_id(record["version_id"], "bad", index_path)


def test_save_ipfs_metadata_cid_updates_registered_version(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text("{}", encoding="utf-8")
    record = register_file(topology, index_path)

    updated = save_ipfs_metadata_cid(record["version_id"], "bafy" + "a" * 40, index_path)

    assert updated["ipfs_metadata_cid"] == "bafy" + "a" * 40
    saved = json.loads(index_path.read_text(encoding="utf-8"))
    assert saved["versions"][0]["ipfs_metadata_cid"] == "bafy" + "a" * 40


def test_save_ipfs_metadata_cid_rejects_malformed_cid(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text("{}", encoding="utf-8")
    record = register_file(topology, index_path)

    with pytest.raises(ValueError, match="CID IPFS inválido"):
        save_ipfs_metadata_cid(record["version_id"], "not-a-cid", index_path)


def test_get_registry_history_keeps_registration_order(tmp_path):
    topology = tmp_path / "topologia.json"
    index_path = tmp_path / "registry.json"
    topology.write_text('{"router": "r1"}\n', encoding="utf-8")
    first = register_file(topology, index_path)
    topology.write_text('{"router": "r1", "firewall": "fw1"}\n', encoding="utf-8")
    second = register_file(topology, index_path)

    history = get_registry_history(index_path)

    assert [item["version_id"] for item in history] == [
        first["version_id"],
        second["version_id"],
    ]
    assert history[1]["previous_version_id"] == history[0]["version_id"]
