'use client';
import { dataClient } from '@/lib/neon/data';
import { safeNext } from '@/lib/safe-next';

async function identity() {
  const res=await fetch('/api/neon/session',{cache:'no-store'});
  if(!res.ok) throw new Error('Session unavailable');
  return res.json();
}
type Credentials={email:string;password:string};
async function call(action:string,values:Record<string,unknown>){
  const res=await fetch('/api/neon/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values})});
  const data=await res.json();
  return {error:res.ok?null:{...data,status:res.status},data:{url:data.url,session:data.signedIn?{}:null,user:null}};
}
const auth={
  getUser:async()=>({data:{user:(await identity()).user},error:null}),
  signInWithPassword:(v:Credentials)=>call('login',v),
  signInWithOAuth:(v:{provider:string;options:{redirectTo:string;skipBrowserRedirect:boolean}})=>call('google',{next:safeNext(new URL(v.options.redirectTo).searchParams.get('next'))}),
  signUp:(v:Credentials & {options:{data:{full_name?:string;phone:string}}})=>{
    return call('signup',{email:v.email,password:v.password,name:v.options.data.full_name});
  },
  verifyOtp:(v:{email:string;token:string;type:string})=>call('verify',{email:v.email,otp:v.token}),
  resend:(v:{email:string;type:string})=>call('resend',{email:v.email}),
  resetPasswordForEmail:(email:string,opts:{redirectTo:string})=>call('forgot',{email,next:new URL(opts.redirectTo).searchParams.get('next')}),
  updateUser:({password}:{password:string})=>call('reset',{password,token:new URL(location.href).searchParams.get('token')}),
  onAuthStateChange:(cb:(event:string,user:{user:{id:string}}|null)=>void)=>{
    let closed=false;
    const refresh=()=>void identity().then(({user})=>{if(!closed)cb('INITIAL_SESSION',user?{user}:null)}).catch(()=>{if(!closed)cb('SIGNED_OUT',null)});
    refresh();
    window.addEventListener('focus',refresh);
    return {data:{subscription:{unsubscribe(){closed=true;window.removeEventListener('focus',refresh)}}}};
  },
};
const storage={from(bucket:string){
  async function send(paths:string[],file?:File){
    const form=new FormData();form.set('bucket',bucket);
    paths.forEach(p=>form.append('path',p));if(file)form.set('file',file);
    const res=await fetch('/api/neon/files',{method:'POST',body:form});
    return res.ok?{error:null}:{error:{message:'Không thể xử lý tệp.'}};
  }
  return {upload:(path:string,file:File,opts?:{contentType:string;upsert:boolean})=>opts?.upsert?Promise.reject(new Error('No overwrite')):send([path],file),remove:(paths:string[])=>send(paths),
    getPublicUrl:(path:string)=>({data:{publicUrl:'/api/neon/files?bucket='+encodeURIComponent(bucket)+'&path='+encodeURIComponent(path)}})};
}};

let singleton:ReturnType<typeof makeClient>|undefined;
function makeClient() {
  const client=dataClient(async()=>typeof window==='undefined'?null:(await identity()).token);
  return Object.assign(client,{auth,storage});
}
export function createClient(){
  if(typeof window==='undefined') return makeClient();
  return singleton ??= makeClient();
}

let events:EventSource|undefined;
const listeners=new Set<(state:'SUBSCRIBED'|'CHANNEL_ERROR')=>void>();
export function subscribeRefresh(handler:(state:'SUBSCRIBED'|'CHANNEL_ERROR')=>void) {
  listeners.add(handler);
  if(!events){
    events=new EventSource('/api/neon/events');
    events.onmessage=()=>listeners.forEach(fn=>fn('SUBSCRIBED'));
    events.onerror=()=>listeners.forEach(fn=>fn('CHANNEL_ERROR'));
  }else if(events.readyState===1) handler('SUBSCRIBED');
  return ()=>{listeners.delete(handler);if(!listeners.size){events?.close();events=undefined}};
}
