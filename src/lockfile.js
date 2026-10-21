import { readFile, realpath, stat } from "node:fs/promises";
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

export async function readLockfile(source) {
  const fileStat = await stat(source);
  if (!fileStat.isFile()) throw new Error(`${source}: expected a file.`);
  if (fileStat.size > MAX_LOCKFILE_BYTES) {
    throw new Error(`${source}: file is ${fileStat.size} bytes; limit is ${MAX_LOCKFILE_BYTES} bytes.`);
  }

  const buffer = await readFile(source);
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, "");
  } catch {
    throw new Error(`${source}: file is not valid UTF-8.`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${source}: invalid JSON (${error.message}).`);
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
