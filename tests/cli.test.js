import assert from "node:assert/strict";
import { cp, link, mkdtemp, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const cli = path.resolve("src/cli.js");

async function pair(beforePackages, afterPackages) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lockfile-sentry-cli-"));
  const before = path.join(directory, "before.json");
  const after = path.join(directory, "after.json");
  await writeFile(before, JSON.stringify({ lockfileVersion: 2, packages: beforePackages }));
  await writeFile(after, JSON.stringify({ lockfileVersion: 3, packages: afterPackages }));
  return { before, after };
}

function run(arguments_, input) {
  return spawnSync(process.execPath, [cli, ...arguments_], { encoding: "utf8", input, timeout: 10000 });
}

test("returns zero when dependency metadata is unchanged", async () => {
  const files = await pair({ "node_modules/x": { version: "1.0.0" } }, { "node_modules/x": { version: "1.0.0" } });
  const result = run([files.before, files.after]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /0 change\(s\)/);
});

test("returns one and valid JSON when changes exist", async () => {
  const files = await pair({}, { "node_modules/x": { version: "1.0.0" } });
  const result = run([files.before, files.after, "--format=json"]);
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).changes[0].location, "node_modules/x");
});

test("checked-in upgrade example reaches the documented review report", () => {
  const before = path.resolve("examples/before.package-lock.json");
  const after = path.resolve("examples/after.package-lock.json");
  const result = run([before, after]);

  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.signal, null);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, `Lockfile Sentry: 3 change(s) — 1 added, 1 removed, 1 changed, 1 need review.

! CHANGED node_modules/@example/runner
  version: "1.0.0" -> "1.1.0"; resolved: "https://registry.npmjs.org/@example/runner/-/runner-1.0.0.tgz" -> "https://registry.npmjs.org/@example/runner/-/runner-1.1.0.tgz"; integrity: "sha512-before" -> "sha512-after"; hasInstallScript: (missing) -> true
  review: install-script-enabled, resolved-changed, integrity-changed

+ ADDED node_modules/new-helper
  version: +"3.0.0"

- REMOVED node_modules/old-helper
  version: -"2.0.0"
`);
});

test("review-only exit policy keeps full reports and preserves input errors", async () => {
  const ordinary = await pair({}, { "node_modules/a": { version: "1" } });
  const flagged = await pair({}, { "node_modules/a": { hasInstallScript: true } });
  const args = [ordinary.before, ordinary.after, "--format=json"];
  const quiet = run([...args, "--fail-on-review"]);
  assert.equal(quiet.status, 0);
  assert.equal(quiet.stdout, run(args).stdout);
  assert.equal(run(["--fail-on-review", flagged.before, flagged.after]).status, 1);
  assert.equal(run(["--fail-on-review", flagged.before, flagged.before]).status, 2);
});

test("returns two for the same file and invalid usage", async () => {
  const files = await pair({}, {});
  const sameFile = run([files.before, files.before]);
  const missingPath = run([files.before]);
  assert.equal(sameFile.status, 2);
  assert.match(sameFile.stderr, /resolve to the same file/);
  assert.equal(missingPath.status, 2);
  assert.match(missingPath.stderr, /exactly two lockfile paths/);
});

test("executes when its own path contains a URL fragment character", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lockfile-sentry-path-"));
  const copiedSource = path.join(directory, "project#copy", "src");
  await cp(path.resolve("src"), copiedSource, { recursive: true });

  const result = spawnSync(process.execPath, [path.join(copiedSource, "cli.js"), "--version"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "0.1.0\n");
});

test("the CLI runs through a linked directory", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "lockfile-sentry-bin-"));
  const link = path.join(dir, "linked");
  await symlink(path.dirname(cli), link, process.platform === "win32" ? "junction" : "dir");
  const result = spawnSync(process.execPath, [path.join(link, "cli.js"), "--version"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "0.1.0\n");
});

test("accepts a Git pipe on either side without changing package identities", async () => {
  const { before } = await pair({}, {});
  const input = '\uFEFF{"lockfileVersion":3,"packages":{"node_modules/X":{"hasInstallScript":true}}}';
  for (const [paths, kind] of [[["-", before], "removed"], [[before, "-"], "added"]]) {
    const result = run([...paths, "--format=json"], input);
    assert.equal(result.status, 1, result.stderr);
    const [change] = JSON.parse(result.stdout).changes;
    assert.equal(change.kind, kind);
    assert.equal(change.location, "node_modules/X");
  }
});

test("rejects invalid stdin without echoing its contents", async () => {
  const { before } = await pair({}, {});
  for (const input of ["private-payload", Buffer.from([0xff]), Buffer.alloc(10485761)]) {
    const result = run(["-", before], input);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private-payload/);
  }
  assert.equal(run(["-", "-"]).status, 2);
});

test("rejects two hard links to the same file", async () => {
  const { before } = await pair({}, {});
  const alias = before + ".alias";
  await link(before, alias);
  const result = run([before, alias]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /same file/);
});
