'use client';

import { money, priceOf } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';
import { useEffect, useRef, useState } from 'react';

export function ProductStickyBar({
  product,
  size,
  quantity,
  orderButtonId,
}: {
  product: CatalogProduct;
  size: string;
  quantity: number;
  orderButtonId: string;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const total = priceOf(product, size) * quantity;

  useEffect(() => {
    const order = document.getElementById(orderButtonId);
    const bar = barRef.current;
    if (!order || !bar || product.soldOut) return;
    const watch = new IntersectionObserver(([e]) => {
      const show = !e.isIntersecting;
      setOn(show);
      bar.inert = !show;
    });
    watch.observe(order);
    return () => watch.disconnect();
  }, [orderButtonId, product.soldOut]);

  if (product.soldOut) return null;

  const sizeLine = size
    ? 'Size ' + size + (quantity > 1 ? ', ' + quantity + ' jerseys' : '')
    : 'Select a size';

  return (
    <div className={'sticky' + (on ? ' on' : '')} ref={barRef} inert={!on || undefined}>
      <div>
        <strong>{money(total)}</strong>
        <span>{sizeLine}</span>
      </div>
      <button
        type="button"
        className="btn btn-gold"
        onClick={() => document.getElementById(orderButtonId)?.click()}
      >
        Order Now on WhatsApp
      </button>
    </div>
  );
}