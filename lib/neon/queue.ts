import { after } from 'next/server';
import { db } from './session';

// This endpoint receives a bearer credential. Never derive it from the request Host.
const endpoint = 'https://san-ngon.vercel.app/api/sepay/notifications';

export function deliveryEnabled() {
  return process.env.VERCEL_ENV === 'production'
    && process.env.NEXT_PHASE !== 'phase-production-build'
    && (process.env.NOTIFICATION_WORKER_SECRET?.length ?? 0) >= 32;
}

export function scheduleDelivery() {
  if (!deliveryEnabled()) return;
  after(async () => {
    try {
      const sql = db();
      // Only check whether work exists. The authenticated worker claims rows with
      // SKIP LOCKED and a lease, including when multiple requests finish together.
      const [row] = await sql`
        select exists (
          select 1 from public.notification_deliveries
          where (status='pending' and available_at <= now())
             or (status='processing' and lease_until < now())
        ) as due`;
      if (!row?.due) return;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.NOTIFICATION_WORKER_SECRET },
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) console.error('[notifications] worker status', response.status);
    } catch {
      console.error('[notifications] queue check or dispatch failed');
    }
  });
}
