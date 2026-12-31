import { cookies } from 'next/headers';
import { cookieName } from './session';

// Only forward Neon cookies. Bind them to this host, never return session tokens in JSON.
export async function saveCookies(response:Response) {
  const jar=await cookies();
  let signedIn=false;
  for(const raw of response.headers.getSetCookie()) {
    const match=/^(__Secure-neon-auth\.[\w.-]+)=([^;]*)/.exec(raw);
    if(!match) continue;
    const [,name,value]=match;
    const age=/;\s*max-age=(-?\d+)/i.exec(raw);
    jar.set(name,decodeURIComponent(value),{httpOnly:true,secure:true,sameSite:'lax',path:'/',
      maxAge:!value?0:age?Math.min(Number(age[1]),604800):undefined});
    if(name===cookieName && value) signedIn=true;
  }
  return signedIn;
}
