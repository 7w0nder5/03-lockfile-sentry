# Project 03 · Lockfile Sentry

> Independent GitHub Project 03

Lockfile Sentry turns a noisy npm lockfile diff into a deterministic review of security-relevant metadata changes. It runs locally, uses no dependencies or network access, and never installs or executes a package.

```text
Lockfile Sentry: 3 change(s) — 1 added, 1 removed, 1 changed, 1 need review.

! CHANGED node_modules/@example/runner
  version: "1.0.0" -> "1.1.0"; resolved: "...runner-1.0.0.tgz" -> "...runner-1.1.0.tgz"; integrity: "sha512-before" -> "sha512-after"; hasInstallScript: (missing) -> true
  review: install-script-enabled, resolved-changed, integrity-changed
```

## Why it exists

The npm lockfile format records more than versions. Its `packages` entries include the resolved source, Subresource Integrity value, link status, dependency role, license, executable map, and whether a package has an install script ([npm format reference](https://docs.npmjs.com/cli/v11/configuring-npm/package-lock-json/)). Those changes are easy to miss in a large generated diff.

GitHub's dependency review provides a valuable hosted view of added, removed, updated, vulnerable, and licensed dependencies. GitHub also recommends checking the source diff because some lockfile changes do not change dependencies or cannot be parsed ([dependency review documentation](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-dependency-changes-in-a-pull-request)). Its comparison API operates on repository revisions ([API documentation](https://docs.github.com/en/rest/dependency-graph/dependency-review)). Lockfile Sentry complements that workflow with a local, offline comparison of two files.

Install-time metadata deserves visible review. GitHub's analysis of recent npm supply-chain campaigns describes malicious post-install and lifecycle scripts used for secret theft and propagation ([GitHub Security](https://github.blog/security/supply-chain-security/strengthening-supply-chain-security-preparing-for-the-next-malware-campaign/)). Lockfile Sentry highlights a newly enabled install script; it does not label a package as malicious.

## Run it

Node.js 20 or newer is required. No install step is needed:

```sh
node src/cli.js examples/before.package-lock.json examples/after.package-lock.json
```

The shorter command is available after a local link:

```sh
npm link
lockfile-sentry before/package-lock.json after/package-lock.json
```

Choose an output format with `--format text`, `--format markdown`, or `--format json`:

```sh
lockfile-sentry before.json after.json --format markdown
lockfile-sentry before.json after.json --format json > lockfile.report.json
```

Exit codes are part of the interface:

| Code | Meaning |
| --- | --- |
| `0` | Comparison completed and metadata is unchanged |
| `1` | Comparison completed and one or more changes exist |
| `2` | Usage, file access, size, JSON, or lockfile validation failed |

## What it compares

Package identity is the exact key from the lockfile's `packages` object. Lockfile Sentry does not derive a name from that key, normalize it, change its case, or merge nested locations.

For every non-root package location, it compares these documented fields in this exact order:

```text
version, resolved, integrity, hasInstallScript, dev, optional, link, bin, license
```

Reports use three change kinds: `added`, `removed`, and `changed`. A change also gets explicit review reasons when:

- `hasInstallScript` becomes `true`: `install-script-enabled`
- `resolved` changes at the same package location: `resolved-changed`
- `integrity` changes at the same package location: `integrity-changed`

A missing field and a field explicitly set to `false` remain distinct. The JSON report represents each changed field as `{ "present": false }` or `{ "present": true, "value": ... }`.

## Accepted input

- npm `package-lock.json` with numeric `lockfileVersion` `2` or `3`
- a top-level `packages` object
- UTF-8 JSON, with or without a byte-order mark
- files no larger than 10,485,760 bytes

Version 1, an absent or unknown version, missing `packages`, malformed descriptors, invalid JSON, directories, and two paths resolving to the same file are rejected with exit code `2`. The root project entry at key `""` is intentionally excluded because this tool reviews installed dependency locations.

## JSON contract

JSON output has `schemaVersion: 1` and this stable top-level shape:

```json
{
  "schemaVersion": 1,
  "before": {
    "file": "before.json",
    "lockfileVersion": 2,
    "packageCount": 2
  },
  "after": {
    "file": "after.json",
    "lockfileVersion": 3,
    "packageCount": 2
  },
  "summary": {
    "added": 1,
    "removed": 1,
    "changed": 1,
    "reviewRequired": 1,
    "total": 3
  },
  "changes": []
}
```

Each change contains `kind`, the unmodified `location`, filtered `before` and `after` metadata, exact `fields` transitions, and a `review` array. Changes are sorted by the raw location key.

## Development

```sh
node --test
```

The tests cover v2 and v3, scoped and nested locations, a UTF-8 byte-order mark, field absence versus `false`, added/removed/changed entries, stable JSON, Markdown escaping, invalid input, the size limit, Unicode paths, exit codes, and identical-path rejection. Continuous integration runs the same suite on Windows and Linux with Node.js 20 and 24.

## Non-goals

Version 0.1 does not query vulnerability databases or package registries, calculate a risk score, interpret semantic-version importance, parse npm lockfile v1, support other package managers, inspect package contents, or decide whether a change is safe. It provides evidence for a human review.

## License

[MIT](LICENSE)
