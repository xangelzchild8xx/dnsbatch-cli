# dnsbatch-cli

dnsbatch-cli is a small TypeScript command line tool for checking DNS records in batches. You give it a text file with one domain per line, choose A and/or CNAME, and it writes CSV to standard output. It uses Node.js built-in modules only, so there is no npm install step.

## Quick start

Create a domains file:

```sh
cat > domains.txt <<'EOF'
openbsd.org
www.openbsd.org
EOF
```

Run the resolver:

```sh
node --experimental-strip-types src/cli.ts domains.txt --types A,CNAME
```

Example output:

```csv
domain,type,value,error
openbsd.org,A,199.185.178.80,
www.openbsd.org,CNAME,openbsd.org,
```

If a lookup fails, the row still appears with the error message in the last column. The process exits with code 1 when any domain has an error.

## Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--types` | `A,CNAME` | Comma-separated record types. Only A and CNAME are supported. |
| `--concurrency` | `4` | Number of domains resolved at the same time. |
| `--timeout` | `5000` | Per-query timeout in milliseconds. |
| `--help` | none | Print usage text and exit. |

The first positional argument is the domains file. Blank lines and lines starting with # are ignored. Duplicate domains are resolved once. Invalid domain names are skipped and counted on stderr.

## Output format

The CSV header is always:

```csv
domain,type,value,error
```

Each record value gets its own row. CNAME rows contain the target name in the value column. Error rows leave type and value empty and put the failure text in error. Values containing commas, quotes, or newlines are quoted with standard CSV escaping.

## How it works

The CLI reads the file, normalizes domains, and builds a small worker pool. Each worker calls Node's `node:dns/promises` Resolver for the requested record types. Results keep the input order even though lookups run concurrently. The resolver is created with the timeout and two retries.

The code is split into `src/resolver.ts` for parsing, DNS calls, batching, and CSV output, and `src/cli.ts` for flags and file handling. Tests replace the real DNS lookup with a fake function, so the test suite does not depend on network access.

## Project layout

```text
src/cli.ts           command line entry point
src/resolver.ts      parsing, DNS lookup, batching, CSV
tests/resolver.test.ts
package.json
tsconfig.json
```

## Development and tests

Run the checks with Node 22.6 or newer:

```sh
npm test
npm run check
```

`npm test` uses `node:test` and `node:assert/strict`. `npm run check` runs the TypeScript syntax check with type stripping enabled. There is no build step and no dependency install step.

## Limitations

Only A and CNAME records are supported. The tool does not follow CNAME chains; it prints the target name returned by the resolver. It also does not cache results between runs. Very large domain lists are limited by the selected concurrency and by the DNS resolver's own rate limits.
