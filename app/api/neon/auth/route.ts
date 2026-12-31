import { provider } from '@/lib/neon/session';
import { saveCookies } from '@/lib/neon/cookies';
import { requestOrigin } from '@/lib/request-origin';
import { safeNext } from '@/lib/safe-next';
import { z } from 'zod';

const schema=z.object({
  action:z.enum(['login','signup','verify','resend','google','forgot','reset']),
  email:z.email().max(320).optional(), password:z.string().min(1).max(256).optional(),
  name:z.string().max(120).optional(), otp:z.string().regex(/^\d{6,8}$/).optional(),
  token:z.string().max(2048).optional(), next:z.string().max(2048).optional(),
});
export async function POST(req:Request) {
  const invalid=()=>Response.json({message:'Thông tin không hợp lệ.'},{status:400});
  const parsed=schema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success) return invalid();
  const {action,email,password,name,otp,token,next}=parsed.data;
  const origin=requestOrigin(req);
  const dest=encodeURIComponent(safeNext(next??null));
  const callbackURL=origin+'/auth/callback?next='+dest;
  if(!email && action!=='google' && action!=='reset') return invalid();
  if((action==='signup'||action==='reset') && (!password||password.length<8)) return invalid();
  if ((action==='login' && !password) || (action==='verify' && !otp) || (action==='reset' && !token)) return invalid();
  const calls = {
    login:['sign-in/email',{email,password}],
    signup:['sign-up/email',{email,password,name:name||'Thành viên',callbackURL}],
    verify:['email-otp/verify-email',{email,otp}],
    resend:['email-otp/send-verification-otp',{email,type:'email-verification'}],
    google:['sign-in/social',{provider:'google',callbackURL,disableRedirect:true}],
    forgot:['request-password-reset',{email,redirectTo:origin+'/dat-lai-mat-khau?next='+dest}],
    reset:['reset-password',{token,newPassword:password}],
  } as const;
  const [path,body]=calls[action];
  const res=await provider(path,body,origin);
  const data=await res.json().catch(()=>null);
  if(!res.ok || !data) {
    const code=data?.code==='EMAIL_NOT_VERIFIED'?'email_not_confirmed':'auth_error';
    const message=res.status===429?'rate limit':action==='verify'?'invalid otp':action==='login'?'invalid login credentials':
      action==='google'?'provider is not enabled':'Không thể hoàn tất xác thực. Vui lòng thử lại.';
    return Response.json({code,message},{status:res.status===429?429:400});
  }
  const signedIn=await saveCookies(res);
  let url:string|null=null;
  if(action==='google') {
    const init = new URL(process.env.NEON_AUTH_BASE_URL + '/sign-in/social/init');
    const target = typeof data.url==='string' ? URL.parse(data.url) : null;
    if (!target || target.username || target.password || !(
      (target.origin===init.origin && target.pathname===init.pathname) ||
      target.origin==='https://accounts.google.com'
    )) return invalid();
    url=target.href;
  }
  return Response.json({signedIn:signedIn && data.user?.emailVerified===true,url},{headers:{'Cache-Control':'no-store'}});
}
