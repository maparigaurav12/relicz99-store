'use client';

import { initials } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';

export function ProductPhoto({
  product,
  size = '100%',
  priority,
}: {
  product: Pick<CatalogProduct, 'name' | 'image' | 'team'>;
  size?: string;
  priority?: boolean;
}) {
  const label = initials(product.team || product.name);
  if (!product.image) {
    return (
      <span className="photo-placeholder" style={{ width: size, height: size }} aria-hidden="true">
        {label}
      </span>
    );
  }
  return (
    <img
      src={product.image.startsWith('/') ? product.image : '/' + product.image.replace(/^\//, '')}
      alt=""
      width={400}
      height={500}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      data-initials={label}
      className="cut"
    />
  );
}