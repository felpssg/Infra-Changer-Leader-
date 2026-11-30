import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { compareHashes, sha256Hex } from "./hash";
import { resolveReference, verify } from "./reference";
import { SEED_RECORDS, SEED_VERSIONS } from "./seed";
import { SEED_HASHES } from "./seed-hashes";
import { SEED_KEYS, SEED_TOPOLOGIES, seedContent } from "./seed-topologies";
import { diffTopologies, parseTopology } from "./topology";

describe("hashing", () => {
  it("sha256Hex matches the standard SHA-256 of the exact bytes", async () => {
    const text = '{"a":1}\n';
    expect(await sha256Hex(text)).toBe(createHash("sha256").update(text).digest("hex"));
  });

  it("seed hashes match the seed file contents", async () => {
    for (const key of SEED_KEYS) {
      expect(await sha256Hex(seedContent(key))).toBe(SEED_HASHES[key]);
    }
  });

  it("a single changed character produces MISMATCH", async () => {
    const original = seedContent("lab-v1");
    const tampered = original.replace("rt-lab-01", "rt-lab-02");
    expect(compareHashes(SEED_HASHES["lab-v1"], await sha256Hex(tampered))).toBe("MISMATCH");
    expect(compareHashes(SEED_HASHES["lab-v1"], await sha256Hex(original))).toBe("MATCH");
  });
});

describe("verification reference", () => {
  it("uses the record's metadata hash, not the local version hash", () => {
    const version = { ...SEED_VERSIONS[0]!, hash: "local-tampered" };
    const ref = resolveReference(version, SEED_RECORDS);
    expect(ref.registeredHash).toBe(SEED_HASHES["lab-v1"]);
    expect(verify(SEED_HASHES["lab-v1"], ref)).toBe("MATCH");
  });

  it("returns NOT_FOUND when the version has no transaction", () => {
    const unpublished = SEED_VERSIONS.find((v) => v.id === "ver-hml-1")!;
    expect(verify(unpublished.hash, resolveReference(unpublished, SEED_RECORDS))).toBe("NOT_FOUND");
  });

  it("returns ERROR for a real record when the chain cannot be queried", () => {
    const real = { ...SEED_RECORDS[0]!, id: "REC-X", isMock: false };
    const version = { ...SEED_VERSIONS[0]!, recordId: "REC-X" };
    expect(verify(SEED_HASHES["lab-v1"], resolveReference(version, [real]))).toBe("ERROR");
  });
});

describe("topology diff", () => {
  it("v1 → v2 adds the firewall and internet link", () => {
    const d = diffTopologies(SEED_TOPOLOGIES["lab-v1"], SEED_TOPOLOGIES["lab-v2"]);
    expect(d.addedNodes.map((n) => n.id).sort()).toEqual(["FW1", "NET"]);
    expect(d.removedNodes).toEqual([]);
    expect(d.removedLinks.map((l) => `${l.source}-${l.target}`)).toEqual(["R1-SW1"]);
  });

  it("v2 → v3 adds redundancy and marks changed descriptions as modified", () => {
    const d = diffTopologies(SEED_TOPOLOGIES["lab-v2"], SEED_TOPOLOGIES["lab-v3"]);
    expect(d.addedNodes.map((n) => n.id).sort()).toEqual(["R2", "SW2"]);
    expect(d.modifiedNodes.map((m) => m.after.id).sort()).toEqual(["FW1", "R1"]);
  });

  it("rejects links pointing at unknown devices", () => {
    const r = parseTopology(JSON.stringify({ name: "x", version: "v1", nodes: [{ id: "A", name: "a", type: "router" }], links: [{ source: "A", target: "B" }] }));
    expect(r.ok).toBe(false);
  });
});
