'use client';

import { useEffect } from 'react';
import { subscribeRefresh } from '@/lib/supabase/client';

/** Refresh through RLS without transmitting row data. No payment polling. */
export function useBookingUpdates(refresh: () => void, courtId?: string) {
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const unsubscribe = subscribeRefresh(status => { if (status === 'SUBSCRIBED') refresh(); });
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, courtId]);
}
