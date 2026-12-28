'use client';

import { initials } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';
import Link from 'next/link';
import { useEffect } from 'react';

export type HomeTeam = { name: string; href: string; photo: CatalogProduct };

// Live (js/live.js): "Find your team" lists every team in catalogue order, links a one-jersey team to its
// product page, and shows that team's first jersey photo, switching on hover or focus.
export function HomeTeams({ teams }: { teams: HomeTeam[] }) {
  useEffect(() => {
    const show = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.('[data-team-photo]');
      if (!a) return;
      const idx = a.getAttribute('data-team-photo');
      document.querySelectorAll<HTMLElement>('[data-photo]').forEach((d) => d.classList.toggle('on', d.dataset.photo === idx));
    };
    document.addEventListener('pointerover', show);
    document.addEventListener('focusin', show);
    return () => {
      document.removeEventListener('pointerover', show);
      document.removeEventListener('focusin', show);
    };
  }, []);

  if (!teams.length) return null;
  return (
    <section className="teams" id="teams" aria-labelledby="teams-title">
      <div className="teams-list">
        <h2 id="teams-title">Find your team</h2>
        <ul data-teams>
          {teams.map((t, i) => (
            <li key={t.name}>
              <Link href={t.href} data-team-photo={i}>
                {t.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="teams-photo" data-team-photos aria-hidden="true">
        {teams.map((t, i) => (
          <div key={t.name} data-photo={i} className={i ? undefined : 'on'}>
            {t.photo.image ? (
              <img src={t.photo.image} sizes="34vw" alt="" loading="lazy" decoding="async" data-initials={initials(t.photo.name)} />
            ) : (
              <div className="no-photo" role="img" aria-label={t.photo.name + ', photo coming soon'}>
                <span>{initials(t.photo.name)}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
