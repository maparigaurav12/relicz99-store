'use client';

import { useEffect } from 'react';

export function MatchdayPageClient({
  hasActive,
  hasUpcoming,
}: {
  hasActive: boolean;
  hasUpcoming: boolean;
}) {
  useEffect(() => {
    const cta = document.querySelector<HTMLAnchorElement>('[data-md-cta]');
    if (!cta) return;
    if (!hasActive) {
      cta.href = hasUpcoming ? '#upcoming-matches' : '#closed-matches';
    }
    const onClick = (e: Event) => {
      const el = e.currentTarget as HTMLAnchorElement;
      const id = el.getAttribute('href')?.slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      if (!target || target.hasAttribute('hidden')) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      target.focus({ preventScroll: true });
    };
    cta.addEventListener('click', onClick);
    if (location.hash.length > 1) {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return () => cta.removeEventListener('click', onClick);
  }, [hasActive, hasUpcoming]);

  return null;
}