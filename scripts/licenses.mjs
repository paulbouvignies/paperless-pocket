// Writes dist/THIRD_PARTY_LICENSES.txt: the licence text of every production
// dependency, so the built app and the Docker image carry the required notices.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dirs = execSync("npm ls --omit=dev --all --parseable", { encoding: "utf8" }).trim().split("\n").slice(1);
const parts = [];
for (const dir of [...new Set(dirs)].sort()) {
  if (!existsSync(join(dir, "package.json"))) continue;
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f));
  const text = files.map((f) => readFileSync(join(dir, f), "utf8").trim()).join("\n\n");
  parts.push(`${pkg.name} ${pkg.version} (${pkg.license})\n\n${text || "No licence file shipped with this package."}`);
}
writeFileSync("dist/THIRD_PARTY_LICENSES.txt", parts.join(`\n\n${"=".repeat(80)}\n\n`) + "\n");
console.log(`THIRD_PARTY_LICENSES.txt: ${parts.length} packages`);
