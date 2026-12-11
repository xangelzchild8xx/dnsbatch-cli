import assert from 'node:assert/strict';
import test from 'node:test';
import {
  escapeCsv,
  normalizeDomain,
  parseDomains,
  parseTypes,
  resolveBatch,
  resolveDomain,
  toCsv,
} from '../src/resolver.ts';

test('parseTypes normalizes and deduplicates', () => {
  assert.deepEqual(parseTypes('a, CNAME,A'), ['A', 'CNAME']);
});

test('parseTypes rejects empty input', () => {
  assert.throws(() => parseTypes('  '), /at least one record type/);
});

test('parseTypes rejects unsupported values', () => {
  assert.throws(() => parseTypes('A,MX'), /unsupported record type/);
});

test('normalizeDomain lowercases and strips trailing dot', () => {
  assert.equal(normalizeDomain(' OpenBSD.org. '), 'openbsd.org');
});

test('normalizeDomain rejects paths and single labels', () => {
  assert.equal(normalizeDomain('https://openbsd.org'), null);
  assert.equal(normalizeDomain('localhost'), null);
  assert.equal(normalizeDomain('bad_name.org'), null);
});

test('parseDomains skips comments, blanks, and duplicates', () => {
  const result = parseDomains('# hosts\nopenbsd.org\n\nOpenBSD.org\nbad_name\n');
  assert.deepEqual(result.domains, ['openbsd.org']);
  assert.deepEqual(result.skipped, ['bad_name']);
});

test('resolveDomain collects records', async () => {
  const lookup = async (domain: string, type: string): Promise<string[]> => {
    if (type === 'A') return ['192.0.2.10'];
    return [`${domain}.edge`];
  };
  const row = await resolveDomain('openbsd.org', ['A', 'CNAME'], lookup);
  assert.equal(row.error, undefined);
  assert.deepEqual(row.records.A, ['192.0.2.10']);
  assert.deepEqual(row.records.CNAME, ['openbsd.org.edge']);
});

test('resolveDomain records lookup errors', async () => {
  const lookup = async (): Promise<string[]> => {
    throw new Error('query timed out');
  };
  const row = await resolveDomain('openbsd.org', ['A'], lookup);
  assert.equal(row.error, 'query timed out');
});

test('resolveBatch keeps input order with concurrent work', async () => {
  const lookup = async (domain: string): Promise<string[]> => {
    await new Promise((resolve) => setTimeout(resolve, domain === 'a.org' ? 10 : 1));
    return [`${domain}-value`];
  };
  const rows = await resolveBatch(['a.org', 'b.org', 'c.org'], ['A'], lookup, 3);
  assert.deepEqual(rows.map((row) => row.domain), ['a.org', 'b.org', 'c.org']);
  assert.deepEqual(rows.map((row) => row.records.A[0]), [
    'a.org-value',
    'b.org-value',
    'c.org-value',
  ]);
});

test('escapeCsv quotes values with commas and quotes', () => {
  assert.equal(escapeCsv('plain'), 'plain');
  assert.equal(escapeCsv('a,b'), '"a,b"');
  assert.equal(escapeCsv('say "hi"'), '"say ""hi"""');
});

test('toCsv writes one row per value and error rows', () => {
  const csv = toCsv([
    { domain: 'a.org', records: { A: ['192.0.2.1', '192.0.2.2'], CNAME: [] } },
    { domain: 'b.org', records: { A: [] }, error: 'not found' },
  ]);
  assert.equal(
    csv,
    'domain,type,value,error\n' +
      'a.org,A,192.0.2.1,\n' +
      'a.org,A,192.0.2.2,\n' +
      'a.org,CNAME,,\n' +
      'b.org,,,not found\n',
  );
});
