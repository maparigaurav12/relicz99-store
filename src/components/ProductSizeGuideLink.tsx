'use client';

import { useUI } from '@/components/providers/UIProvider';

export function ProductSizeGuideLink({ className = 'link' }: { className?: string }) {
  const ui = useUI();
  return (
    <button type="button" className={className} onClick={() => ui.openModal('sizeGuide')}>
      Find your size
    </button>
  );
}