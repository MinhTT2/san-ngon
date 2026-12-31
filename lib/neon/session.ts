import { cookies } from 'next/headers';
import { cache } from 'react';
import { neon } from '@neondatabase/serverless';

export const cookieName = '__Secure-neon-auth.session_token';
export const db = () => neon(process.env.NEON_DATABASE_URL!, { fetchOptions: { cache: 'no-store', signal: AbortSignal.timeout(15000) } });

export async function provider(path: string, body?: Record<string, unknown>, origin?: string) {
  const jar = await cookies();
  const header = jar.getAll().filter(c=>c.name.startsWith('__Secure-neon-auth.')).map(c=>c.name+'='+encodeURIComponent(c.value)).join('; ');
  return fetch(process.env.NEON_AUTH_BASE_URL + '/' + path, {
    method: body ? 'POST' : 'GET', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(12000),
    headers: {
      'Content-Type': 'application/json',
      Origin: origin || process.env.NEXT_PUBLIC_SITE_URL || 'https://san-ngon.vercel.app',
      'x-neon-auth-middleware':'true', ...(header ? {Cookie:header}:{}),
    }, body: body ? JSON.stringify(body) : undefined,
  });
}

export async function logout() {
  const jar = await cookies();
  if (jar.has(cookieName)) {
    const res = await provider('sign-out', {}, process.env.NEXT_PUBLIC_SITE_URL || 'https://san-ngon.vercel.app');
    if (!res.ok && res.status !== 401) throw new Error('Neon sign-out failed');
    for (const c of jar.getAll()) if (c.name.startsWith('__Secure-neon-auth.')) jar.set(c.name,'',{path:'/',secure:true,httpOnly:true,maxAge:0});
  }
  return { error: null };
}

export const session = cache(async () => {
  const guest = { user: null, token: null };
  if (!(await cookies()).has(cookieName)) return guest;
  const res = await provider('get-session');
  if (res.status === 401) return guest;
  if (!res.ok) throw new Error('Neon session unavailable');
  const user = (await res.json())?.user;
  if (!user?.id || !user.emailVerified) return guest;
  let token = res.headers.get('set-auth-jwt');
  if (!token) {
    const jwt = await provider('token');
    if (jwt.ok) token = (await jwt.json()).token;
  }
  if (!token) throw new Error('Missing Neon JWT');
  const sql = db();
  const [row] = await sql`select sg_private.sync_profile(${user.id}::uuid) as active`;
  if (!row?.active) return guest;
  return { user: { id: user.id as string, email: user.email as string, user_metadata: { full_name: user.name as string } }, token };
});
