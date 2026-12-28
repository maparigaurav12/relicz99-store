'use client';

import { attribution } from '@/lib/attribution';
import { useEffect, useState } from 'react';

export function useReferralCode() {
  const [code, setCode] = useState('');
  useEffect(() => {
    setCode(attribution().referral);
  }, []);
  return code;
}
