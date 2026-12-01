import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateCardSlug(baseName: string): string {
  const clean = (baseName || 'card')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const prefix = clean.length >= 2 ? clean : 'card';
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${suffix}`;
}

export function getPublicCardUrl(slug: string): string {
  if (typeof window === 'undefined') {
    return `https://tapfolio.app/card/${slug}`;
  }
  return `${window.location.origin}/card/${slug}`;
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  try {
    let date: Date;
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      date = (ts as { toDate: () => Date }).toDate();
    } else if (ts instanceof Date) {
      date = ts;
    } else if (typeof ts === 'number' || typeof ts === 'string') {
      date = new Date(ts);
    } else {
      return 'Recently';
    }
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return 'Recently';
  }
}

export function timestampToMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  return 0;
}

export function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function extractCardSlugFromScan(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const cardMatch = parsed.pathname.match(/\/card\/([a-zA-Z0-9_-]+)/);
    if (cardMatch?.[1]) return cardMatch[1];
    const queryCard = parsed.searchParams.get('card');
    if (queryCard && /^[a-zA-Z0-9_-]+$/.test(queryCard)) return queryCard;
  } catch {
    // Not a full URL — inspect path or raw slug
  }

  const pathMatch = trimmed.match(/(?:^|\/)card\/([a-zA-Z0-9_-]+)/);
  if (pathMatch?.[1]) return pathMatch[1];

  if (/^[a-zA-Z0-9_-]{3,128}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}
