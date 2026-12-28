'use client';

import { Price } from '@/components/Price';
import { ProductMatchdayOffer } from '@/components/ProductMatchdayOffer';
import { ProductMoreFromTeam } from '@/components/ProductMoreFromTeam';
import { ProductOrderForm } from '@/components/ProductOrderForm';
import { ProductStickyBar } from '@/components/ProductStickyBar';
import { useUI } from '@/components/providers/UIProvider';
import * as analytics from '@/lib/analytics';
import { priceOf } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';
import { Suspense, useEffect, useState } from 'react';

const ORDER_BTN_ID = 'pdp-order-now';

export function ProductDetailClient({
  product,
  siblings = [],
}: {
  product: CatalogProduct;
  siblings?: CatalogProduct[];
}) {
  const ui = useUI();
  const [orderSize, setOrderSize] = useState('M');
  const [orderQty, setOrderQty] = useState(1);

  useEffect(() => {
    void analytics.viewItem(product);
  }, [product]);

  return (
    <div className="buy">
      <p className="buy-team">
        {product.team}
        {product.season ? ', Season ' + product.season : ''}
      </p>
      <h1>{product.name}</h1>
      <p className="buy-price">
        <Price product={product} />
      </p>
      <Suspense fallback={null}>
        <ProductMatchdayOffer product={product} size={orderSize} livePrice={priceOf(product, orderSize)} />
      </Suspense>
      {!product.soldOut && product.stockStatus ? (
        <p className="stock">{product.stockStatus === 'low_stock' ? 'Low stock' : 'In stock'}</p>
      ) : null}
      <div className="version-row">
        {product.version ? <span className="version-tag">{product.version}</span> : null}
        <button type="button" className="link" onClick={() => ui.openModal('versions')}>
          Player vs Fan Version
        </button>
      </div>
      {product.soldOut ? (
        <p className="sold-note">Sold out right now.</p>
      ) : (
        <ProductOrderForm
          product={product}
          idPrefix="o"
          orderButtonId={ORDER_BTN_ID}
          onOrderChange={(d) => {
            setOrderSize(d.size);
            setOrderQty(d.quantity);
          }}
        />
      )}
      <dl className="terms">
        <div>
          <dt>Payment</dt>
          <dd>Nothing is charged on this website.</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd>Ask us for the time and charge to your PIN code.</dd>
        </div>
        <div>
          <dt>Returns</dt>
          <dd>Check the terms with us before you confirm.</dd>
        </div>
      </dl>
      <ProductMoreFromTeam product={product} siblings={siblings} />
      <ProductStickyBar product={product} size={orderSize} quantity={orderQty} orderButtonId={ORDER_BTN_ID} />
    </div>
  );
}