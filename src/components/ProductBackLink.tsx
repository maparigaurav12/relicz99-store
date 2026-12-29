'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export function ProductBackLink(_props: { fallbackHref: string }) {
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    try {
      const last = sessionStorage.getItem('last-list');
      if (last && document.referrer && last.split('#')[0] === document.referrer.split('#')[0]) {
        setHref(last);
      }
    } catch {
      /* ignore */
    }
  }, []);

  if (!href) return null;

  return (
    <Link
      className="back"
      data-transition="skip"
      href={href}
      onClick={(e) => {
        if (history.length > 1 && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          history.back();
        }
      }}
    >
      Back to results
    </Link>
  );
}