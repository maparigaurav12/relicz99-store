export const normalise = (s: string) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const FILLER = new Set(['jersey', 'jerseys', 'shirt', 'shirts', 'kit', 'kits', 'the', 'tshirt']);

function closeEnough(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i);
  const y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

export function searchItems<T extends { terms: string }>(items: T[], query: string): T[] {
  let words = normalise(query).split(' ').filter(Boolean);
  const useful = words.filter((w) => !FILLER.has(w));
  if (useful.length) words = useful;
  if (!words.length) return items;
  const match = (same: (w: string, x: string) => boolean) => {
    return items.filter((it) => {
      const t = it.terms.split(' ');
      return words.every((w) => t.some((x) => same(w, x)));
    });
  };
  const exact = match((w, x) => x.startsWith(w));
  return exact.length ? exact : match((w, x) => x.startsWith(w) || closeEnough(w, x));
}