import { PostgrestClient } from '@supabase/postgrest-js';

let guest: { token:string; until:number } | undefined;
export async function anonymousToken() {
  if (guest && guest.until > Date.now()) return guest.token;
  const res = await fetch(process.env.NEON_AUTH_BASE_URL + '/token/anonymous', {
    cache:'no-store', signal:AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error('Guest access unavailable');
  const {token} = await res.json();
  if (!token) throw new Error('No anonymous token');
  guest = {token, until:Date.now()+60000};
  return token as string;
}

// Use only the PostgREST builder. No Supabase login, auto refresh or service key.
export function dataClient(accessToken: () => Promise<string>) {
  return new PostgrestClient(process.env.NEXT_PUBLIC_NEON_DATA_API_URL!, {
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('Authorization', 'Bearer ' + await accessToken());
      return fetch(input, {...init, headers, cache:'no-store', signal:init?.signal ?? AbortSignal.timeout(15000)});
    },
  });
}

export function publicClient() { return dataClient(anonymousToken); }
