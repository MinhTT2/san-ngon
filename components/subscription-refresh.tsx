'use client';
import { useEffect } from 'react';
import { subscribeRefresh } from '@/lib/supabase/client';

export function SubscriptionRefresh({ ownerId, paidUntil }: { ownerId: string; paidUntil: string | null }) {
  useEffect(() => {
    // The owner layout coalesces updates and protects forms with unsaved changes.
    const refresh = () => window.dispatchEvent(new Event('san-ngon:page-refresh'));
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    const stop = subscribeRefresh(status => { if (status === 'SUBSCRIBED') refresh(); });
    // Schedule a refresh at expiry; timezone/calendar arithmetic remains in SQL.
    const remaining = paidUntil ? Date.parse(paidUntil) - Date.now() : 0;
    const timer = remaining > 0 ? window.setTimeout(refresh, Math.min(remaining, 2147483000) + 100) : undefined;
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => { stop(); window.clearTimeout(timer); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', visible); };
  }, [ownerId, paidUntil]);
  return null;
}
