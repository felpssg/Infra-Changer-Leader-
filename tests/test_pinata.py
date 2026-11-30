import httpx
import pytest

from ledger.pinata import PIN_JSON_URL, build_public_manifest, pin_json


def test_build_public_manifest_contains_only_public_integrity_fields():
    record = {
        "version_id": "12345678-1234-1234-1234-123456789abc",
        "file_name": "segredo-topologia.json",
        "sha256": "a" * 64,
        "recorded_at": "2026-10-31T12:00:00Z",
        "previous_version_id": None,
        "tx_id": "b" * 64,
        "private_topology": {"devices": ["private-router"]},
    }

    manifest = build_public_manifest(record)

    assert manifest["version_id"] == record["version_id"]
    assert manifest["sha256"] == "a" * 64
    assert "file_name" not in manifest
    assert "tx_id" not in manifest
    assert "private_topology" not in manifest


def test_pin_json_uses_bearer_auth_and_returns_ipfs_cid():
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(
            200,
            json={"IpfsHash": "bafy" + "c" * 40, "PinSize": 321, "Timestamp": "2026-10-31T12:00:00Z"},
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    result = pin_json({"version_id": "12345678"}, "test-jwt", client)

    assert requests[0].url == PIN_JSON_URL
    assert requests[0].headers["Authorization"] == "Bearer test-jwt"
    assert requests[0].read()
    assert result["cid"] == "bafy" + "c" * 40
    assert result["pin_size"] == 321
    assert result["gateway_url"].endswith(result["cid"])
    client.close()


def test_pin_json_does_not_include_pinata_error_body():
    def handler(_request):
        return httpx.Response(401, text="invalid token secret")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(RuntimeError, match="HTTP 401") as error:
        pin_json({"version_id": "12345678"}, "test-jwt", client)

    assert "invalid token secret" not in str(error.value)
    client.close()


