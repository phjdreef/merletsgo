import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const type = process.argv[2];
if (!["patch", "minor", "major"].includes(type)) {
  console.error("Gebruik: node scripts/release.js patch|minor|major");
  process.exit(1);
}

function gitOutput(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

if (gitOutput("branch", "--show-current") !== "main") {
  console.error("Een versie publiceren kan alleen vanaf main.");
  process.exit(1);
}
if (gitOutput("status", "--porcelain")) {
  console.error("Commit eerst alle wijzigingen; de werkmap moet schoon zijn.");
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("npm", ["version", type, "--git-tag-version=true", "--tag-version-prefix=v"]);
run("npm", ["run", "build"]);
const metadata = JSON.parse(readFileSync("package.json", "utf8"));
if (typeof metadata.version !== "string" || !/^\d+\.\d+\.\d+$/.test(metadata.version)) {
  console.error("De nieuwe versie is ongeldig; er is niets gepusht.");
  process.exit(1);
}
const tag = `refs/tags/v${metadata.version}`;
run("git", ["push", "--atomic", "origin", "HEAD:refs/heads/main", `${tag}:${tag}`]);
console.log("De release is gepusht; GitHub Actions bouwt en publiceert de image.");
