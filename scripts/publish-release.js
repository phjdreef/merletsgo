import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const { GITHUB_REPOSITORY: repository, GITHUB_SHA: commit } = process.env;
if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version) || !repository || !commit) {
  throw new Error("De versie of GitHub-workflowgegevens ontbreken of zijn ongeldig.");
}

const tag = `v${version}`;
const ref = `refs/tags/${tag}`;
const remoteTags = execFileSync("git", ["ls-remote", "--tags", "origin", ref, `${ref}^{}`], { encoding: "utf8" });
const refs = new Map(remoteTags.trim().split("\n").filter(Boolean).map((line) => {
  const [sha, name] = line.split("\t");
  return [name, sha];
}));
const tagCommit = refs.get(`${ref}^{}`) ?? refs.get(ref);
if (tagCommit !== commit) {
  console.log(`${tag} verwijst niet naar deze commit; geen GitHub Release nodig.`);
  process.exit(0);
}

const releases = execFileSync("gh", ["api", "--paginate", `repos/${repository}/releases`, "--jq", ".[].tag_name"], { encoding: "utf8" });
if (releases.split("\n").includes(tag)) {
  console.log(`GitHub Release ${tag} bestaat al.`);
} else {
  execFileSync("gh", ["release", "create", tag, "--verify-tag", "--title", tag, "--generate-notes"], { stdio: "inherit" });
}
