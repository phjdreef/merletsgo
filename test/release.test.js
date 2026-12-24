import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("versiecommando's bouwen en pushen alleen vanaf een schone main", { timeout: 60000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "meroosterlet-release-"));
  const app = join(dir, "app");
  const remote = join(dir, "remote.git");
  const script = resolve("scripts/release.js");
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  try {
    git(dir, "init", "--bare", remote);
    git(dir, "init", "--initial-branch=main", app);
    git(app, "config", "user.name", "Release test");
    git(app, "config", "user.email", "release-test@example.invalid");
    await writeFile(join(app, "package.json"), JSON.stringify({
      name: "release-test", version: "1.0.0", scripts: { build: "node -e \"process.exit(0)\"" },
    }));
    await writeFile(join(app, "package-lock.json"), JSON.stringify({
      name: "release-test", version: "1.0.0", lockfileVersion: 3,
      packages: { "": { name: "release-test", version: "1.0.0" } },
    }));
    git(app, "add", "package.json", "package-lock.json");
    git(app, "commit", "-m", "Initial fixture", "-m", "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>");
    git(app, "remote", "add", "origin", remote);
    git(app, "push", "-u", "origin", "main");
    const release = (type) => spawnSync(process.execPath, [script, type], { cwd: app, encoding: "utf8", timeout: 20000 });

    await writeFile(join(app, "uncommitted.txt"), "not part of a release");
    assert.equal(release("patch").status, 1);
    await rm(join(app, "uncommitted.txt"));
    git(app, "checkout", "-b", "other");
    assert.equal(release("patch").status, 1);
    git(app, "checkout", "main");

    for (const [type, version] of [["patch", "1.0.1"], ["minor", "1.1.0"], ["major", "2.0.0"]]) {
      const result = release(type);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(await readFile(join(app, "package.json"), "utf8")).version, version);
      assert.equal(JSON.parse(git(dir, "--git-dir", remote, "show", "refs/heads/main:package.json")).version, version);
      assert.equal(git(dir, "--git-dir", remote, "tag", "--list", `v${version}`), `v${version}`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
