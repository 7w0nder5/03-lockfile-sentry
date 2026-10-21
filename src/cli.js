#!/usr/bin/env node

import process from "node:process";
import { pathToFileURL } from "node:url";
import { formatJson, formatMarkdown, formatText } from "./format.js";
import { compareLockfiles } from "./diff.js";
import { readLockfile, resolveLockfilePath } from "./lockfile.js";

export const VERSION = "0.1.0";

const HELP = `Lockfile Sentry ${VERSION}

Usage: lockfile-sentry <before-lockfile> <after-lockfile> [--format text|markdown|json]

Exit codes: 0 no metadata changes, 1 changes found, 2 input or usage error.`;

export function parseArguments(arguments_) {
  const paths = [];
  let format = "text";

  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (argument === "--help" || argument === "-h") return { help: true };
    if (argument === "--version" || argument === "-v") return { version: true };
    if (argument === "--format") {
      format = arguments_[index + 1];
      index += 1;
      if (!format) throw new Error("--format requires text, markdown, or json.");
      continue;
    }
    if (argument.startsWith("--format=")) {
      format = argument.slice("--format=".length);
      continue;
    }
    if (argument.startsWith("-")) throw new Error(`unknown option ${JSON.stringify(argument)}.`);
    paths.push(argument);
  }

  if (!["text", "markdown", "json"].includes(format)) throw new Error(`unknown format ${JSON.stringify(format)}.`);
  if (paths.length !== 2) throw new Error("exactly two lockfile paths are required.");
  return { beforePath: paths[0], afterPath: paths[1], format };
}

export async function main(arguments_ = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(arguments_);
  } catch (error) {
    process.stderr.write(`lockfile-sentry: ${error.message}\n`);
    return 2;
  }

  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  try {
    const [beforeRealPath, afterRealPath] = await Promise.all([
      resolveLockfilePath(options.beforePath),
      resolveLockfilePath(options.afterPath),
    ]);
    if (beforeRealPath === afterRealPath) throw new Error("before and after paths resolve to the same file.");

    const [before, after] = await Promise.all([
      readLockfile(options.beforePath),
      readLockfile(options.afterPath),
    ]);
    const report = compareLockfiles(before, after);
    const output = options.format === "json"
      ? formatJson(report)
      : options.format === "markdown"
        ? formatMarkdown(report)
        : formatText(report);
    process.stdout.write(`${output}\n`);
    return report.summary.total > 0 ? 1 : 0;
  } catch (error) {
    process.stderr.write(`lockfile-sentry: ${error.message}\n`);
    return 2;
  }
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  process.exitCode = await main();
}
