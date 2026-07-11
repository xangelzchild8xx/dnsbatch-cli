import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  createDnsLookup,
  parseDomains,
  parseTypes,
  resolveBatch,
  toCsv,
} from './resolver.ts';

export interface CliOptions {
  file: string;
  types: string;
  concurrency: number;
  timeout: number;
}

function positiveInteger(raw: string, name: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

export function parseCli(argv: string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      types: { type: 'string', default: 'A,CNAME' },
      concurrency: { type: 'string', default: '4' },
      timeout: { type: 'string', default: '5000' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  const file = positionals[0];
  if (!file) throw new Error('missing domains file');

  return {
    file,
    types: String(values.types),
    concurrency: positiveInteger(String(values.concurrency), 'concurrency'),
    timeout: positiveInteger(String(values.timeout), 'timeout'),
  };
}

export function printHelp(): void {
  console.log(`Usage: dnsbatch <domains.txt> [options]

Options:
  --types <list>        Record types separated by commas (default: A,CNAME)
  --concurrency <n>     Domains resolved at once (default: 4)
  --timeout <ms>        Per-query timeout in milliseconds (default: 5000)
  -h, --help            Show this help text`);
}

export async function run(argv: string[]): Promise<number> {
  const options = parseCli(argv);
  const text = await readFile(options.file, 'utf8');
  const { domains, skipped } = parseDomains(text);

  if (skipped.length > 0) {
    console.error(`skipped ${skipped.length} invalid line(s)`);
  }
  if (domains.length === 0) {
    console.error('no valid domains found');
    return 2;
  }

  const types = parseTypes(options.types);
  const lookup = createDnsLookup(options.timeout);
  const rows = await resolveBatch(domains, types, lookup, options.concurrency);
  process.stdout.write(toCsv(rows));
  return rows.some((row) => row.error !== undefined) ? 1 : 0;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  run(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    });
}
