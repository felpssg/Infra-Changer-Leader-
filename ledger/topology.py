"""Importação e validação de topologias Draw.io para o modelo interno."""

from __future__ import annotations

import argparse
import base64
import binascii
import html
import json
import re
import unicodedata
import zlib
from pathlib import Path
from typing import Any
from urllib.parse import unquote
from xml.etree import ElementTree as ET

MAX_DRAWIO_BYTES = 10 * 1024 * 1024
MAX_EXPANDED_BYTES = 25 * 1024 * 1024


class TopologyImportError(ValueError):
    """Arquivo não pode ser convertido ou não descreve uma topologia válida."""


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _text_label(value: str) -> str:
    value = re.sub(r"<br\s*/?>", " ", value, flags=re.IGNORECASE)
    value = re.sub(r"<[^>]*>", " ", value)
    value = html.unescape(value)
    return " ".join(value.split()).strip()


def _slug(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", ascii_value.lower()).strip("-")


def _device_type(label: str, style: str) -> tuple[str, str]:
    candidates = (
        ("firewall", "firewall"),
        ("router", "router"),
        ("roteador", "router"),
        ("switch", "switch"),
        ("comutador", "switch"),
        ("server", "server"),
        ("servidor", "server"),
        ("database", "database"),
        ("datacenter", "datacenter"),
        ("cloud", "cloud"),
        ("nuvem", "cloud"),
        ("wireless", "access_point"),
        ("access point", "access_point"),
        ("access_point", "access_point"),
        ("laptop", "computer"),
        ("computer", "computer"),
        ("computador", "computer"),
        ("pc", "computer"),
        ("workstation", "computer"),
        ("printer", "printer"),
        ("impressora", "printer"),
    )
    lowered = label.casefold()
    for word, kind in candidates:
        if re.search(rf"(?<![a-z0-9]){re.escape(word)}(?![a-z0-9])", lowered):
            return kind, label

    shape = " ".join(re.findall(r"shape=([^;]+)", style, flags=re.IGNORECASE)).casefold()
    shape_rules = (
        ("firewall", "firewall"),
        ("router", "router"),
        ("switch", "switch"),
        ("cloud", "cloud"),
        ("server", "server"),
        ("database", "database"),
        ("wireless", "access_point"),
        ("access_point", "access_point"),
        ("pc", "computer"),
        ("computer", "computer"),
        ("printer", "printer"),
    )
    for fragment, kind in shape_rules:
        if fragment in shape:
            return kind, label
    return "network_device", label


def _decode_diagram(diagram: ET.Element) -> ET.Element:
    graph = next((child for child in diagram if _local_name(child.tag) == "mxGraphModel"), None)
    if graph is not None:
        return graph
    payload = (diagram.text or "").strip()
    if not payload:
        raise TopologyImportError("a página Draw.io está vazia")
    try:
        compressed = base64.b64decode(payload, validate=True)
        inflater = zlib.decompressobj(-zlib.MAX_WBITS)
        xml_bytes = inflater.decompress(compressed, MAX_EXPANDED_BYTES + 1)
        if len(xml_bytes) > MAX_EXPANDED_BYTES or inflater.unconsumed_tail:
            raise TopologyImportError("a página Draw.io excede o limite de expansão")
        if not inflater.eof:
            raise TopologyImportError("página Draw.io compactada incompleta")
    except (binascii.Error, zlib.error) as error:
        raise TopologyImportError("formato da página Draw.io compactada inválido") from error
    if len(xml_bytes) > MAX_EXPANDED_BYTES:
        raise TopologyImportError("a página Draw.io excede o limite de expansão")
    try:
        return ET.fromstring(unquote(xml_bytes.decode("utf-8")))
    except (UnicodeDecodeError, ET.ParseError) as error:
        raise TopologyImportError("não foi possível decodificar o XML da página Draw.io") from error


def _validate_topology(topology: dict[str, Any]) -> dict[str, Any]:
    devices = topology.get("devices")
    links = topology.get("links")
    if not isinstance(devices, list) or not devices:
        raise TopologyImportError("a topologia precisa conter pelo menos um dispositivo")
    if not isinstance(links, list):
        raise TopologyImportError("a topologia precisa conter uma lista de conexões")
    ids: set[str] = set()
    for device in devices:
        if not isinstance(device, dict) or not isinstance(device.get("id"), str) or not device["id"]:
            raise TopologyImportError("cada dispositivo precisa de um identificador textual")
        if device["id"] in ids:
            raise TopologyImportError(f"identificador de dispositivo duplicado: {device['id']}")
        ids.add(device["id"])
        if not isinstance(device.get("type"), str) or not device["type"]:
            raise TopologyImportError(f"tipo de dispositivo ausente: {device['id']}")
    for position, link in enumerate(links, start=1):
        if not isinstance(link, dict):
            raise TopologyImportError(f"conexão {position} precisa ser um objeto")
        source, target = link.get("source"), link.get("target")
        if not isinstance(source, str) or not isinstance(target, str) or source not in ids or target not in ids:
            raise TopologyImportError(f"conexão {position} aponta para dispositivo inexistente")
    return topology


def parse_drawio(content: bytes, page: str | None = None) -> dict[str, Any]:
    """Converte uma página Draw.io XML (aberta ou compactada) em topologia JSON."""
    if not content or len(content) > MAX_DRAWIO_BYTES:
        raise TopologyImportError("arquivo Draw.io vazio ou maior que 10 MiB")
    if b"<!DOCTYPE" in content.upper() or b"<!ENTITY" in content.upper():
        raise TopologyImportError("declarações DTD/ENTITY não são aceitas")
    if b"\x00" in content:
        raise TopologyImportError("o XML Draw.io deve estar codificado em UTF-8")
    try:
        root = ET.fromstring(content)
    except ET.ParseError as error:
        raise TopologyImportError("arquivo Draw.io não contém XML válido") from error

    root_name = _local_name(root.tag)
    if root_name == "mxfile":
        diagrams = [child for child in root if _local_name(child.tag) == "diagram"]
        if not diagrams:
            raise TopologyImportError("arquivo Draw.io não contém páginas")
        if page:
            diagram = next(
                (item for item in diagrams if item.get("id") == page or item.get("name") == page),
                None,
            )
            if diagram is None:
                raise TopologyImportError(f"página Draw.io não encontrada: {page}")
        else:
            diagram = diagrams[0]
        model = _decode_diagram(diagram)
        page_name = diagram.get("name") or diagram.get("id") or "Página 1"
        page_id = diagram.get("id") or page_name
        pages = [
            {"id": item.get("id") or item.get("name") or f"Página {position}",
             "name": item.get("name") or item.get("id") or f"Página {position}"}
            for position, item in enumerate(diagrams, start=1)
        ]
    elif root_name == "mxGraphModel":
        model = root
        page_name = "Página 1"
        page_id = page_name
        pages = [{"id": page_id, "name": page_name}]
    else:
        raise TopologyImportError("raiz XML não é mxfile nem mxGraphModel do Draw.io")

    root_cells = next((child for child in model if _local_name(child.tag) == "root"), None)
    if root_cells is None:
        raise TopologyImportError("modelo Draw.io não possui mxGraphModel/root")
    parents = {child: parent for parent in root_cells.iter() for child in parent}
    vertices: list[tuple[ET.Element, str, str, str, str, ET.Element | None]] = []
    edges: list[tuple[str, str, str, str]] = []
    cell_to_device: dict[str, str] = {}
    used_ids: set[str] = set()
    type_counts: dict[str, int] = {}

    for cell in root_cells.iter():
        if _local_name(cell.tag) != "mxCell":
            continue
        wrapper = parents.get(cell)
        wrapped = wrapper is not None and _local_name(wrapper.tag) in {"object", "UserObject"}
        cell_id = (wrapper.get("id") if wrapped else None) or cell.get("id")
        if not cell_id:
            continue
        if cell.get("edge") == "1":
            source, target = cell.get("source"), cell.get("target")
            if source and target:
                label = _text_label((wrapper.get("label", "") if wrapped else cell.get("value", "")) or "")
                edges.append((cell_id, source, target, label))
            continue
        if cell.get("vertex") != "1" or cell.get("visible") == "0":
            continue
        style = cell.get("style", "")
        if "shape=group" in style or "swimlane" in style:
            continue
        value = (wrapper.get("label", "") if wrapped else cell.get("value", "")) or ""
        label = _text_label(value)
        kind, label = _device_type(label, style)
        base_id = _slug(label) if label else ""
        if not base_id:
            type_counts[kind] = type_counts.get(kind, 0) + 1
            base_id = f"{kind}-{type_counts[kind]}"
        device_id = base_id
        suffix = 2
        while device_id in used_ids:
            device_id = f"{base_id}-{suffix}"
            suffix += 1
        used_ids.add(device_id)
        cell_to_device[cell_id] = device_id
        geometry = next((child for child in cell if _local_name(child.tag) == "mxGeometry"), None)
        vertices.append((cell, cell_id, device_id, kind, label, geometry))

    devices: list[dict[str, Any]] = []
    for cell, cell_id, device_id, kind, label, geometry in vertices:
        device: dict[str, Any] = {"id": device_id, "type": kind}
        device["source_id"] = cell_id
        if label:
            device["label"] = label
        style = cell.get("style", "")
        shape = next(iter(re.findall(r"shape=([^;]+)", style)), "")
        if shape:
            device["shape"] = shape
        if geometry is not None:
            for key in ("x", "y", "width", "height"):
                value = geometry.get(key)
                if value is not None:
                    try:
                        device[key] = float(value)
                    except ValueError:
                        pass
        devices.append(device)

    links = []
    for edge_id, source, target, label in edges:
        if source not in cell_to_device or target not in cell_to_device:
            raise TopologyImportError("uma conexão referencia um elemento que não é dispositivo")
        link: dict[str, str] = {
            "source": cell_to_device[source],
            "target": cell_to_device[target],
            "drawio_id": edge_id,
            "source_cell_id": source,
            "target_cell_id": target,
        }
        if label:
            link["label"] = label
        links.append(link)

    return _validate_topology({
        "name": page_name,
        "page_id": page_id,
        "pages": pages,
        "source_format": "drawio",
        "devices": devices,
        "links": links,
    })


def parse_topology_file(file_name: str, content: bytes, page: str | None = None) -> dict[str, Any]:
    """Abre Draw.io ou JSON sem alterar os bytes usados pelo SHA-256 do ledger."""
    suffix = Path(file_name).suffix.casefold()
    if suffix == ".drawio":
        return parse_drawio(content, page)
    if suffix != ".json":
        raise TopologyImportError("formato não suportado; use um arquivo .drawio ou .json")
    try:
        topology = json.loads(content)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise TopologyImportError("arquivo JSON da topologia inválido") from error
    if not isinstance(topology, dict):
        raise TopologyImportError("a raiz JSON da topologia precisa ser um objeto")
    # Aceita o JSON normalizado exportado pela dashboard, além do esquema
    # legado que usa `devices`, para o arquivo baixado poder ser reimportado.
    if "devices" not in topology and isinstance(topology.get("nodes"), list):
        topology = {
            **topology,
            "devices": [
                {
                    **node,
                    "label": node.get("label") or node.get("name") or node.get("id"),
                }
                for node in topology["nodes"]
                if isinstance(node, dict)
            ],
        }
    return _validate_topology(topology)


def main() -> int:
    parser = argparse.ArgumentParser(description="Validar e importar topologia Draw.io")
    parser.add_argument("arquivo", type=Path, help="arquivo .drawio ou .json")
    parser.add_argument("--page", help="nome ou ID da página Draw.io (padrão: primeira página)")
    args = parser.parse_args()
    try:
        result = parse_topology_file(args.arquivo.name, args.arquivo.read_bytes(), args.page)
    except (OSError, TopologyImportError) as error:
        parser.error(str(error))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
