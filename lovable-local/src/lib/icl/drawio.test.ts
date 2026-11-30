// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importTopology } from "./drawio";
import { sha256Hex, compareHashes } from "./hash";

const fixturePath = resolve(process.cwd(), "../DRAWIO/v1.drawio");

describe("Draw.io local upload flow", () => {
  it("imports the sample diagram and derives its SHA-256 from original bytes", async () => {
    const bytes = new Uint8Array(readFileSync(fixturePath));
    const imported = importTopology(bytes.buffer, "v1.drawio");
    const hash = await sha256Hex(bytes.buffer);

    expect(imported.sourceFormat).toBe("drawio");
    expect(imported.pages.length).toBeGreaterThan(0);
    expect(imported.pages.some((page) => page.doc && page.doc.nodes.length > 0)).toBe(true);
    expect(hash).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(compareHashes(hash, hash)).toBe("MATCH");
    expect(compareHashes(hash, await sha256Hex("edited diagram"))).toBe("MISMATCH");
  });
});
