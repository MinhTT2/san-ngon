import { scheduleDelivery } from '@/lib/neon/queue';
import { after } from 'next/server';
import { cache } from 'react';
import { session, logout, db } from '@/lib/neon/session';
import { dataClient, anonymousToken } from '@/lib/neon/data';
import { files } from '@/lib/neon/files';

// The free branch sleeps when idle. Catch up after serving traffic, once per minute across instances.
const schedule = cache(() => {
  if (process.env.VERCEL_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') return;
  scheduleDelivery();
  after(async () => {
    try { await db().query('select sg_private.run_due()'); }
    catch { console.error('[neon] maintenance failed'); }
  });
});

export async function createClient() {
  const current = await session();
  schedule();
  const client = dataClient(async () => current.token || anonymousToken());
  return Object.assign(client, {
    auth: {
      getUser: async () => ({data:{user:current.user},error:null}),
      signOut: logout,
    },
    storage: files(current.user?.id),
  });
}
