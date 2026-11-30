import { Inflate } from "fflate";
import { parseTopology } from "./topology";
import type { DeviceType, TopologyDocument, TopologyLink, TopologyNode, TopologyVersion } from "./types";

export interface ImportPage {
  id: string;
  name: string;
  doc?: TopologyDocument;
  error?: string;
}

export interface ImportedTopology {
  content: string;
  originalBase64: string;
  sourceFormat: "json" | "drawio";
  pages: ImportPage[];
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

export function originalBytes(v: TopologyVersion): Uint8Array<ArrayBuffer> {
  return v.originalBase64 ? base64ToBytes(v.originalBase64) : new TextEncoder().encode(v.content);
}

function xml(text: string): XMLDocument {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("Declarações DTD/ENTITY não são aceitas.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("XML Draw.io inválido.");
  return doc;
}

function decodePage(value: string): XMLDocument {
  const trimmed = value.trim();
  if (trimmed.startsWith("<")) return xml(trimmed);
  const compressed = base64ToBytes(trimmed.replace(/\s/g, ""));
  const chunks: Uint8Array[] = [];
  let size = 0;
  const inflater = new Inflate((chunk) => {
    size += chunk.length;
    if (size > 8_000_000) throw new Error("Página descompactada acima de 8 MB.");
    chunks.push(chunk);
  });
  for (let i = 0; i < compressed.length; i += 1024) inflater.push(compressed.subarray(i, i + 1024), i + 1024 >= compressed.length);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return xml(decodeURIComponent(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
}

function label(value: string): string {
  // Never render source HTML; convert rich labels to plain text only.
  const parsed = new DOMParser().parseFromString(value.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(div|p)>/gi, "\n"), "text/html");
  return (parsed.body.textContent ?? "").trim();
}

function deviceType(style: string): DeviceType {
  const s = style.toLowerCase();
  if (/firewall|\basa\b|security_appliance/.test(s)) return "firewall";
  if (/access_point|wireless|wifi|\bwap\b/.test(s)) return "access_point";
  if (/router|routing/.test(s)) return "router";
  if (/switch/.test(s)) return "switch";
  if (/server|workstation|host|rack/.test(s)) return "server";
  if (/cloud/.test(s)) return "cloud";
  return "other";
}

function modelToTopology(model: Element, name: string): TopologyDocument {
  const cells = Array.from(model.querySelectorAll("mxCell"));
  const byId = new Map<string, Element>();
  for (const cell of cells) {
    const id = cell.getAttribute("id") || (cell.parentElement?.tagName !== "root" ? cell.parentElement?.getAttribute("id") : null);
    if (!id) throw new Error("mxCell sem ID estável.");
    if (byId.has(id)) throw new Error(`mxCell duplicado: ${id}.`);
    byId.set(id, cell);
  }
  const idOf = (cell: Element) => cell.getAttribute("id") || cell.parentElement?.getAttribute("id") || "";
  const valueOf = (cell: Element) => label(cell.getAttribute("value") || cell.parentElement?.getAttribute("label") || "");
  const geometryOf = (cell: Element) => Array.from(cell.children).find((el) => el.tagName === "mxGeometry");
  const coord = (el: Element | undefined, key: string) => {
    const n = Number(el?.getAttribute(key) ?? 0);
    if (!Number.isFinite(n)) throw new Error("Posição inválida no Draw.io.");
    return n;
  };
  const position = (cell: Element, seen = new Set<string>()): { x: number; y: number } => {
    const id = idOf(cell);
    if (seen.has(id)) throw new Error("Hierarquia circular de mxCell.");
    seen.add(id);
    const g = geometryOf(cell);
    const parent = byId.get(cell.getAttribute("parent") ?? "");
    const origin = parent?.getAttribute("vertex") === "1" ? position(parent, seen) : { x: 0, y: 0 };
    if (g?.getAttribute("relative") === "1" && parent) {
      const pg = geometryOf(parent);
      return { x: origin.x + coord(g, "x") * coord(pg, "width"), y: origin.y + coord(g, "y") * coord(pg, "height") };
    }
    return { x: origin.x + coord(g, "x"), y: origin.y + coord(g, "y") };
  };
  const nodes: TopologyNode[] = cells.filter((c) => c.getAttribute("vertex") === "1" && byId.get(c.getAttribute("parent") ?? "")?.getAttribute("edge") !== "1").map((cell) => {
    const style = cell.getAttribute("style") ?? "";
    const shape = style.match(/(?:^|;)shape=([^;]+)/)?.[1] ?? (style.includes("ellipse") ? "ellipse" : "rectangle");
    return { id: idOf(cell), name: valueOf(cell) || idOf(cell), type: deviceType(style), shape, ...position(cell) };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const endpoint = (id: string): string => {
    const visited = new Set<string>();
    while (!ids.has(id)) {
      if (visited.has(id)) break;
      visited.add(id);
      const cell = byId.get(id);
      if (!cell) break;
      id = cell.getAttribute("parent") ?? "";
    }
    if (!ids.has(id)) throw new Error("Conector sem equipamento de origem/destino. Vincule as duas pontas no diagrams.net.");
    return id;
  };
  const links: TopologyLink[] = cells.filter((c) => c.getAttribute("edge") === "1").map((cell) => {
    const id = idOf(cell);
    const childLabels = cells.filter((c) => c.getAttribute("parent") === id && c.getAttribute("vertex") === "1").map(valueOf).filter(Boolean);
    const points = Array.from(geometryOf(cell)?.querySelectorAll("Array[as='points'] > mxPoint") ?? []).map((p) => ({ x: coord(p, "x"), y: coord(p, "y") }));
    return { id, source: endpoint(cell.getAttribute("source") ?? ""), target: endpoint(cell.getAttribute("target") ?? ""), label: [valueOf(cell), ...childLabels].filter(Boolean).join(" · "), style: cell.getAttribute("style") ?? "", ...(points.length ? { points } : {}) };
  });
  const result = parseTopology(JSON.stringify({ name, version: "v1.0", nodes, links }));
  if (!result.ok) throw new Error(result.error);
  return result.doc;
}

/** Invoked only by file-upload handlers, never during SSR/render. */
export function importTopology(bytes: ArrayBuffer, fileName: string): ImportedTopology {
  if (bytes.byteLength > 2_000_000) throw new Error("Arquivo acima de 2 MB.");
  const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const originalBase64 = bytesToBase64(new Uint8Array(bytes));
  if (!fileName.toLowerCase().endsWith(".drawio") && !content.trimStart().startsWith("<")) {
    const parsed = parseTopology(content);
    if (!parsed.ok) throw new Error(parsed.error);
    return { content, originalBase64, sourceFormat: "json", pages: [{ id: "json", name: parsed.doc.name, doc: parsed.doc }] };
  }
  const document = xml(content);
  const root = document.documentElement;
  if (root.tagName !== "mxfile" && root.tagName !== "mxGraphModel") throw new Error("Arquivo não é um Draw.io (mxfile/mxGraphModel).");
  const diagrams = root.tagName === "mxGraphModel" ? [root] : Array.from(root.children).filter((el) => el.tagName === "diagram");
  if (!diagrams.length) throw new Error("Draw.io sem páginas.");
  const pageIds = new Set<string>();
  const pages = diagrams.map((diagram, index): ImportPage => {
    const id = diagram.getAttribute("id") || `page-${index + 1}`;
    if (pageIds.has(id)) throw new Error("IDs de páginas duplicados.");
    pageIds.add(id);
    const name = diagram.getAttribute("name") || `Página ${index + 1}`;
    try {
      const model = diagram.tagName === "mxGraphModel" ? diagram : diagram.querySelector("mxGraphModel") ?? decodePage(diagram.textContent ?? "").documentElement;
      if (model.tagName !== "mxGraphModel") throw new Error("Página sem mxGraphModel.");
      return { id, name, doc: modelToTopology(model, name) };
    } catch (error) {
      return { id, name, error: error instanceof Error ? error.message : "Página Draw.io inválida." };
    }
  });
  return { content, originalBase64, sourceFormat: "drawio", pages };
}