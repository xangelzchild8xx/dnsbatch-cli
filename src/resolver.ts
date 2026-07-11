import { Resolver } from 'node:dns/promises';

export type RecordType = 'A' | 'CNAME';

export interface DomainRow {
  domain: string;
  records: Record<string, string[]>;
  error?: string;
}

export type Lookup = (domain: string, type: RecordType) => Promise<string[]>;

const RECORD_TYPES: RecordType[] = ['A', 'CNAME'];

export function parseTypes(raw: string): RecordType[] {
  const parts = raw.split(',').map((part) => part.trim().toUpperCase()).filter(Boolean);
  if (parts.length === 0) throw new Error('at least one record type is required');
  const unique: RecordType[] = [];
  for (const part of parts) {
    if (!RECORD_TYPES.includes(part as RecordType)) {
      throw new Error(`unsupported record type: ${part}`);
    }
    const type = part as RecordType;
    if (!unique.includes(type)) unique.push(type);
  }
  return unique;
}

export function normalizeDomain(input: string): string | null {
  const domain = input.trim().toLowerCase().replace(/\.$/, '');
  if (domain.length === 0 || domain.length > 253) return null;
  if (domain.includes('://') || domain.includes('/')) return null;
  const labels = domain.split('.');
  if (labels.length < 2) return null;
  for (const label of labels) {
    if (label.length === 0 || label.length > 63) return null;
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) return null;
  }
  return domain;
}

export function parseDomains(text: string): { domains: string[]; skipped: string[] } {
  const domains: string[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const domain = normalizeDomain(trimmed);
    if (domain === null) {
      skipped.push(trimmed);
      continue;
    }
    if (!seen.has(domain)) {
      seen.add(domain);
      domains.push(domain);
    }
  }
  return { domains, skipped };
}

export async function resolveDomain(
  domain: string,
  types: RecordType[],
  lookup: Lookup,
): Promise<DomainRow> {
  const records: Record<string, string[]> = {};
  try {
    for (const type of types) {
      records[type] = await lookup(domain, type);
    }
    return { domain, records };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { domain, records, error: message };
  }
}

export async function resolveBatch(
  domains: string[],
  types: RecordType[],
  lookup: Lookup,
  concurrency: number,
): Promise<DomainRow[]> {
  const limit = Math.max(1, Math.min(concurrency, domains.length || 1));
  const rows = new Array<DomainRow>(domains.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = next;
      next += 1;
      if (index >= domains.length) return;
      rows[index] = await resolveDomain(domains[index], types, lookup);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return rows;
}

export function createDnsLookup(timeoutMs = 5000): Lookup {
  const resolver = new Resolver({ timeout: timeoutMs, tries: 2 });
  return async (domain, type) => {
    if (type === 'A') return resolver.resolve4(domain);
    return resolver.resolveCname(domain);
  };
}

export function escapeCsv(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(rows: DomainRow[]): string {
  const lines = ['domain,type,value,error'];
  for (const row of rows) {
    if (row.error) {
      lines.push([row.domain, '', '', row.error].map(escapeCsv).join(','));
      continue;
    }
    for (const [type, values] of Object.entries(row.records)) {
      if (values.length === 0) {
        lines.push([row.domain, type, '', ''].map(escapeCsv).join(','));
        continue;
      }
      for (const value of values) {
        lines.push([row.domain, type, value, ''].map(escapeCsv).join(','));
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
