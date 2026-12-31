'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { subscribeRefresh } from '@/lib/supabase/client';
export function TournamentRefresh({ id, userId, deadlines }: { id?: string; userId?: string; deadlines: string[] }) {
  const router = useRouter();
  const deadlineKey = deadlines.join(',');
  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => router.refresh(), 150); };
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    const stop = subscribeRefresh(status => { if (status === 'SUBSCRIBED') refresh(); });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const remaining = Math.min(...deadlineKey.split(',').map(d => Date.parse(d) - Date.now()).filter(ms => ms > 0));
      if (Number.isFinite(remaining)) timer = setTimeout(() => { refresh(); schedule(); }, Math.min(remaining + 100, 2147483000));
    };
    schedule();
    window.addEventListener('online', refresh); window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => { stop(); clearTimeout(refreshTimer); window.clearTimeout(timer); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', visible); };
  }, [id, userId, deadlineKey, router]);
  return null;
}
