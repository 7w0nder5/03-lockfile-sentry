import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { MAX_LOCKFILE_BYTES, readLockfile } from "../src/lockfile.js";

async function temporaryFile(name, content) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "lockfile-sentry-"));
  const file = path.join(directory, name);
  await writeFile(file, content);
  return file;
}

test("reads v2 metadata, preserves raw locations, and ignores unknown fields", async () => {
  const file = await temporaryFile("锁文件.json", `\uFEFF{
    "lockfileVersion": 2,
    "packages": {
      "": { "name": "root" },
      "node_modules/@scope/tool": {
        "version": "1.2.3",
        "hasInstallScript": false,
        "bin": { "tool": "cli.js" },
        "unknown": "ignored"
      }
    }
  }`);

  const lockfile = await readLockfile(file);
  assert.equal(lockfile.lockfileVersion, 2);
  assert.equal(lockfile.packageCount, 1);
  assert.deepEqual({ ...lockfile.packages }, {
    "node_modules/@scope/tool": {
      version: "1.2.3",
      hasInstallScript: false,
      bin: { tool: "cli.js" },
    },
  });
});

test("reads v3 nested location keys without deriving package identity", async () => {
  const file = await temporaryFile("package-lock.json", JSON.stringify({
    lockfileVersion: 3,
    packages: {
      "": {},
      "node_modules/outer/node_modules/inner": { version: "4.0.0", optional: true },
    },
  }));

  const lockfile = await readLockfile(file);
  assert.deepEqual(Object.keys(lockfile.packages), ["node_modules/outer/node_modules/inner"]);
});

test("rejects v1 and unknown lockfile versions", async () => {
  for (const lockfileVersion of [1, 4, "3"]) {
    const file = await temporaryFile("package-lock.json", JSON.stringify({ lockfileVersion, packages: {} }));
    await assert.rejects(readLockfile(file), /unsupported lockfileVersion/);
  }
});

test("rejects invalid JSON, missing packages, and invalid descriptors", async () => {
  const invalidJson = await temporaryFile("invalid.json", "{");
  const missingPackages = await temporaryFile("missing.json", JSON.stringify({ lockfileVersion: 3 }));
  const invalidDescriptor = await temporaryFile("descriptor.json", JSON.stringify({
    lockfileVersion: 3,
    packages: { "node_modules/x": null },
  }));

  await assert.rejects(readLockfile(invalidJson), /invalid JSON/);
  await assert.rejects(readLockfile(missingPackages), /packages must be an object/);
  await assert.rejects(readLockfile(invalidDescriptor), /must be an object/);
});

test("rejects compared numbers that JSON output cannot preserve", async () => {
  const scalar = await temporaryFile("scalar.json", `{
    "lockfileVersion": 3,
    "packages": { "node_modules/x": { "version": 1e999 } }
  }`);
  const nested = await temporaryFile("nested.json", `{
    "lockfileVersion": 3,
    "packages": { "node_modules/x": { "bin": { "x": 1e999 } } }
  }`);

  await assert.rejects(readLockfile(scalar), /\.version contains a number outside the finite JSON range/);
  await assert.rejects(readLockfile(nested), /\.bin contains a number outside the finite JSON range/);
});

test("rejects invalid UTF-8 without replacement decoding", async () => {
  const file = await temporaryFile("invalid-utf8.json", Buffer.from([0x7b, 0x22, 0x78, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
  await assert.rejects(readLockfile(file), /file is not valid UTF-8/);
});

test("rejects lockfiles above the documented size limit", async () => {
  const file = await temporaryFile("large.json", Buffer.alloc(MAX_LOCKFILE_BYTES + 1, 0x20));
  await assert.rejects(readLockfile(file), new RegExp(`limit is ${MAX_LOCKFILE_BYTES} bytes`));
});

test("rejects a path replaced after the open file is read", async () => {
  const source = "changing-lockfile.json";
  const json = Buffer.from('{"lockfileVersion":3,"packages":{}}');
  const stats = (ino) => ({
    dev: 7n,
    ino,
    size: BigInt(json.length),
    mtimeNs: 10n,
    ctimeNs: 11n,
    isFile: () => true,
  });
  const openedStats = stats(20n);
  let closed = false;
  let reads = 0;
  const handle = {
    async stat() { return openedStats; },
    createReadStream() { return Readable.from([json]); },
    async close() { closed = true; },
  };
  const fileSystem = {
    async open(requested, flags) {
      assert.deepEqual([requested, flags], [source, "r"]);
      return handle;
    },
    async stat(requested, options) {
      assert.deepEqual([requested, options], [source, { bigint: true }]);
      return reads++ === 0 ? openedStats : stats(21n);
    },
  };

  await assert.rejects(
    readLockfile(source, fileSystem),
    { message: `${source}: file changed while being read.` },
  );
  assert.equal(closed, true);
});

test("rejects special files before attempting a blocking open", async () => {
  await assert.rejects(readLockfile("pipe", {
    async stat() { return { isFile: () => false }; },
    async open() { assert.fail("special files must not be opened"); },
  }), /expected a file/);
});

test("rejects a swapped file before reading and retains the failure if close fails", async () => {
  const snapshot = { dev: 1n, ino: 5n, size: 10n, isFile: () => true };
  const handle = {
    async stat() { return { ...snapshot, ino: 6n }; },
    createReadStream() { assert.fail("unexpected file must not be read"); },
    async close() { throw new Error("close failed"); },
  };
  await assert.rejects(readLockfile("before", {
    async stat() { return snapshot; },
    async open() { return handle; },
  }), /file changed before reading/);
});
