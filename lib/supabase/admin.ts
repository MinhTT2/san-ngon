import { neon } from '@neondatabase/serverless';

const editable = new Set(['access_token_encrypted','refresh_token_encrypted','token_expires_at',
  'bank_account_id','bank','account_number','account_name','webhook_key_hash','webhook_key_encrypted','webhook_id','status']);

async function result<T>(work:()=>Promise<T>) {
  try { return {data:await work(),error:null}; }
  catch (e) {
    const message=e instanceof Error && e.message.includes('CONNECTION_BUSY')?'CONNECTION_BUSY':'DATABASE_ERROR';
    return {data:null,error:{message,code:message}};
  }
}

// Server-only operations. No caller-supplied SQL or unrestricted table access.
export function createAdminClient() {
  const sql=neon(process.env.NEON_DATABASE_URL!,{fetchOptions:{cache:'no-store'}});
  return {
    startState:(owner:string,path:string,hash:string)=>result(async()=>sql`
      insert into public.sepay_oauth_states(owner_id,return_to,state_hash,expires_at)
      values(${owner},${path},${hash},now()+interval '10 minutes')
      on conflict(owner_id) do update set return_to=excluded.return_to,state_hash=excluded.state_hash,expires_at=excluded.expires_at`),
    consumeState:(owner:string,hash:string)=>result(async()=>(await sql`
      delete from public.sepay_oauth_states where owner_id=${owner} and state_hash=${hash}
      and expires_at>now() returning owner_id,return_to`)[0]),
    receiver:(id:string,hash:string)=>result(async()=>(await sql`
      select bank,account_number from public.sepay_connections where id=${id} and webhook_key_hash=${hash}`)[0]),
    save:(owner:string,operation:string,values:Record<string,unknown>)=>result(async()=>{
      const keys=Object.keys(values);
      if (!keys.length || keys.some(key=>!editable.has(key))) throw new Error('INVALID_COLUMNS');
      const assignments=keys.map((key,i)=>key+'=$'+(i+3)).join(',');
      const rows=await sql.query('update public.sepay_connections set '+assignments+
        ' where owner_id=$1 and operation_token=$2 and operation_expires_at>now() returning id',
        [owner,operation,...keys.map(k=>values[k])]);
      if(rows.length!==1) throw new Error('LEASE_EXPIRED');
      return rows[0];
    }),
    release:(owner:string,operation:string)=>result(async()=>sql`
      update public.sepay_connections set operation_token=null,operation_expires_at=null
      where owner_id=${owner} and operation_token=${operation}`),
    rpc:(name:string,p:Record<string,unknown>)=>result(async()=>{
      const calls={
        claim_sepay_connection:()=>sql`select to_jsonb(public.claim_sepay_connection(${p.p_owner_id},${p.p_operation})) as data`,
        activate_sepay_connection:()=>sql`select public.activate_sepay_connection(${p.p_owner_id},${p.p_operation}) as data`,
        disconnect_sepay_connection:()=>sql`select public.disconnect_sepay_connection(${p.p_owner_id},${p.p_operation}) as data`,
        claim_notification_deliveries:()=>sql`select public.claim_notification_deliveries(${p.p_limit}) as data`,
        finish_notification_delivery:()=>sql`select public.finish_notification_delivery(${p.p_id},${p.p_lease_id},${p.p_ok},${p.p_reason}) as data`,
        process_incoming_transfer:()=>sql`select public.process_incoming_transfer(${p.p_codes}::text[],${p.p_amount}::integer,
          ${p.p_bank_tx_id},${JSON.stringify(p.p_raw)}::jsonb,${p.p_connection_id}::uuid,${p.p_receiver_bank},${p.p_receiver_account}) as data`,
      };
      if(!Object.hasOwn(calls,name)) throw new Error('UNKNOWN_OPERATION');
      return (await calls[name as keyof typeof calls]())[0].data;
    }),
  };
}
