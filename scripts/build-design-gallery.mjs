import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const tempOut = path.join(os.tmpdir(), `lantern-design-gallery-${process.pid}.cjs`);

await build({
  entryPoints: [path.join(root, "design/gallery/render.tsx")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  jsx: "automatic",
  outfile: tempOut,
  logLevel: "silent",
});

try {
  const require = createRequire(import.meta.url);
  const renderer = require(tempOut);
  const { webviewCss, clientScript } = renderer.readGalleryInputs(root);
  const html = renderer.buildGalleryHtml(webviewCss, clientScript);
  const output = path.join(root, "design/gallery.html");
  fs.writeFileSync(output, html);
  console.log(`design/gallery.html written (${(html.length / 1024).toFixed(1)} kB)`);
} finally {
  fs.rmSync(tempOut, { force: true });
}
