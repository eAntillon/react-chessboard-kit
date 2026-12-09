// Ship the same bundled declarations for `require` consumers (dist/index.d.cts)
// and make sure every file referenced by package.json "exports" exists.
import { copyFileSync, existsSync, readFileSync } from "node:fs";

copyFileSync("dist/index.d.ts", "dist/index.d.cts");

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const targets = [pkg.main, pkg.module, pkg.types];
const walk = (v) => (typeof v === "string" ? targets.push(v) : v && Object.values(v).forEach(walk));
walk(pkg.exports);
const missing = [...new Set(targets)].filter((p) => p.startsWith("./dist/") && !existsSync(p));
if (missing.length) {
  console.error(`Missing build outputs referenced by package.json: ${missing.join(", ")}`);
  process.exit(1);
}
console.log("post-build: all package.json entry points exist");
