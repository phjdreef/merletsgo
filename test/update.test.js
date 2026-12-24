import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function runUpdate(scenario) {
  const dir = await mkdtemp(join(tmpdir(), "meroosterlet-update-"));
  try {
    const calls = join(dir, "calls");
    const docker = `#!/bin/sh
printf '%s|%s\\n' "\${MEROOSTERLET_IMAGE:-latest}" "$*" >> "$CALLS"
case "$*" in
  'inspect --format {{.State.Running}} meroosterlet')
    if [ "$SCENARIO" = stopped ]; then echo false; else echo true; fi ;;
  'inspect --format {{.Image}} meroosterlet') echo sha256:old ;;
  'compose pull') [ "$SCENARIO" != pull-fails ] ;;
  'image inspect --format {{.Id}} ghcr.io/phjdreef/meroosterlet:latest')
    if [ "$SCENARIO" = unchanged ]; then echo sha256:old; else echo sha256:new; fi ;;
  'compose up '*)
    if [ "$SCENARIO" = update-fails ] && [ "\${MEROOSTERLET_IMAGE:-latest}" != sha256:old ]; then exit 1; fi ;;
  *) echo "Unexpected docker command: $*" >&2; exit 1 ;;
esac
`;
    await writeFile(join(dir, "docker"), docker, { mode: 0o755 });
    const result = spawnSync("/bin/sh", ["scripts/update.sh"], {
      encoding: "utf8",
      env: { ...process.env, PATH: dir, CALLS: calls, SCENARIO: scenario, MEROOSTERLET_IMAGE: "" },
      timeout: 5000,
    });
    return { result, calls: await readFile(calls, "utf8") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("een gestopte app of een ongewijzigde image wordt niet opnieuw gestart", async () => {
  for (const scenario of ["stopped", "unchanged"]) {
    const { result, calls } = await runUpdate(scenario);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(calls, /compose up/);
  }
});

test("een nieuwe image wordt gestart; een mislukte update wordt teruggedraaid", async () => {
  const success = await runUpdate("updated");
  assert.equal(success.result.status, 0, success.result.stderr);
  assert.match(success.calls, /latest\|compose up .*--wait/);

  const failure = await runUpdate("update-fails");
  assert.equal(failure.result.status, 1);
  assert.match(failure.result.stderr, /vorige image wordt teruggezet/);
  assert.match(failure.calls, /sha256:old\|compose up .*--wait/);
});

test("een mislukte download laat de actieve container ongemoeid", async () => {
  const { result, calls } = await runUpdate("pull-fails");
  assert.equal(result.status, 1);
  assert.doesNotMatch(calls, /compose up/);
});
