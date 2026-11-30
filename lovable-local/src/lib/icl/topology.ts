import { z } from "zod";
import type { TopologyDocument, TopologyLink, TopologyNode, TopologyVersion } from "./types";

export const DEVICE_TYPES = [
  "router",
  "switch",
  "firewall",
  "server",
  "access_point",
  "cloud",
  "other",
] as const;

const nodeSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: z.enum(DEVICE_TYPES),
    description: z.string().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
  })
  .passthrough();

const linkSchema = z.object({
  id: z.string().optional(),
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string().optional(),
  style: z.string().optional(),
  points: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
});

export const topologySchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  nodes: z.array(nodeSchema).min(1),
  links: z.array(linkSchema).default([]),
});

export type ParseResult = { ok: true; doc: TopologyDocument } | { ok: false; error: string };

/** Parse a topology JSON file. Adapters for other tools can map into this shape. */
export function parseTopology(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "O arquivo não é um JSON válido." };
  }
  const parsed = topologySchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `Estrutura inválida em "${issue?.path.join(".") ?? ""}": ${issue?.message ?? "erro"}` };
  }
  const doc = parsed.data as TopologyDocument;
  const ids = new Set(doc.nodes.map((n) => n.id));
  if (ids.size !== doc.nodes.length) return { ok: false, error: "IDs de equipamentos duplicados." };
  for (const l of doc.links) {
    if (!ids.has(l.source) || !ids.has(l.target)) {
      return { ok: false, error: `Conexão ${l.source} → ${l.target} referencia equipamento inexistente.` };
    }
  }
  return { ok: true, doc };
}

export function linkKey(l: TopologyLink): string {
  // undirected
  return l.id ? `id:${l.id}` : [l.source, l.target].sort().join("::");
}

export function topologyForVersion(v: TopologyVersion): ParseResult {
  return v.normalized ? { ok: true, doc: v.normalized } : parseTopology(v.content);
}

function nodeSignature(n: TopologyNode): string {
  const { x: _x, y: _y, ...rest } = n;
  return JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]));
}

export interface TopologyDiff {
  addedNodes: TopologyNode[];
  removedNodes: TopologyNode[];
  modifiedNodes: { before: TopologyNode; after: TopologyNode }[];
  renamedNodes: { before: TopologyNode; after: TopologyNode }[];
  retypedNodes: { before: TopologyNode; after: TopologyNode }[];
  repositionedNodes: { before: TopologyNode; after: TopologyNode }[];
  addedLinks: TopologyLink[];
  removedLinks: TopologyLink[];
  changedLinks: { before: TopologyLink; after: TopologyLink }[];
}

export function diffTopologies(from: TopologyDocument, to: TopologyDocument): TopologyDiff {
  const fromNodes = new Map(from.nodes.map((n) => [n.id, n]));
  const toNodes = new Map(to.nodes.map((n) => [n.id, n]));
  const fromLinks = new Map(from.links.map((l) => [linkKey(l), l]));
  const toLinks = new Map(to.links.map((l) => [linkKey(l), l]));
  const pairedNodes = to.nodes.flatMap((after) => {
    const before = fromNodes.get(after.id);
    return before ? [{ before, after }] : [];
  });
  const pairedLinks = to.links.flatMap((after) => {
    const before = fromLinks.get(linkKey(after));
    return before ? [{ before, after }] : [];
  });

  return {
    addedNodes: to.nodes.filter((n) => !fromNodes.has(n.id)),
    removedNodes: from.nodes.filter((n) => !toNodes.has(n.id)),
    modifiedNodes: pairedNodes.filter(({ before, after }) => nodeSignature(before) !== nodeSignature(after)),
    renamedNodes: pairedNodes.filter(({ before, after }) => before.name !== after.name),
    retypedNodes: pairedNodes.filter(({ before, after }) => before.type !== after.type || before.shape !== after.shape),
    repositionedNodes: pairedNodes.filter(({ before, after }) => before.x !== after.x || before.y !== after.y),
    addedLinks: to.links.filter((l) => !fromLinks.has(linkKey(l))),
    removedLinks: from.links.filter((l) => !toLinks.has(linkKey(l))),
    changedLinks: pairedLinks.filter(({ before, after }) =>
      before.source !== after.source || before.target !== after.target ||
      (before.label ?? "") !== (after.label ?? "") || (before.style ?? "") !== (after.style ?? "") ||
      JSON.stringify(before.points ?? []) !== JSON.stringify(after.points ?? [])),
  };
}

export const DEVICE_LABEL: Record<string, string> = {
  router: "Roteador",
  switch: "Switch",
  firewall: "Firewall",
  server: "Servidor",
  access_point: "Access Point",
  cloud: "Nuvem",
  other: "Forma / rótulo",
};
