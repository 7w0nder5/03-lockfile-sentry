import assert from "node:assert/strict";
import { cp, mkdtemp, writeFile } from "node:fs/promises";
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

function run(arguments_) {
  return spawnSync(process.execPath, [cli, ...arguments_], { encoding: "utf8" });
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
