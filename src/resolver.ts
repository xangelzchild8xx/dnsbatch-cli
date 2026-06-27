export type RecordType = 'A' | 'CNAME';

export interface DomainRow {
  domain: string;
  records: Record<string, string[]>;
  error?: string;
}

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
