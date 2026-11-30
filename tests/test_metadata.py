import pytest
from types import SimpleNamespace
from pycardano import AlonzoMetadata, AuxiliaryData, Metadata

from ledger.metadata import (
    APP_ID,
    METADATA_LABEL,
    SCHEMA_VERSION,
    build_ledger_metadata,
    parse_ledger_metadata,
    compare_ledger_evidence,
)


@pytest.fixture
def record():
    return {
        "version_id": "da45fc67-401f-4b00-890e-44f2bda6582b",
        "sha256": "1fb955ae33a7485bb999607cc66abde09b6f33e4b93a1816a062c5b252c9da2e",
        "recorded_at": "2026-10-28T01:55:42Z",
        "previous_version_id": None,
    }


def test_build_metadata_contains_only_minimal_public_fields(record):
    metadata = build_ledger_metadata(record)

    assert list(metadata) == [METADATA_LABEL]
    assert metadata[METADATA_LABEL] == {
        "app": APP_ID,
        "schema": SCHEMA_VERSION,
        "version_id": record["version_id"],
        "sha256": record["sha256"],
        "recorded_at": record["recorded_at"],
        "previous_version_id": "",
    }
    assert all(len(value.encode("utf-8")) <= 64 for value in metadata[METADATA_LABEL].values() if isinstance(value, str))


def test_metadata_serializes_with_pycardano(record):
    metadata = build_ledger_metadata(record)
    auxiliary_data = AuxiliaryData(AlonzoMetadata(Metadata(metadata)))

    restored = AuxiliaryData.from_cbor(auxiliary_data.to_cbor())

    assert restored.data.metadata[METADATA_LABEL] == metadata[METADATA_LABEL]


def test_parse_metadata_from_blockfrost_response(record):
    payload = build_ledger_metadata(record)[METADATA_LABEL]
    response = [
        {"label": "674", "json_metadata": {"msg": ["unrelated"]}},
        {"label": str(METADATA_LABEL), "json_metadata": payload},
    ]

    parsed = parse_ledger_metadata(response)

    assert parsed["version_id"] == record["version_id"]
    assert parsed["sha256"] == record["sha256"]
    assert parsed["previous_version_id"] is None


def test_parse_metadata_from_blockfrost_namespace(record):
    payload = build_ledger_metadata(record)[METADATA_LABEL]
    response = [SimpleNamespace(label=METADATA_LABEL, json_metadata=SimpleNamespace(**payload))]

    parsed = parse_ledger_metadata(response)

    assert parsed["version_id"] == record["version_id"]
    assert parsed["sha256"] == record["sha256"]


def test_parse_metadata_from_integer_label_map(record):
    metadata = build_ledger_metadata(record)

    assert parse_ledger_metadata(metadata)["sha256"] == record["sha256"]


def test_build_metadata_rejects_overlong_text(record):
    record["version_id"] = "x" * 65

    with pytest.raises(ValueError, match="64 bytes"):
        build_ledger_metadata(record)


def test_parse_metadata_rejects_invalid_hash(record):
    payload = build_ledger_metadata(record)[METADATA_LABEL]
    payload["sha256"] = "wrong"

    with pytest.raises(ValueError, match="hash SHA-256 inválido"):
        parse_ledger_metadata({METADATA_LABEL: payload})


def test_compare_evidence_reports_consistent_file_and_chain(record):
    metadata = parse_ledger_metadata(build_ledger_metadata(record))

    result = compare_ledger_evidence(record, record["sha256"], metadata)

    assert result["status"] == "OK"
    assert result["file_vs_registry"] == "OK"
    assert result["file_vs_chain"] == "OK"
    assert result["metadata_vs_registry"] == "OK"


def test_compare_evidence_detects_changed_local_file(record):
    metadata = parse_ledger_metadata(build_ledger_metadata(record))
    changed_hash = "0" * 64

    result = compare_ledger_evidence(record, changed_hash, metadata)

    assert result["status"] == "DIVERGENTE"
    assert result["file_vs_registry"] == "ALTERADO"
    assert result["file_vs_chain"] == "DIVERGENTE"
