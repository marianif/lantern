import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseWiring, sha256Stamp, type GraphSnapshot } from "../src/trail/graph";

export const FIXTURE_ROOT = fileURLToPath(new URL("./fixtures/tiny-repo", import.meta.url));

export interface LoadedFixture {
  root: string;
  file: string;
  bytes: Buffer;
  stamp: string;
  snapshot: GraphSnapshot;
}

export function loadFixtureGraph(root = FIXTURE_ROOT): LoadedFixture {
  const file = path.join(root, ".trail", "cache", ".graph", "wiring.json");
  const bytes = fs.readFileSync(file);
  const stamp = sha256Stamp(bytes);
  return { root, file, bytes, stamp, snapshot: parseWiring(bytes, stamp) };
}