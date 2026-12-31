import { NextResponse, type NextRequest } from 'next/server';
import { provider, session } from '@/lib/neon/session';
import { saveCookies } from '@/lib/neon/cookies';
import { safeNext, authHref } from '@/lib/safe-next';
import { requestOrigin } from '@/lib/request-origin';
export async function GET(req:NextRequest) {
  const params=req.nextUrl.searchParams;
  const next=safeNext(params.get('next'));
  const verifier=params.get('neon_auth_session_verifier');
  let ok=false;
  if(verifier && verifier.length<4096 && req.cookies.getAll().some(c=>/^__Secure-neon-auth\.session_chall[ae]nge$/.test(c.name))){
    const res=await provider('get-session?neon_auth_session_verifier='+encodeURIComponent(verifier),undefined,requestOrigin(req));
    ok=res.ok && await saveCookies(res);
  }else if(!verifier) ok=!!(await session()).user;
  return NextResponse.redirect(requestOrigin(req)+(ok?next:authHref('/dang-nhap',next)+'&loi=1'));
}
