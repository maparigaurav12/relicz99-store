'use client';

import { useUI } from '@/components/providers/UIProvider';

export function HelpSizeGuideOpen() {
  const ui = useUI();
  return (
    <button type="button" className="btn btn-line" data-size-guide onClick={() => ui.openModal('sizeGuide')}>
      Open the size guide
    </button>
  );
}