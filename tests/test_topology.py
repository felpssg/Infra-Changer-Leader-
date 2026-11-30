import base64
import zlib

import pytest

from ledger.topology import TopologyImportError, parse_drawio, parse_topology_file


def test_imports_project_drawio_sample_into_devices_and_links():
    from pathlib import Path

    sample = Path(__file__).parents[1] / "DRAWIO" / "v1.drawio"
    topology = parse_drawio(sample.read_bytes())

    assert topology["source_format"] == "drawio"
    assert topology["name"] == "Página-1"
    assert len(topology["devices"]) == 11
    assert len(topology["links"]) == 11
    assert {device["type"] for device in topology["devices"]} == {
        "computer", "switch", "firewall", "cloud", "network_device"
    }
    known_ids = {device["id"] for device in topology["devices"]}
    assert all(link["source"] in known_ids and link["target"] in known_ids for link in topology["links"])


def test_imports_wrapped_labels_and_selects_page_by_name_or_id():
    wrapped = b'''<mxfile><diagram id="page-a" name="Rede"><mxGraphModel><root>
    <mxCell id="0"/><mxCell id="1" parent="0"/>
    <object id="router" label="Roteador Principal"><mxCell style="shape=mxgraph.cisco.networking.router;" vertex="1" parent="1"><mxGeometry x="10" y="20" width="80" height="60" as="geometry"/></mxCell></object>
    <object id="server" label="Servidor"><mxCell style="shape=mxgraph.cisco.servers.server;" vertex="1" parent="1"/></object>
    <mxCell id="edge" value="LAN" edge="1" parent="1" source="router" target="server"/>
    </root></mxGraphModel></diagram><diagram id="page-b" name="Vazia"><mxGraphModel><root>
    <mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="pc" value="PC-1" vertex="1" parent="1"/>
    </root></mxGraphModel></diagram></mxfile>'''

    first = parse_drawio(wrapped)
    second = parse_drawio(wrapped, page="page-b")

    assert first["name"] == "Rede"
    assert first["devices"][0]["id"] == "roteador-principal"
    assert first["devices"][0]["type"] == "router"
    assert first["devices"][0]["source_id"] == "router"
    assert first["links"][0]["source"] == "roteador-principal"
    assert first["links"][0]["target"] == "servidor"
    assert first["links"][0]["label"] == "LAN"
    assert first["links"][0]["drawio_id"] == "edge"
    assert first["links"][0]["source_cell_id"] == "router"
    assert second["name"] == "Vazia"
    assert second["devices"][0]["type"] == "computer"


def test_imports_compressed_drawio_page():
    graph = b'''<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="router" value="Router A" style="shape=router;" vertex="1" parent="1"/>
    </root></mxGraphModel>'''
    compressor = zlib.compressobj(wbits=-zlib.MAX_WBITS)
    compressed = compressor.compress(graph) + compressor.flush()
    encoded = base64.b64encode(compressed).decode("ascii")
    content = f'<mxfile compressed="true"><diagram name="compactada">{encoded}</diagram></mxfile>'.encode()

    topology = parse_drawio(content)

    assert topology["name"] == "compactada"
    assert topology["devices"][0]["id"] == "router-a"
    assert topology["devices"][0]["type"] == "router"


def test_drawio_source_identity_is_stable_when_label_changes():
    def document(label):
        return f'''<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
        <mxCell id="node-a" value="{label}" style="shape=router;" vertex="1" parent="1"/>
        <mxCell id="node-b" value="Switch" style="shape=switch;" vertex="1" parent="1"/>
        <mxCell id="edge-a" edge="1" source="node-a" target="node-b" parent="1"/>
        </root></mxGraphModel>'''.encode()

    before = parse_drawio(document("Router A"))
    after = parse_drawio(document("Router Core"))

    before_router = next(device for device in before["devices"] if device["source_id"] == "node-a")
    after_router = next(device for device in after["devices"] if device["source_id"] == "node-a")
    assert before_router["id"] != after_router["id"]
    assert before_router["source_id"] == after_router["source_id"]
    assert before["links"][0]["drawio_id"] == after["links"][0]["drawio_id"] == "edge-a"


def test_json_import_is_validated_and_keeps_original_fields():
    content = b'{"name":"lab","devices":[{"id":"r1","type":"router"}],"links":[]}'

    topology = parse_topology_file("lab.json", content)

    assert topology == {"name": "lab", "devices": [{"id": "r1", "type": "router"}], "links": []}


@pytest.mark.parametrize(
    "content, message",
    [
        (b"<mxfile><diagram>not-base64</diagram></mxfile>", "compactada inválido"),
        (b"<!DOCTYPE mxfile [<!ENTITY x 'boom'>]><mxfile/>", "DTD/ENTITY"),
        (b"<mxGraphModel><root><mxCell id='0'/><mxCell id='1' parent='0'/><mxCell id='e' edge='1' source='missing' target='missing'/></root></mxGraphModel>", "não é dispositivo"),
    ],
)
def test_rejects_invalid_drawio_inputs(content, message):
    with pytest.raises(TopologyImportError, match=message):
        parse_drawio(content)


def test_rejects_json_links_to_missing_devices():
    content = b'{"devices":[{"id":"router-1","type":"router"}],"links":[{"source":"router-1","target":"missing"}]}'

    with pytest.raises(TopologyImportError, match="dispositivo inexistente"):
        parse_topology_file("broken.json", content)
