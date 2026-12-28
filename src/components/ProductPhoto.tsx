'use client';

import { initials } from '@/lib/format';
import type { CatalogProduct } from '@/lib/types/product';

export function ProductPhoto({
  product,
  size = '100%',
  sizes,
  priority,
  imgClass,
}: {
  product: Pick<CatalogProduct, 'name' | 'image' | 'team'>;
  size?: string;
  sizes?: string;
  priority?: boolean;
  imgClass?: string;
}) {
  const label = initials(product.team || product.name);
  if (!product.image) {
    return (
      <div className="no-photo" style={size !== '100%' ? { width: size, height: size } : undefined} role="img" aria-label={product.name + ', photo coming soon'}>
        <span>{label}</span>
      </div>
    );
  }
  return (
    <img
      src={product.image.startsWith('/') ? product.image : '/' + product.image.replace(/^\//, '')}
      alt=""
      sizes={sizes}
      width={400}
      height={500}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      data-initials={label}
      className={imgClass}
    />
  );
}