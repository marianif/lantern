import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** First 16 hex chars of sha256 of the repo root realpath (stable across symlinks). */
export function repoKeyFor(root: string): string {
  let real = path.resolve(root);
  try {
    real = fs.realpathSync(root);
  } catch {
    // keep the resolved path when the root does not exist yet
  }
  return createHash("sha256").update(real).digest("hex").slice(0, 16);
}