import { open, realpath, stat } from "node:fs/promises";
import { TextDecoder } from "node:util";

export const MAX_LOCKFILE_BYTES = 10 * 1024 * 1024;
export const SUPPORTED_LOCKFILE_VERSIONS = Object.freeze([2, 3]);
export const METADATA_FIELDS = Object.freeze([
  "version",
  "resolved",
  "integrity",
  "hasInstallScript",
  "dev",
  "optional",
  "link",
  "bin",
  "license",
]);

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function containsNonFiniteNumber(value) {
  const pending = [value];
  while (pending.length) {
    const current = pending.pop();
    if (typeof current === "number") {
      if (!Number.isFinite(current)) return true;
    } else if (current !== null && typeof current === "object") {
      for (const nested of Object.values(current)) pending.push(nested);
    }
  }
  return false;
}

function sameFile(left, right) {
  return left.isFile() === right.isFile()
    && left.dev === right.dev
    && left.ino === right.ino
    && left.size === right.size
    && left.mtimeNs === right.mtimeNs
    && left.ctimeNs === right.ctimeNs;
}

function validateLockfile(data, source) {
  if (!isObject(data)) throw new Error(`${source}: top-level JSON value must be an object.`);
  if (!hasOwn(data, "lockfileVersion")) throw new Error(`${source}: lockfileVersion is required.`);
  if (!SUPPORTED_LOCKFILE_VERSIONS.includes(data.lockfileVersion)) {
    throw new Error(`${source}: unsupported lockfileVersion ${JSON.stringify(data.lockfileVersion)}; expected 2 or 3.`);
  }
  if (!hasOwn(data, "packages") || !isObject(data.packages)) {
    throw new Error(`${source}: packages must be an object.`);
  }
  for (const [location, descriptor] of Object.entries(data.packages)) {
    if (!isObject(descriptor)) {
      throw new Error(`${source}: packages[${JSON.stringify(location)}] must be an object.`);
    }
    for (const field of METADATA_FIELDS) {
      if (hasOwn(descriptor, field) && containsNonFiniteNumber(descriptor[field])) {
        throw new Error(
          `${source}: packages[${JSON.stringify(location)}].${field} contains a number outside the finite JSON range.`,
        );
      }
    }
  }
}

function selectMetadata(descriptor) {
  const metadata = {};
  for (const field of METADATA_FIELDS) {
    if (hasOwn(descriptor, field)) metadata[field] = descriptor[field];
  }
  return metadata;
}

export async function resolveLockfilePath(source) {
  return realpath(source);
}

export async function readPair(beforePath, afterPath, stdin) {
  if (beforePath === "-" && afterPath === "-") {
    throw new Error("only one lockfile can come from standard input.");
  }
  if (beforePath === "-" || afterPath === "-") {
    // Fail on an invalid file before waiting for a potentially interactive pipe.
    const file = await readLockfile(beforePath === "-" ? afterPath : beforePath);
    const piped = await readStandardInput(stdin);
    return beforePath === "-" ? [piped, file] : [file, piped];
  }

  const paths = await Promise.all([beforePath, afterPath].map(resolveLockfilePath));
  const [a, b] = await Promise.all(paths.map((path) => stat(path, { bigint: true })));
  if (paths[0] === paths[1] || (a.ino !== 0n && a.ino === b.ino && a.dev === b.dev)) {
    throw new Error("before and after paths resolve to the same file.");
  }
  return Promise.all([readLockfile(beforePath, undefined, a), readLockfile(afterPath, undefined, b)]);
}

export async function readLockfile(source, fileSystem = { open, stat }, expected) {
  // Opening a FIFO for reading can block before the handle can be inspected.
  const snapshot = expected ?? await fileSystem.stat(source, { bigint: true });
  if (!snapshot.isFile()) throw new Error(`${source}: expected a file.`);
  let failed = false;
  const handle = await fileSystem.open(source, "r");
  try {
    const initial = await handle.stat({ bigint: true });
    if (!sameFile(snapshot, initial)) throw new Error(`${source}: file changed before reading.`);
    if (initial.size > BigInt(MAX_LOCKFILE_BYTES)) {
      throw new Error(`${source}: file is ${initial.size} bytes; limit is ${MAX_LOCKFILE_BYTES} bytes.`);
    }
    const buffer = await readBounded(handle.createReadStream({ autoClose: false }), source);
    const finalHandle = await handle.stat({ bigint: true });
    const finalPath = await fileSystem.stat(source, { bigint: true });
    if (!sameFile(initial, finalHandle) || !sameFile(initial, finalPath)) {
      throw new Error(`${source}: file changed while being read.`);
    }
    return parseLockfile(buffer, source);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await handle.close();
    } catch (closeError) {
      if (!failed) throw closeError;
    }
  }
}

async function readBounded(stream, source) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_LOCKFILE_BYTES) {
      throw new Error(`${source}: input exceeds the limit of ${MAX_LOCKFILE_BYTES} bytes.`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export async function readStandardInput(stream) {
  return parseLockfile(await readBounded(stream, "-"), "-");
}

function parseLockfile(buffer, source) {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new Error(`${source}: file is not valid UTF-8.`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${source}: invalid JSON.`);
  }
  validateLockfile(data, source);

  const packages = Object.create(null);
  for (const [location, descriptor] of Object.entries(data.packages)) {
    if (location !== "") packages[location] = selectMetadata(descriptor);
  }
  return {
    source,
    lockfileVersion: data.lockfileVersion,
    packageCount: Object.keys(packages).length,
    packages,
  };
}
