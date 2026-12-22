/**
 * Puts the pdf.js viewer (used by the PDF tools that show pages) into
 * public/pdfjs/<version>/. Runs before `dev` and `build`; the copy is not in git.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "node_modules", "pdfjs-dist");
const { version } = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
const base = join(root, "public", "pdfjs");
const dest = join(base, version);

if (existsSync(base)) {
  for (const old of readdirSync(base)) if (old !== version) rmSync(join(base, old), { recursive: true, force: true });
}
mkdirSync(dest, { recursive: true });
// The legacy build also runs on older phones. `.js` so every host sends the right type.
cpSync(join(pkg, "legacy/build/pdf.min.mjs"), join(dest, "pdf.min.js"));
cpSync(join(pkg, "legacy/build/pdf.worker.min.mjs"), join(dest, "pdf.worker.min.js"));
for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(join(pkg, folder), join(dest, folder), { recursive: true });
}
console.log(`pdf.js ${version} copied to public/pdfjs`);
