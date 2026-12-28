'use client';

import { captureReferral } from '@/lib/attribution';
import { useEffect } from 'react';

export function AttributionCapture() {
  useEffect(() => {
    captureReferral();
  }, []);
  return null;
}
