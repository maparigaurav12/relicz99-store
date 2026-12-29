'use client';

import { IconClose } from '@/components/icons';
import { ProductOrderForm } from '@/components/ProductOrderForm';
import { ProductPhoto } from '@/components/ProductPhoto';
import { Price } from '@/components/Price';
import { useCatalog } from '@/components/providers/CatalogProvider';
import { useQuickOrder } from '@/components/providers/QuickOrderProvider';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

export function QuickOrderModal() {
  const { activeId, closeQuick } = useQuickOrder();
  const { catalog } = useCatalog();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const product = activeId ? catalog?.products.find((p) => p.id === activeId) : undefined;

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (product) {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [product]);

  if (!product) {
    return (
      <dialog id="quick" className="quick-view" aria-labelledby="quick-title" ref={dialogRef} onClose={closeQuick} />
    );
  }

  return (
    <dialog
      id="quick"
      className="quick-view"
      aria-labelledby="quick-title"
      ref={dialogRef}
      onClose={closeQuick}
    >
      <div data-quick-body>
        <div className="quick-photo">
          <ProductPhoto product={product} sizes="(min-width:700px) 40vw, 90vw" />
        </div>
        <div className="quick-text">
          <h2 id="quick-title">{product.name}</h2>
          <p className="buy-price">
            <Price product={product} />
          </p>
          {product.version ? <p className="card-version">{product.version}</p> : null}
          <ProductOrderForm key={product.id} product={product} idPrefix="k" />
          <Link className="question" href={'/' + product.path.replace(/^\//, '')}>
            See full details
          </Link>
        </div>
      </div>
      <button type="button" className="icon" data-close aria-label="Close quick order" onClick={() => dialogRef.current?.close()}>
        <IconClose />
      </button>
    </dialog>
  );
}