'use client';

export function load<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = localStorage.getItem('r99-' + key);
    return v != null ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('r99-' + key, JSON.stringify(value));
  } catch {
    /* quota */
  }
}

export function loadList(key: string): unknown[] {
  const v = load<unknown>(key, []);
  return Array.isArray(v) ? v : [];
}