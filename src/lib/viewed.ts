import { loadList, save } from '@/lib/storage';

export function viewedIds() {
  return loadList('viewed').filter((x): x is number => Number.isInteger(x));
}

export function noteViewed(id: number) {
  save('viewed', [id, ...viewedIds().filter((x) => x !== id)].slice(0, 9));
}