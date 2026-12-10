import type { Timestamp } from 'firebase/firestore';

export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatHindiDateTime(ts?: Timestamp | null): string {
  if (!ts) return 'अभी';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  try {
    return new Intl.DateTimeFormat('hi-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatHindiTime(ts?: Timestamp | null): string {
  if (!ts) return 'अभी';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  try {
    return new Intl.DateTimeFormat('hi-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleTimeString();
  }
}

export function compareRollNumbers(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

export function isValidHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeSlugId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${random}`;
}
