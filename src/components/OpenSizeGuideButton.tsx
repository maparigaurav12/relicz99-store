'use client';

import { useUI } from '@/components/providers/UIProvider';

export function OpenSizeGuideButton({ className = 'btn btn-line', children }: { className?: string; children?: React.ReactNode }) {
  const ui = useUI();
  return (
    <button type="button" className={className} data-size-guide onClick={() => ui.openModal('sizeGuide')}>
      {children ?? 'Find your size'}
    </button>
  );
}